// The coached plan in the database (hrl_blocks, hrl_plan_sessions,
// hrl_plan_rewrites). Server only: service-role client.
//
// Nothing is overwritten. A rewrite inserts the sessions it changes and marks
// the ones they replace, and "put it back" swaps them again, so what the plan
// said is always on record.

import { supabase } from "@/lib/supabase";
import { kindOf, type BlockDraft, type PlannedDay, type WeekDraft, type WeekShape } from "@/lib/week-plan";
import { planRewrite, type PlanBlock, type PlanChange, type PlanRewrite, type PlanSession, type PlanSessionStatus, type PlanState, type RewriteTrigger } from "@/lib/plan-view";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow, type SessionLogData } from "@/lib/types";
import { setsByExercise } from "@/lib/log-view";

type Row = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export function sessionOf(r: Row): PlanSession {
  return {
    id: r.id as string,
    slot: (r.slot as number) ?? 1,
    status: r.status as PlanSessionStatus,
    logId: (r.log_id as string | null) ?? null,
    rewriteId: (r.rewrite_id as string | null) ?? null,
    replacedBy: (r.replaced_by as string | null) ?? null,
    date: String(r.date).slice(0, 10),
    discipline: r.discipline as PlannedDay["discipline"],
    title: r.title as string,
    key: !!r.key,
    minutes: (r.minutes as number | null) ?? null,
    purpose: r.purpose as string,
    ...(str(r.activity) ? { activity: r.activity as string } : {}),
    ...(str(r.detail) ? { detail: r.detail as string } : {}),
    ...(Array.isArray(r.lifts) ? { lifts: r.lifts as PlannedDay["lifts"] } : {}),
    ...(Array.isArray(r.care) ? { care: r.care as PlannedDay["care"] } : {}),
  };
}

function blockOf(r: Row): PlanBlock {
  return {
    id: r.id as string,
    status: r.status as PlanBlock["status"],
    name: r.name as string,
    aim: r.aim as string,
    startsOn: String(r.starts_on).slice(0, 10),
    weeks: r.weeks as number,
    lifts: (r.lifts as BlockDraft["lifts"]) ?? [],
    running: (r.running as string[]) ?? [],
    aerobic: (r.aerobic as string[]) ?? [],
    changes: (r.changes as BlockDraft["changes"]) ?? [],
  };
}

function rewriteOf(r: Row): PlanRewrite {
  return {
    id: r.id as string,
    createdAt: r.created_at as string,
    trigger: r.trigger as RewriteTrigger,
    triggerRef: (r.trigger_ref as string | null) ?? null,
    status: r.status as PlanRewrite["status"],
    from: String(r.from_date).slice(0, 10),
    to: String(r.to_date).slice(0, 10),
    note: (r.note as string | null) ?? null,
    changes: (r.changes as PlanChange[]) ?? [],
    error: (r.error as string | null) ?? null,
    finishedAt: (r.finished_at as string | null) ?? null,
  };
}

/** A planned session as a row (no id: the database gives one). */
function rowOf(d: PlannedDay, blockId: string, rewriteId: string, slot: number): Row {
  return {
    block_id: blockId,
    rewrite_id: rewriteId,
    date: d.date,
    slot,
    discipline: d.discipline,
    title: d.title,
    key: !!d.key,
    minutes: d.minutes ?? null,
    purpose: d.purpose,
    activity: d.activity ?? null,
    detail: d.detail ?? null,
    lifts: d.lifts?.length ? d.lifts : null,
    care: d.care?.length ? d.care : null,
    status: "planned",
  };
}

export async function activeBlock(): Promise<PlanBlock | null> {
  const { data, error } = await supabase().from("hrl_blocks").select("*").eq("status", "active").maybeSingle();
  if (error) throw new Error(error.message);
  return data ? blockOf(data) : null;
}

/** The block, its live sessions from `from` to `to`, the sessions recent
 *  rewrites replaced (for the red pen), and those rewrites. */
