import { SESSION_ORDER, type Exercise, type SessionKey, type Tier } from "@/lib/program";
import {
  catalogOf,
  findExerciseIn,
  makeExerciseId,
  normalizeSnapshot,
  resolveProgram,
  type ProgramSessions,
} from "@/lib/program-resolve";
import { supabase } from "@/lib/supabase";
import { applyLadderStep, diffPlan, ladderApplied, planConfigOf, type LadderStep, type PlanConfig, type PlanDraft } from "@/lib/plan";
import { LADDER_PREFIX } from "@/lib/plan-history";
import type { ProgramOverride } from "@/lib/types";

// Server-side program access and mutation.
//
// Reads go through resolveProgram so the server and the browser always agree on
// what the program is. Writes go through applyProgramEdit, which is the ONLY
// path that mutates the structure — every call records what changed, why, and
// the full program as it stood beforehand, so nothing the coach does is silent
// or one-way.

export type ProgramChange = {
  id: string;
  phase_id: string | null;
  created_at: string;
  session_key: SessionKey | null;
  summary: string;
  rationale: string;
  source: "coach" | "manual";
  reverted_at: string | null;
};

async function fetchOverrides(): Promise<Record<string, ProgramOverride>> {
  const { data } = await supabase().from("hrl_program_overrides").select("*");
  return Object.fromEntries(
    ((data ?? []) as ProgramOverride[]).map((o) => [o.exercise_id, o]),
  );
}

/** The active phase row that owns the program snapshot, if one exists. */
async function fetchActivePhaseRow(): Promise<{ id: string; program_snapshot: unknown; config: unknown; phase_number: number } | null> {
  const { data } = await supabase()
    .from("hrl_phases")
    .select("id, program_snapshot, config, phase_number")
    .eq("status", "active")
    .maybeSingle();
  return (data as { id: string; program_snapshot: unknown; config: unknown; phase_number: number } | null) ?? null;
}

/** What the program actually is right now: snapshot (or code base) + overrides. */
export async function getResolvedProgram(): Promise<ProgramSessions> {
  const [phase, overrides] = await Promise.all([fetchActivePhaseRow(), fetchOverrides()]);
  return resolveProgram(phase?.program_snapshot ?? null, overrides);
}

/** Structure only, no target overrides — the thing edits are applied against. */
async function getStructure(): Promise<{
  phaseId: string | null;
  before: unknown;
  beforeConfig: unknown;
  sessions: ProgramSessions;
}> {
  const phase = await fetchActivePhaseRow();
  return {
    phaseId: phase?.id ?? null,
    before: phase?.program_snapshot ?? null,
    beforeConfig: phase?.config ?? null,
    sessions: normalizeSnapshot(phase?.program_snapshot ?? null),
  };
}

export type EditResult = { ok: true; summary: string } | { ok: false; error: string };

type EditOp =
  | { op: "drop"; session_key: SessionKey; exercise_id: string }
  | {
      op: "add";
      session_key: SessionKey;
      exercise: NewExercise;
      after_exercise_id?: string;
    }
  | {
      op: "replace";
      session_key: SessionKey;
      exercise_id: string;
      exercise: NewExercise;
    }
  // In-place field change that KEEPS the exercise id — so reps/load/tier/rest can
  // move without severing the lift from its logged history. This is the op the
  // day-to-day "she's earned a bump / retune this" changes should use, not replace.
  | {
      op: "update";
      session_key: SessionKey;
      exercise_id: string;
      changes: ExerciseEdit;
    }
  // Reorder within a session: place the lift immediately after `after_exercise_id`,
  // or at the front when omitted (heavy compounds first).
  | {
      op: "move";
      session_key: SessionKey;
      exercise_id: string;
      after_exercise_id?: string | null;
    };

export type NewExercise = {
  name: string;
  sets: number;
  reps: string;
  target: string;
  note?: string;
  weighted?: boolean;
  timed?: boolean;
  tier?: Tier;
  rest?: string;
};

/** Fields an in-place update may change. Deliberately excludes `id` — the whole
 *  point of update over replace is that the lift keeps its identity, so its
 *  logged history stays attached. Every field is optional; only those provided
 *  change. */
