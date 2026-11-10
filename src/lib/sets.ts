import { setsByExercise, sessionModeOf } from "@/lib/log-view";
import type { Exercise } from "@/lib/program";
import { isSessionLog, type ExerciseRecord, type LogRow, type SessionLogData, type SetEntry, type SessionMode } from "@/lib/types";

// Which earlier sets a set can be compared with.
//
// Two sets compare only when they're the same thing done the same way: same
// exercise, same equipment, same load basis (per hand vs total), same unit
// family, same side, same version of the drill, and not a substitution. A row
// on a different machine is a different number, not a PR; 20 lb per hand is not
// 20 lb total.
//
// Old logs never recorded equipment or load basis. Those compare with each
// other (that's how her history was always read) but NOT with a set whose
// equipment IS recorded — unknown isn't proven the same.

export type SetContext = {
  exerciseId: string;
  equipment?: string | null;
  loadBasis?: "total" | "per_hand" | null;
  side?: "L" | "R" | null;
  variant?: string | null;
};

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The identity two sets must share to be compared. Only "per hand" splits on
 *  load basis: a total (bar or stack) is how every weight was logged before
 *  basis was recorded, so a stated "total" still compares with old sets. */
export function compareKey(c: SetContext): string {
  const basis = c.loadBasis === "per_hand" ? "per_hand" : "∅";
  return [c.exerciseId, norm(c.equipment) || "∅", basis, c.side ?? "both", c.variant ?? "∅"].join("|");
}

export type PastSet = {
  logId: string;
  date: string;
  mode: SessionMode;
  n: number;
  entry: SetEntry;
  record: ExerciseRecord | null;
  key: string;
};

function contextOf(data: SessionLogData, exerciseId: string, entry: SetEntry): SetContext {
  const rec = data.exercises?.[exerciseId];
  return {
    exerciseId,
    equipment: rec?.equipment ?? null,
    loadBasis: rec?.loadBasis ?? null,
    side: entry.side ?? null,
    variant: data.variants?.[exerciseId] ?? null,
  };
}

/** Every set ever logged for one exercise, newest session first. Substituted
 *  work is filed under the substitute, never under what it replaced. */
export function pastSets(logs: LogRow[], exerciseId: string, excludeLogId?: string): PastSet[] {
  const out: PastSet[] = [];
  const sorted = logs
    .filter(isSessionLog)
    .filter((r) => r.id !== excludeLogId)
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at));
  for (const r of sorted) {
    const d = r.data as SessionLogData;
    const sets = setsByExercise(d.sets).get(exerciseId);
    if (!sets) continue;
    for (const s of sets) {
      out.push({
        logId: r.id,
        date: r.logged_at,
        mode: sessionModeOf(d),
        n: s.n,
        entry: s.entry,
        record: d.exercises?.[exerciseId] ?? null,
        key: compareKey(contextOf(d, exerciseId, s.entry)),
      });
    }
  }
  return out;
}

/** The most recent session's sets that compare with `ctx`, in set order.
 *  `reference` is the most recent set of the same exercise that does NOT
 *  compare (other machine, unknown setup) — shown, labelled, never a PR. */
export function lastComparable(
  logs: LogRow[],
  ctx: SetContext,
  excludeLogId?: string,
): { sets: PastSet[]; reference: PastSet | null } {
  const key = compareKey(ctx);
  const all = pastSets(logs, ctx.exerciseId, excludeLogId);
  const firstMatch = all.find((s) => s.key === key);
  const sets = firstMatch
    ? all.filter((s) => s.logId === firstMatch.logId && s.key === key).sort((a, b) => a.n - b.n)
    : [];
  const reference = firstMatch ? null : (all[0] ?? null);
  return { sets, reference };
}

/** Load in pounds for comparison — kg converted; never assistance. */
export function loadLb(e: SetEntry): number {
  const w = Number(e.weight);
  if (!Number.isFinite(w) || w <= 0) return 0;
  return e.unit === "kg" ? w * 2.20462 : w;
}