export async function readPlan(from: string, to: string): Promise<PlanState> {
  const db = supabase();
  const block = await activeBlock();
  if (!block) return { block: null, sessions: [], replaced: [], rewrites: [] };
  const [sessionsRes, rewritesRes] = await Promise.all([
    db.from("hrl_plan_sessions").select("*").eq("block_id", block.id).gte("date", from).lte("date", to).neq("status", "replaced").order("date").order("slot"),
    db.from("hrl_plan_rewrites").select("*").eq("block_id", block.id).order("created_at", { ascending: false }).limit(30),
  ]);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (rewritesRes.error) throw new Error(rewritesRes.error.message);
  // A rewrite still "running" after ten minutes outlived its function: it
  // didn't finish, and the plan stayed as it was.
  const stale = (rewritesRes.data ?? []).filter((r) => r.status === "running" && Date.now() - Date.parse(r.created_at as string) > 10 * 60_000);
  for (const r of stale) {
    await failRewrite(r.id as string, "Didn't finish; the week stayed as it was.");
    r.status = "failed";
  }
  const rewrites = (rewritesRes.data ?? []).map(rewriteOf).filter((r) => r.to >= from && r.from <= to);
  const beforeIds = [...new Set(rewrites.flatMap((r) => r.changes.map((c) => c.before)).filter((id): id is string => !!id))];
  let replaced: PlanSession[] = [];
  if (beforeIds.length) {
    const { data, error } = await db.from("hrl_plan_sessions").select("*").in("id", beforeIds);
    if (error) throw new Error(error.message);
    replaced = (data ?? []).map(sessionOf);
  }
  return { block, sessions: (sessionsRes.data ?? []).map(sessionOf), replaced, rewrites };
}

/** Store a new block and its first days. The block before it, and anything it
 *  still had planned from `from` on, are marked replaced. */
export async function saveFirstWeek(input: {
  block: BlockDraft;
  week: WeekDraft;
  from: string;
  to: string;
  phaseId: string | null;
  model?: string;
  seconds?: number;
}): Promise<{ blockId: string; rewriteId: string; sessions: number }> {
  const db = supabase();
  const old = await activeBlock();
  if (old) {
    const now = new Date().toISOString();
    const a = await db.from("hrl_plan_sessions").update({ status: "replaced", replaced_at: now }).eq("block_id", old.id).eq("status", "planned").gte("date", input.from);
    if (a.error) throw new Error(a.error.message);
    const b = await db.from("hrl_blocks").update({ status: "replaced" }).eq("id", old.id);
    if (b.error) throw new Error(b.error.message);
  }
  const { block } = input;
  const blockRes = await db
    .from("hrl_blocks")
    .insert({
      phase_id: input.phaseId,
      status: "active",
      name: block.name,
      aim: block.aim,
      starts_on: block.startsOn,
      weeks: block.weeks,
      lifts: block.lifts,
      running: block.running,
      aerobic: block.aerobic,
      changes: block.changes,
      model: input.model ?? null,
    })
    .select("id")
    .single();
  if (blockRes.error) throw new Error(blockRes.error.message);
  const blockId = blockRes.data.id as string;
  const rw = await db
    .from("hrl_plan_rewrites")
    .insert({
      block_id: blockId,
      trigger: "first",
      status: "applied",
      from_date: input.from,
      to_date: input.to,
      note: input.week.note,
      changes: [],
      finished_at: new Date().toISOString(),
      seconds: input.seconds ?? null,
      model: input.model ?? null,
    })
    .select("id")
    .single();
  if (rw.error) throw new Error(rw.error.message);
  const rewriteId = rw.data.id as string;
  const slots = new Map<string, number>();
  const rows = input.week.days.map((d) => {
    const slot = (slots.get(d.date) ?? 0) + 1;
    slots.set(d.date, slot);
    return rowOf(d, blockId, rewriteId, slot);
  });
  const ins = await db.from("hrl_plan_sessions").insert(rows);
  if (ins.error) throw new Error(ins.error.message);
  return { blockId, rewriteId, sessions: rows.length };
}

/** Open a rewrite. Null when another is still running (the plan changes one
 *  rewrite at a time; a later save or the morning run picks up what it missed). */
export async function beginRewrite(input: { trigger: RewriteTrigger; ref: string | null; from: string; to: string }): Promise<string | null> {
  const db = supabase();
  const block = await activeBlock();
  if (!block) return null;
  const since = new Date(Date.now() - 6 * 60_000).toISOString();
  const running = await db.from("hrl_plan_rewrites").select("id").eq("block_id", block.id).eq("status", "running").gte("created_at", since).limit(1);
  if (running.error) throw new Error(running.error.message);
  if (running.data?.length) return null;
  const res = await db
    .from("hrl_plan_rewrites")
    .insert({ block_id: block.id, trigger: input.trigger, trigger_ref: input.ref, status: "running", from_date: input.from, to_date: input.to })
    .select("id")
    .single();
  if (res.error) throw new Error(res.error.message);
  return res.data.id as string;
}