export type ExerciseEdit = Partial<{
  name: string;
  sets: number;
  reps: string;
  target: string;
  note: string;
  weighted: boolean;
  timed: boolean;
  tier: Tier;
  rest: string;
}>;

function buildExercise(sessions: ProgramSessions, key: SessionKey, spec: NewExercise): Exercise {
  return {
    id: makeExerciseId(sessions, key, spec.name),
    name: spec.name,
    sets: spec.sets,
    reps: spec.reps,
    target: spec.target,
    ...(spec.note ? { note: spec.note } : {}),
    ...(spec.weighted === false ? { weighted: false } : {}),
    ...(spec.timed ? { timed: true } : {}),
    ...(spec.tier ? { tier: spec.tier } : {}),
    ...(spec.rest ? { rest: spec.rest } : {}),
  };
}

/** Human-readable "reps 3×10→3×8" style summary of what an update changed, so the
 *  audit row and her Program screen say something concrete. */
function describeEdit(before: Exercise, changes: ExerciseEdit): string {
  const parts: string[] = [];
  const label: Record<keyof ExerciseEdit, string> = {
    name: "name",
    sets: "sets",
    reps: "reps",
    target: "load",
    note: "note",
    weighted: "weighted",
    timed: "timed",
    tier: "tier",
    rest: "rest",
  };
  for (const k of Object.keys(changes) as (keyof ExerciseEdit)[]) {
    const next = changes[k];
    if (next === undefined) continue;
    const prev = (before as Record<string, unknown>)[k];
    if (prev === next) continue;
    if (k === "note") {
      parts.push("note");
    } else {
      parts.push(`${label[k]} ${prev ?? "—"}→${next}`);
    }
  }
  return parts.join(", ");
}

/**
 * The single write path for program structure. Persists the new snapshot and an
 * audit row carrying the pre-change program, then returns a human summary.
 *
 * Note the snapshot is written whole rather than as a replayable op log. Undo is
 * therefore a point-in-time restore, which is honest: undoing an older change
 * also discards what was stacked on top of it, and the UI says so.
 */
