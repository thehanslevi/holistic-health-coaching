import { SESSION_ORDER, type Exercise, type SessionKey } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { EXERCISE_ARCHIVE, humanizeId } from "@/lib/exercise-archive";
import { setsByExercise } from "@/lib/log-view";
import { loadLb } from "@/lib/sets";
import { isSessionLog, type LogRow, type SessionLogData, type SetEntry } from "@/lib/types";

// Every lift she has a record of, plus every lift in any plan, in one list.
//
// The plan used to be the only place a lift could come from: eleven lifts in
// the A/B rotation, with about forty more from earlier plans sitting in the
// logs unused. This is the menu the coach picks from when it writes a week, and
// what a stand-in or an extra lift is matched against. Built fresh from the logs
// each time, so nothing here can go stale.
//
// Pure and client-safe.

export type LibraryEntry = {
  id: string;
  name: string;
  region?: Exercise["region"];
  loadType?: Exercise["loadType"];
  loadBasis?: Exercise["loadBasis"];
  /** Smallest practical weight step, in lb. */
  increment?: number;
  /** Assisted lifts: the assistance on her most recent session. */
  lastAssistLb: number | null;
  /** Workouts in the current rotation that include it. */
  inPlan: SessionKey[];
  /** The current plan's prescription, when it is in the rotation. */
  plan?: { sets: number; reps: string; target: string; trial: boolean };
  /** Sessions with at least one working set logged. */
  sessions: number;
  lastDate: string | null;
  /** The heaviest working set of the most recent session, in plain words. */
  lastSet: string | null;
  lastWeightLb: number | null;
  bestWeightLb: number | null;
  /** Reps on the heaviest working set of her most recent session. */
  lastReps: number | null;
  /** Her most recent reps-left answer for this lift (5 = "5+", -1 = form broke). */
  lastRir: number | null;
  lastRirDate: string | null;
  /** Assisted lifts: the least and most assistance she has logged. */
  assistRange: { least: number; most: number } | null;
};

const regionFromId = (id: string): Exercise["region"] | undefined =>
  /^(l\d|g\d)_/.test(id) ? "lower" : /^u\d_/.test(id) ? "upper" : /^c\d_/.test(id) ? "core" : undefined;

function setWords(e: SetEntry): string {
  const unit = e.unit === "kg" ? " kg" : "";
  if (e.assistWeight) return `${e.reps || "?"} reps at ${e.assistWeight}${unit} assist`;
  if (e.weight && e.reps) return `${e.weight}${unit} × ${e.reps}`;
  if (e.weight) return `${e.weight}${unit}`;
  if (e.reps) return `${e.reps} reps`;
  if (e.duration) return e.duration;
  return "";
}