/** Heaviest comparable earlier load (lb), or 0. */
export function comparableBest(logs: LogRow[], ctx: SetContext, excludeLogId?: string): number {
  const key = compareKey(ctx);
  let best = 0;
  for (const s of pastSets(logs, ctx.exerciseId, excludeLogId)) {
    if (s.key === key) best = Math.max(best, loadLb(s.entry));
  }
  return best;
}

export type PR = { exerciseId: string; name: string; top: number; previous: number; unit: "lb" | "kg"; equipment?: string };

/**
 * New personal bests in one saved session. Only external load, only against
 * comparable earlier sets, only when there IS an earlier comparable set (a first
 * time on a new machine is a baseline, not a record). Short and home sessions
 * set no records — they're fallbacks, not tests.
 */
export function sessionPRs(logs: LogRow[], row: LogRow & { data: SessionLogData }, names: Record<string, string> = {}): PR[] {
  if (sessionModeOf(row.data) !== "full") return [];
  const prs: PR[] = [];
  for (const [id, sets] of setsByExercise(row.data.sets)) {
    const rec = row.data.exercises?.[id];
    if (rec?.loadType && rec.loadType !== "external") continue;
    if (rec?.substitutedFor) continue;
    const byKey = new Map<string, { top: number; unit: "lb" | "kg" }>();
    for (const s of sets) {
      if (s.entry.assistWeight || !s.entry.weight) continue;
      const k = compareKey(contextOf(row.data, id, s.entry));
      const lb = loadLb(s.entry);
      if (lb > (byKey.get(k)?.top ?? 0)) byKey.set(k, { top: lb, unit: s.entry.unit ?? "lb" });
    }
    for (const [k, { top, unit }] of byKey) {
      const [, , , side, variant] = k.split("|");
      const prev = comparableBest(
        logs,
        {
          exerciseId: id,
          equipment: rec?.equipment ?? null,
          loadBasis: rec?.loadBasis ?? null,
          side: side === "both" ? null : (side as "L" | "R"),
          variant: variant === "∅" ? null : variant,
        },
        row.id,
      );
      if (prev > 0 && top > prev) {
        prs.push({
          exerciseId: id,
          name: rec?.name ?? names[id] ?? id,
          top: unit === "kg" ? Math.round((top / 2.20462) * 10) / 10 : top,
          previous: unit === "kg" ? Math.round((prev / 2.20462) * 10) / 10 : prev,
          unit,
          equipment: rec?.equipment,
        });
      }
    }
  }
  return prs;
}

/** Total moved (lb·reps) in FULL sessions only: per-hand doubled, kg
 *  converted, assistance/bodyweight/band excluded. Short and home sessions are
 *  reported separately so they can't inflate training volume. */
export function sessionVolumeLb(data: SessionLogData): number {
  let vol = 0;
  for (const [id, sets] of setsByExercise(data.sets)) {
    const rec = data.exercises?.[id];
    if (rec?.loadType && rec.loadType !== "external") continue;
    const factor = rec?.loadBasis === "per_hand" ? 2 : 1;
    for (const s of sets) {
      const reps = Number(s.entry.reps);
      const lb = loadLb(s.entry);
      if (reps > 0 && lb > 0 && !s.entry.assistWeight) vol += reps * lb * factor;
    }
  }
  return Math.round(vol);
}

/** The default loading facts for an exercise, from the plan. Load basis is only
 *  recorded when the plan (or she) says so — an unstated basis stays comparable
 *  with old logs, which never recorded one. */
export function defaultRecord(ex: Exercise): Pick<ExerciseRecord, "loadType" | "loadBasis"> {
  return {
    loadType: ex.loadType ?? (ex.timed ? "timed" : ex.weighted === false ? "bodyweight" : "external"),
    ...(ex.loadBasis ? { loadBasis: ex.loadBasis } : {}),
  };
}