export async function applyProgramEdit(
  edit: EditOp,
  rationale: string,
  source: "coach" | "manual" = "coach",
): Promise<EditResult> {
  const db = supabase();
  const { phaseId, before, beforeConfig, sessions } = await getStructure();

  if (!SESSION_ORDER.includes(edit.session_key)) {
    return { ok: false, error: `Unknown session "${edit.session_key}".` };
  }
  const session = sessions[edit.session_key];
  let summary: string;

  if (edit.op === "drop") {
    const idx = session.exercises.findIndex((e) => e.id === edit.exercise_id);
    if (idx === -1) {
      return { ok: false, error: notFound(sessions, edit.exercise_id, edit.session_key) };
    }
    if (session.exercises.length <= 1) {
      return { ok: false, error: `Refusing to drop the only exercise left in ${edit.session_key}.` };
    }
    summary = `Dropped ${session.exercises[idx].name} from ${edit.session_key}`;
    session.exercises.splice(idx, 1);
  } else if (edit.op === "add") {
    const ex = buildExercise(sessions, edit.session_key, edit.exercise);
    let at = session.exercises.length;
    if (edit.after_exercise_id) {
      const i = session.exercises.findIndex((e) => e.id === edit.after_exercise_id);
      if (i === -1) {
        return { ok: false, error: notFound(sessions, edit.after_exercise_id, edit.session_key) };
      }
      at = i + 1;
    }
    session.exercises.splice(at, 0, ex);
    summary = `Added ${ex.name} to ${edit.session_key}`;
  } else if (edit.op === "replace") {
    const idx = session.exercises.findIndex((e) => e.id === edit.exercise_id);
    if (idx === -1) {
      return { ok: false, error: notFound(sessions, edit.exercise_id, edit.session_key) };
    }
    const oldName = session.exercises[idx].name;
    const ex = buildExercise(sessions, edit.session_key, edit.exercise);
    session.exercises.splice(idx, 1, ex);
    summary = `Replaced ${oldName} with ${ex.name} in ${edit.session_key}`;
  } else if (edit.op === "update") {
    const idx = session.exercises.findIndex((e) => e.id === edit.exercise_id);
    if (idx === -1) {
      return { ok: false, error: notFound(sessions, edit.exercise_id, edit.session_key) };
    }
    const current = session.exercises[idx];
    const changed = describeEdit(current, edit.changes);
    if (!changed) {
      return { ok: false, error: "Nothing to update — those values already match." };
    }
    // Merge in place, keeping the id. Undefined fields are dropped so they don't
    // clobber existing values; note/rest cleared with "" are removed cleanly.
    const next: Exercise = { ...current };
    for (const [k, v] of Object.entries(edit.changes)) {
      if (v === undefined) continue;
      if ((k === "note" || k === "rest") && v === "") delete (next as Record<string, unknown>)[k];
      else (next as Record<string, unknown>)[k] = v;
    }
    session.exercises.splice(idx, 1, next);
    summary = `Retuned ${current.name} in ${edit.session_key} (${changed})`;
  } else {
    // move
    const idx = session.exercises.findIndex((e) => e.id === edit.exercise_id);
    if (idx === -1) {
      return { ok: false, error: notFound(sessions, edit.exercise_id, edit.session_key) };
    }
    const [ex] = session.exercises.splice(idx, 1);
    let at = 0;
    if (edit.after_exercise_id) {
      const i = session.exercises.findIndex((e) => e.id === edit.after_exercise_id);
      if (i === -1) {
        // Put it back before failing — we already spliced it out.
        session.exercises.splice(idx, 0, ex);
        return { ok: false, error: notFound(sessions, edit.after_exercise_id, edit.session_key) };
      }
      at = i + 1;
    }
    session.exercises.splice(at, 0, ex);
    summary = `Moved ${ex.name} ${edit.after_exercise_id ? "later" : "to the front"} in ${edit.session_key}`;
  }

  // Audit first: if the snapshot write fails we would rather have a change row
  // with no effect than an unexplained program with no record of what hit it.
  const { error: logError } = await db.from("hrl_program_changes").insert({
    session_key: edit.session_key,
    summary,
    rationale,
    source,
    before_snapshot: before,
    before_config: beforeConfig,
    phase_id: phaseId,
  });
  if (logError) return { ok: false, error: `Could not record the change: ${logError.message}` };

  if (phaseId) {
    const { error } = await db
      .from("hrl_phases")
      .update({ program_snapshot: sessions })
      .eq("id", phaseId);
    if (error) return { ok: false, error: `Could not save the program: ${error.message}` };
  } else {
    // No phase row yet (still on the synthesized seed phase) — create one so the
    // snapshot has an owner.
    const { error } = await db.from("hrl_phases").insert({
      phase_number: 3,
      name: "Hybrid Athlete — Strength-First, Endurance Rebuild",
      started_on: "2026-05-22",
      status: "active",
      program_snapshot: sessions,
    });
    if (error) return { ok: false, error: `Could not save the program: ${error.message}` };
  }

  return { ok: true, summary };
}

function notFound(sessions: ProgramSessions, id: string, key: SessionKey): string {
  const inSession = sessions[key].exercises.map((e) => `${e.id} (${e.name})`).join(", ");
  return `No exercise "${id}" in ${key}. That session currently has: ${inSession}`;
}

export async function fetchProgramChanges(limit = 25): Promise<ProgramChange[]> {
  const { data } = await supabase()
    .from("hrl_program_changes")
    .select("id, created_at, session_key, summary, rationale, source, reverted_at, phase_id")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as ProgramChange[];
}

/**
 * Point-in-time undo: restore the program to how it stood before `changeId`.
 * Anything stacked on top of that change goes with it — marked reverted so the
 * history stays truthful rather than silently rewritten.
 */
export async function revertProgramChange(changeId: string): Promise<EditResult> {
  const db = supabase();
  const { data: change, error } = await db
    .from("hrl_program_changes")
    .select("id, created_at, summary, before_snapshot, before_config, reverted_at, phase_id")
    .eq("id", changeId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!change) return { ok: false, error: "No such change." };
  if (change.reverted_at) return { ok: false, error: "That change is already undone." };

  // Restore THE PLAN THE CHANGE WAS MADE TO — not whichever plan is active now.
  // Rows from before plans carried an id fall back to the active plan.
  const planId = (change.phase_id as string | null) ?? (await fetchActivePhaseRow())?.id ?? null;
  if (planId) {
    const restore: Record<string, unknown> = { program_snapshot: change.before_snapshot };
    if (change.phase_id) restore.config = change.before_config ?? null;
    const { error: e } = await db.from("hrl_phases").update(restore).eq("id", planId);
    if (e) return { ok: false, error: e.message };
  }

  const now = new Date().toISOString();
  let undo = db
    .from("hrl_program_changes")
    .update({ reverted_at: now })
    .gte("created_at", change.created_at)
    .is("reverted_at", null);
  if (change.phase_id) undo = undo.eq("phase_id", change.phase_id as string);
  await undo;

  return { ok: true, summary: `Undone: ${change.summary}` };
}