export async function failRewrite(id: string, error: string, seconds?: number): Promise<void> {
  await supabase()
    .from("hrl_plan_rewrites")
    .update({ status: "failed", error: error.slice(0, 2000), finished_at: new Date().toISOString(), seconds: seconds ?? null })
    .eq("id", id);
}

/** Apply an accepted rewrite: unchanged sessions keep their rows; changed ones
 *  are swapped, each change with the coach's reason. */
export async function applyRewrite(id: string, draft: WeekDraft, meta: { seconds?: number; model?: string } = {}): Promise<PlanChange[]> {
  const db = supabase();
  const rwRes = await db.from("hrl_plan_rewrites").select("*").eq("id", id).single();
  if (rwRes.error) throw new Error(rwRes.error.message);
  const rewrite = rewriteOf(rwRes.data);
  const blockId = rwRes.data.block_id as string;
  const cur = await db.from("hrl_plan_sessions").select("*").eq("block_id", blockId).gte("date", rewrite.from).lte("date", rewrite.to).neq("status", "replaced");
  if (cur.error) throw new Error(cur.error.message);
  const plan = planRewrite((cur.data ?? []).map(sessionOf), draft.days, rewrite.from, rewrite.to);
  const now = new Date().toISOString();
  const changes: PlanChange[] = [];

  for (const r of plan.replace) {
    const ins = await db.from("hrl_plan_sessions").insert(rowOf(r.after, blockId, id, r.slot)).select("id").single();
    if (ins.error) throw new Error(ins.error.message);
    const up = await db.from("hrl_plan_sessions").update({ status: "replaced", replaced_by: ins.data.id, replaced_at: now }).eq("id", r.before.id).eq("status", "planned");
    if (up.error) throw new Error(up.error.message);
    changes.push({ before: r.before.id, after: ins.data.id as string, date: r.before.date, why: r.why });
  }
  for (const a of plan.add) {
    const ins = await db.from("hrl_plan_sessions").insert(rowOf(a.after, blockId, id, a.slot)).select("id").single();
    if (ins.error) throw new Error(ins.error.message);
    changes.push({ before: null, after: ins.data.id as string, date: a.after.date, why: a.why });
  }
  for (const r of plan.remove) {
    const up = await db.from("hrl_plan_sessions").update({ status: "replaced", replaced_at: now }).eq("id", r.before.id).eq("status", "planned");
    if (up.error) throw new Error(up.error.message);
    changes.push({ before: r.before.id, after: null, date: r.before.date, why: r.why });
  }
  const fin = await db
    .from("hrl_plan_rewrites")
    .update({ status: "applied", note: draft.note, changes, finished_at: now, seconds: meta.seconds ?? null, model: meta.model ?? null })
    .eq("id", id);
  if (fin.error) throw new Error(fin.error.message);
  return changes;
}

/** Undo one change: the session the plan had comes back, the coach's version
 *  steps aside. Refused once she has done the new version. */
export async function putBack(rewriteId: string, index: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = supabase();
  const rwRes = await db.from("hrl_plan_rewrites").select("*").eq("id", rewriteId).maybeSingle();
  if (rwRes.error) return { ok: false, error: rwRes.error.message };
  if (!rwRes.data) return { ok: false, error: "That change isn't on record." };
  const rewrite = rewriteOf(rwRes.data);
  const change = rewrite.changes[index];
  if (!change) return { ok: false, error: "That change isn't on record." };
  if (change.undone) return { ok: true };
  const now = new Date().toISOString();
  if (change.after) {
    const after = await db.from("hrl_plan_sessions").select("status").eq("id", change.after).maybeSingle();
    if (after.data && after.data.status !== "planned") return { ok: false, error: "You've already done this one, so it stays." };
    const up = await db.from("hrl_plan_sessions").update({ status: "replaced", replaced_by: change.before, replaced_at: now }).eq("id", change.after);
    if (up.error) return { ok: false, error: up.error.message };
  }
  if (change.before) {
    const up = await db.from("hrl_plan_sessions").update({ status: "planned", replaced_by: null, replaced_at: null }).eq("id", change.before);
    if (up.error) return { ok: false, error: up.error.message };
  }
  const changes = rewrite.changes.map((c, i) => (i === index ? { ...c, undone: true } : c));
  const fin = await db.from("hrl_plan_rewrites").update({ changes }).eq("id", rewriteId);
  if (fin.error) return { ok: false, error: fin.error.message };
  return { ok: true };
}