export function buildLibrary(input: {
  logs: LogRow[];
  sessions: ProgramSessions;
  /** The current rotation's workouts (config.sequence). */
  rotation: SessionKey[];
}): LibraryEntry[] {
  const byId = new Map<string, LibraryEntry>();
  const rotation = new Set(input.rotation);

  // Rotation first, so its prescription names the entry; older plans fill in the rest.
  const order = [...SESSION_ORDER].sort((a, b) => Number(rotation.has(b)) - Number(rotation.has(a)));
  for (const key of order) {
    for (const ex of input.sessions[key].exercises) {
      if (/^READ FIRST/i.test(ex.name)) continue;
      let entry = byId.get(ex.id);
      if (!entry) {
        entry = {
          id: ex.id,
          name: ex.name,
          region: ex.region ?? regionFromId(ex.id),
          loadType: ex.loadType ?? (ex.timed ? "timed" : ex.weighted === false ? "bodyweight" : "external"),
          loadBasis: ex.loadBasis,
          increment: ex.increment,
          inPlan: [],
          sessions: 0,
          lastDate: null,
          lastSet: null,
          lastWeightLb: null,
          bestWeightLb: null,
          lastReps: null,
          lastRir: null,
          lastRirDate: null,
          assistRange: null,
          lastAssistLb: null,
        };
        byId.set(ex.id, entry);
      }
      if (rotation.has(key)) {
        entry.inPlan.push(key);
        // A lift in both workouts keeps the prescription that names a load.
        if (!entry.plan || !/\d/.test(entry.plan.target)) {
          entry.plan = { sets: ex.sets, reps: ex.reps, target: ex.target, trial: !!ex.trial };
        }
      }
    }
  }

  const sorted = input.logs
    .filter(isSessionLog)
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at) || a.created_at.localeCompare(b.created_at));
  for (const row of sorted) {
    const data = row.data as SessionLogData;
    const bySets = setsByExercise(data.sets);
    // Her log is what she did (her words, 2026-11-18). An effort answer
    // counts only on a lift with sets in that session: the Nov 16 log has a
    // leg-press answer and no leg-press sets, and she didn't leg press that day.
    for (const [id, record] of Object.entries(data.exercises ?? {})) {
      const entry = byId.get(id);
      if (!entry || record?.skipped || typeof record?.rir !== "number") continue;
      const filled = (bySets.get(id) ?? []).some((s) => s.entry.reps || s.entry.weight || s.entry.duration || s.entry.assistWeight);
      if (!filled) continue;
      entry.lastRir = record.rir;
      entry.lastRirDate = row.logged_at;
    }
    for (const [id, sets] of bySets) {
      const filled = sets.filter((s) => s.entry.reps || s.entry.weight || s.entry.duration || s.entry.assistWeight);
      if (!filled.length) continue;
      let entry = byId.get(id);
      if (!entry) {
        const record = data.exercises?.[id];
        const archived = EXERCISE_ARCHIVE[id];
        entry = {
          id,
          name: record?.name ?? archived?.name ?? humanizeId(id),
          region: regionFromId(id),
          loadType: record?.loadType ?? archived?.loadType ?? "external",
          loadBasis: record?.loadBasis,
          inPlan: [],
          sessions: 0,
          lastDate: null,
          lastSet: null,
          lastWeightLb: null,
          bestWeightLb: null,
          lastReps: null,
          lastRir: null,
          lastRirDate: null,
          assistRange: null,
          lastAssistLb: null,
        };
        byId.set(id, entry);
      }
      const top = filled.reduce((best, s) => (loadLb(s.entry) > loadLb(best.entry) ? s : best), filled[0]);
      const topLb = loadLb(top.entry);
      entry.sessions += 1;
      entry.lastDate = row.logged_at;
      const assists = filled.map((s) => Number(s.entry.assistWeight)).filter((a) => Number.isFinite(a) && a > 0);
      entry.lastAssistLb = assists.length ? Math.min(...assists) : entry.lastAssistLb;
      for (const s of filled) {
        const a = Number(s.entry.assistWeight);
        if (!Number.isFinite(a) || a <= 0) continue;
        entry.assistRange = entry.assistRange
          ? { least: Math.min(entry.assistRange.least, a), most: Math.max(entry.assistRange.most, a) }
          : { least: a, most: a };
      }
      entry.lastSet = setWords(top.entry) || null;
      entry.lastWeightLb = topLb > 0 ? topLb : null;
      const reps = Number(top.entry.reps);
      entry.lastReps = Number.isFinite(reps) && reps > 0 ? reps : null;
      if (topLb > 0 && topLb > (entry.bestWeightLb ?? 0)) entry.bestWeightLb = topLb;
    }
  }

  return [...byId.values()].sort(
    (a, b) => Number(b.inPlan.length > 0) - Number(a.inPlan.length > 0) || b.sessions - a.sessions || a.name.localeCompare(b.name),
  );
}

/** The library as the coach reads it: one line per lift. */
export function libraryText(entries: LibraryEntry[]): string {
  const line = (e: LibraryEntry) => {
    const parts = [`[${e.id}] ${e.name}`];
    if (e.region) parts.push(e.region);
    if (e.loadType && e.loadType !== "external") parts.push(e.loadType);
    if (e.plan) parts.push(`in the plan (${e.inPlan.join("/")}): ${e.plan.sets} × ${e.plan.reps} at ${e.plan.target}${e.plan.trial ? " (trial range)" : ""}`);
    parts.push(e.lastDate ? `last ${e.lastDate}: ${e.lastSet ?? "logged"} · ${e.sessions} session${e.sessions === 1 ? "" : "s"}` : "never logged");
    if (e.bestWeightLb && e.bestWeightLb !== e.lastWeightLb) parts.push(`heaviest ${e.bestWeightLb} lb`);
    if (e.assistRange) parts.push(`assistance logged from ${e.assistRange.most} down to ${e.assistRange.least} lb (less is harder)`);
    if (e.lastRir != null && e.lastRirDate) {
      const left = e.lastRir < 0 ? "form broke" : e.lastRir >= 5 ? "5+ clean reps left" : `${e.lastRir} clean rep${e.lastRir === 1 ? "" : "s"} left`;
      parts.push(`last effort answer ${e.lastRirDate}: ${left}`);
    }
    return `- ${parts.join(" · ")}`;
  };
  return ["HER LIBRARY (every lift on record or in any plan; use the id in brackets):", ...entries.map(line)].join("\n");
}