export { catalogOf, findExerciseIn };


// ─── Plans: create, duplicate, save (with audit), apply a ladder step ────────

export type PlanRow = {
  id: string;
  phase_number: number;
  name: string;
  focus: string | null;
  status: string;
  started_on: string;
  ended_on: string | null;
  activated_on: string | null;
  program_snapshot: unknown;
  config: unknown;
  overrides_snapshot: unknown;
};

export async function fetchPlan(id: string): Promise<PlanRow | null> {
  const { data } = await supabase().from("hrl_phases").select("*").eq("id", id).maybeSingle();
  return (data as PlanRow | null) ?? null;
}

/** Copy a plan (exercises, rules, working targets) into a new INACTIVE plan.
 *  Nothing about the current plan or any log changes. */
export async function duplicatePlan(fromId: string, name: string, focus: string | null): Promise<PlanRow> {
  const db = supabase();
  const src = await fetchPlan(fromId);
  if (!src) throw new Error("Plan not found.");
  const { data: maxRow } = await db.from("hrl_phases").select("phase_number").order("phase_number", { ascending: false }).limit(1).maybeSingle();
  // The active plan's live targets are in hrl_program_overrides; an inactive
  // plan keeps its own snapshot of them.
  let overrides = src.overrides_snapshot ?? [];
  if (src.status === "active") {
    const { data: ovr } = await db.from("hrl_program_overrides").select("exercise_id, target, note");
    overrides = ovr ?? [];
  }
  const { data, error } = await db
    .from("hrl_phases")
    .insert({
      phase_number: ((maxRow?.phase_number as number | undefined) ?? 0) + 1,
      name,
      focus,
      started_on: new Date().toISOString().slice(0, 10),
      status: "inactive",
      program_snapshot: normalizeSnapshot(src.program_snapshot),
      config: planConfigOf(src.config, src.phase_number),
      overrides_snapshot: overrides,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as PlanRow;
}

/** The plan as the editor sees it: structure (no target overrides) + rules. */
export function draftOf(row: PlanRow): PlanDraft {
  return {
    name: row.name,
    focus: row.focus,
    sessions: normalizeSnapshot(row.program_snapshot),
    config: planConfigOf(row.config, row.phase_number),
  };
}

/**
 * Save an edited plan. `dryRun` returns the preview (the list of changes)
 * without writing. Otherwise writes the new structure + rules and one audit row
 * carrying the plan as it was, so the whole save can be undone.
 */
export async function savePlan(
  id: string,
  next: PlanDraft,
  opts: { dryRun?: boolean; rationale?: string } = {},
): Promise<{ ok: true; changes: string[] } | { ok: false; error: string }> {
  const row = await fetchPlan(id);
  if (!row) return { ok: false, error: "Plan not found." };
  const before = draftOf(row);
  const after: PlanDraft = {
    name: next.name.trim() || before.name,
    focus: next.focus?.trim() || null,
    sessions: normalizeSnapshot(next.sessions),
    config: planConfigOf(next.config),
  };
  const changes = diffPlan(before, after);
  if (opts.dryRun || !changes.length) return { ok: true, changes };

  const db = supabase();
  const fullTouched = changes.some((c) => c.startsWith(`${after.config.fullSession}:`) || /^Ladder|^Progression|^Sessions at a dose/.test(c));
  const { error: logError } = await db.from("hrl_program_changes").insert({
    session_key: fullTouched ? after.config.fullSession : null,
    summary: `Edited plan "${after.name}": ${changes.length > 3 ? `${changes.slice(0, 3).join("; ")} (+${changes.length - 3} more)` : changes.join("; ")}`,
    rationale: opts.rationale?.trim() || "Edited in the plan editor.",
    source: "manual",
    before_snapshot: row.program_snapshot,
    before_config: row.config,
    phase_id: id,
  });
  if (logError) return { ok: false, error: `Could not record the change: ${logError.message}` };
  const { error } = await db
    .from("hrl_phases")
    .update({ name: after.name, focus: after.focus, program_snapshot: after.sessions, config: after.config })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, changes };
}

/** Apply ONE confirmed ladder step to the active plan's full workout. */
export async function applyLadderStepToActivePlan(step: LadderStep, rationale: string): Promise<EditResult> {
  const phase = await fetchActivePhaseRow();
  if (!phase) return { ok: false, error: "No active plan." };
  const config = planConfigOf(phase.config, phase.phase_number);
  const sessions = normalizeSnapshot(phase.program_snapshot);
  const full = sessions[config.fullSession];
  if (ladderApplied(step, full)) return { ok: false, error: "That step is already in the workout." };
  const newId = makeExerciseId(sessions, config.fullSession, step.change.kind === "add_exercise" ? step.change.exercise.name : "step");
  const nextFull = applyLadderStep(step, full, newId);
  if (!nextFull) return { ok: false, error: "That step doesn't fit the current workout (the exercise it changes isn't there)." };
  sessions[config.fullSession] = nextFull;
  const db = supabase();
  const summary = `${LADDER_PREFIX}${step.offer.split(/[.:]/)[0]}`;
  const { error: logError } = await db.from("hrl_program_changes").insert({
    session_key: config.fullSession,
    summary,
    rationale,
    source: "manual",
    before_snapshot: phase.program_snapshot,
    before_config: phase.config,
    phase_id: phase.id,
  });
  if (logError) return { ok: false, error: logError.message };
  const { error } = await db.from("hrl_phases").update({ program_snapshot: sessions }).eq("id", phase.id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, summary };
}


/**
 * Apply ONE confirmed weight step (rep-range plans): set the lift's target to
 * the new weight in every session of the active plan that has it (the leg press
 * lives in both A and B), drop its "trial range" tag, and clear any working
 * override that would mask it. Audited and undoable like any program change.
 */
export async function applyWeightToActivePlan(exerciseId: string, toTarget: string, rationale: string): Promise<EditResult> {
  const phase = await fetchActivePhaseRow();
  if (!phase) return { ok: false, error: "No active plan." };
  const sessions = normalizeSnapshot(phase.program_snapshot);
  let name = "";
  let from = "";
  const touched: SessionKey[] = [];
  for (const key of SESSION_ORDER) {
    const ex = sessions[key].exercises.find((e) => e.id === exerciseId);
    if (!ex) continue;
    const config = planConfigOf(phase.config, phase.phase_number);
    const inPlan = [config.fullSession, ...config.sequence, config.shortSession, config.homeSession].includes(key);
    if (!inPlan) continue;
    name = ex.name;
    from = ex.target;
    ex.target = toTarget;
    delete ex.trial;
    touched.push(key);
  }
  if (!touched.length) return { ok: false, error: "That lift isn't in the active plan." };
  const db = supabase();
  const summary = `Progression · ${name}: ${from} → ${toTarget}`;
  const { error: logError } = await db.from("hrl_program_changes").insert({
    session_key: touched[0],
    summary,
    rationale,
    source: "manual",
    before_snapshot: phase.program_snapshot,
    before_config: phase.config,
    phase_id: phase.id,
  });
  if (logError) return { ok: false, error: logError.message };
  const { error } = await db.from("hrl_phases").update({ program_snapshot: sessions }).eq("id", phase.id);
  if (error) return { ok: false, error: error.message };
  // A working override on this lift would hide the confirmed target.
  await db.from("hrl_program_overrides").delete().eq("exercise_id", exerciseId);
  return { ok: true, summary };
}


/** The active plan's name and rules (server). */
export async function getActivePlanConfig(): Promise<{ name: string; config: PlanConfig }> {
  const { data } = await supabase().from("hrl_phases").select("name, config, phase_number").eq("status", "active").maybeSingle();
  return {
    name: (data?.name as string | undefined) ?? "Current plan",
    config: planConfigOf(data?.config ?? null, data?.phase_number as number | undefined),
  };
}