// ─── Her record against the plan ─────────────────────────────────────────────

/** What a logged workout counts as, in the plan's terms. */
function logKind(row: LogRow, countsAs?: WeekShape["countsAs"]) {
  if (isSessionLog(row)) return "strength";
  if (isRunLog(row)) return "run";
  if (isXtrainLog(row)) {
    const name = String(row.data.modality ?? "");
    return kindOf({ discipline: "activity", activity: name, title: name }, countsAs);
  }
  return null;
}

/** Link a saved log to the planned session it did: by the id the logger sent,
 *  or the planned session of the same kind that day. Strength is "partial"
 *  when a core lift went without a set. Returns the session, or null. */
export async function linkLog(row: LogRow, countsAs?: WeekShape["countsAs"]): Promise<PlanSession | null> {
  const db = supabase();
  const block = await activeBlock();
  if (!block) return null;
  const data = row.data as SessionLogData & { planSessionId?: string };
  let target: PlanSession | null = null;
  if (typeof data.planSessionId === "string" && data.planSessionId) {
    const r = await db.from("hrl_plan_sessions").select("*").eq("id", data.planSessionId).maybeSingle();
    if (r.data) target = sessionOf(r.data);
  }
  if (!target) {
    const kind = logKind(row, countsAs);
    if (!kind) return null;
    const r = await db.from("hrl_plan_sessions").select("*").eq("block_id", block.id).eq("date", row.logged_at.slice(0, 10)).eq("status", "planned").order("slot");
    if (r.error) throw new Error(r.error.message);
    const same = (r.data ?? []).map(sessionOf).filter((s) => kindOf(s, countsAs) === kind || (kind === "ride" && kindOf(s, countsAs) === "rideOrSwim"));
    target = same[0] ?? null;
  }
  if (!target || target.status !== "planned") return target;
  let status: PlanSessionStatus = "done";
  if (target.discipline === "strength" && isSessionLog(row)) {
    // Her log is what she did: a core lift with no sets wasn't done.
    const done = setsByExercise(data.sets);
    const missed = (target.lifts ?? []).filter((l) => l.core && l.exerciseId && !done.get(l.exerciseId)?.length);
    if (missed.length) status = "partial";
  }
  const up = await db.from("hrl_plan_sessions").update({ status, log_id: row.id }).eq("id", target.id);
  if (up.error) throw new Error(up.error.message);
  return { ...target, status, logId: row.id };
}

const WATCH_KIND: Record<string, string> = { running: "run", cycling: "ride", swimming: "swim", strength: "strength" };

/** Planned sessions on `date` with nothing logged and no Watch workout of the
 *  same kind are missed. A Watch workout with no log counts as done: the Watch
 *  says it happened. Returns the sessions marked missed. */
export async function markMissed(date: string, countsAs?: WeekShape["countsAs"]): Promise<PlanSession[]> {
  const db = supabase();
  const block = await activeBlock();
  if (!block) return [];
  const [planned, watch] = await Promise.all([
    db.from("hrl_plan_sessions").select("*").eq("block_id", block.id).eq("date", date).eq("status", "planned").neq("discipline", "rest"),
    db.from("hrl_workouts").select("uuid, type, activity:raw->>activity").eq("local_date", date),
  ]);
  if (planned.error) throw new Error(planned.error.message);
  const seen = (watch.data ?? []).map((w) => ({ kind: WATCH_KIND[String(w.type)] ?? null, activity: String((w as Row).activity ?? "").toLowerCase() }));
  const missed: PlanSession[] = [];
  for (const s of (planned.data ?? []).map(sessionOf)) {
    const k = kindOf(s, countsAs);
    const onWatch = seen.some((w) => w.kind === k || (!!s.activity && w.activity === s.activity.toLowerCase()));
    const status: PlanSessionStatus = onWatch ? "done" : "missed";
    const up = await db.from("hrl_plan_sessions").update({ status }).eq("id", s.id).eq("status", "planned");
    if (up.error) throw new Error(up.error.message);
    if (status === "missed") missed.push({ ...s, status });
  }
  return missed;
}
