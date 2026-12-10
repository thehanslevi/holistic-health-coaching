// Four full-body workouts from her own lift library, rotating, with no model
// (2026-11-23). She asked for more than two strength circuits and for the app
// to come up with something new; she left the choice of lifts to me.
//
// Since 2026-12-10 every workout leads with her PT plan's gym work, the same
// lifts in its order each time (rehab moves on repeating them): left
// single-leg knee extension, left single-leg leg press, hamstring curl, hip
// abduction, a seated row, side-lying external rotation and serratus punches.
// Those are core, what stays when she's short on time: 20 to 30 minutes, as
// her plan says. Her own full-body work follows, optional: a press, a hip
// lift and trunk work, each job filled by a different lift in A, B, C and D.
// Picks shift every two weeks of the block, and a lift that has stalled (same
// top set three sessions running) hands its place to the next in its job.
// Nothing on hold (src/lib/holds.ts) is in the pools. The two-leg leg press,
// calf raises, banded inversion and overhead pulling came out: the PT plan
// presses the left leg alone, holds calf raises and resisted inversion until
// the ankle is assessed, and keeps the shoulders below their painful overhead
// range. Pure, so it can be tested.

import type { PlannedDay, PlannedLift } from "@/lib/week-plan";

export const WORKOUT_KEYS = ["A", "B", "C", "D"] as const;

type Slot = {
  job: string;
  /** Library ids, in rotation order. */
  pool: string[];
  sets: number;
  reps: Record<string, string> | string;
  core: boolean;
  /** Where a lift she has never logged starts, when "pick after a warm-up
   *  set" says too little. */
  start?: string;
};

// The jobs and who can fill them. The PT lifts are hers (her PT plan); the
// rest, Claude's choice, left to Claude by her ("that's not something I feel
// qualified to decide").
export const SLOTS: Slot[] = [
  { job: "Warm-up", pool: ["r1_warmup"], sets: 1, reps: "5 min", core: true },
  { job: "Left quad", pool: ["p1_knee_ext_l"], sets: 3, reps: "8–12", core: true },
  { job: "Left leg press", pool: ["p1_leg_press_l"], sets: 2, reps: "8–10", core: true },
  { job: "Hamstrings", pool: ["l1_leg_curl"], sets: 2, reps: "10–12", core: true },
  { job: "Hips", pool: ["c1_hip_abd"], sets: 2, reps: "12–15", core: true },
  { job: "Row", pool: ["u1_row", "u2_row"], sets: 2, reps: "12", core: true },
  { job: "Shoulder", pool: ["p1_side_er"], sets: 2, reps: "12 per side", core: true },
  { job: "Shoulder blades", pool: ["p1_serratus"], sets: 2, reps: "12", core: true, start: "No weight" },
  {
    job: "Push",
    pool: ["r1_db_bench", "u1_bench", "u2_chest"],
    sets: 2,
    reps: { u1_bench: "6–8", default: "8–12" },
    core: false,
  },
  {
    job: "Hip lift",
    pool: ["l2_hip_thrust", "l2_rdl", "l2_glute_brdg"],
    sets: 2,
    reps: { l2_rdl: "8", default: "8–12" },
    core: false,
  },
  {
    job: "Trunk",
    pool: [
      "l2_dead_bug",
      "l1_pallof",
      "c1_bird_dog",
      "c1_rev_crunch",
      "u1_llr",
      "c1_side_plank",
    ],
    sets: 1,
    reps: {
      l2_dead_bug: "6–8 per side",
      l1_pallof: "10 per side",
      c1_side_plank: "30 sec per side",
      c1_bird_dog: "8 per side",
      u1_llr: "10–15",
      c1_rev_crunch: "10–15",
      default: "10",
    },
    core: false,
  },
];

/** Planned length of a workout: the PT block (about 30 minutes with the
 *  warm-up) and the optional lifts after it. */
export const WORKOUT_MINUTES = 45;

/** What the generator needs to know about a lift. */
export type LiftInfo = {
  id: string;
  name: string;
  loadType?: string;
  loadBasis?: string;
  increment?: number;
  lastWeightLb: number | null;
  lastAssistLb: number | null;
  lastDate: string | null;
  /** The current plan's or block's target for it this week, when it has one. */
  target?: string | null;
};

const repsFor = (slot: Slot, id: string) =>
  typeof slot.reps === "string"
    ? slot.reps
    : (slot.reps[id] ?? slot.reps.default);

/** How heavy, from her own record: the plan's target when it has one; after
 *  six weeks away, a step lighter (or more assistance); never logged: light. */
export function targetFor(l: LiftInfo, today: string): string {
  if (l.target) return l.target;
  const gapDays = l.lastDate
    ? Math.round(
        (Date.parse(`${today}T00:00:00Z`) -
          Date.parse(`${l.lastDate}T00:00:00Z`)) /
          86_400_000,
      )
    : 0;
  if (/warm-?up/i.test(l.name)) return "Easy";
  if (l.loadType === "timed" || /plank|hold/i.test(l.name)) return "Bodyweight";
  if (l.lastWeightLb == null && /face pull|pallof|cable/i.test(l.name)) return "Light cable";
  if (l.loadType === "band" || (l.lastWeightLb == null && /\bband(ed)?\b/i.test(l.name))) return "Light band";
  if (l.loadType === "bodyweight") return "Bodyweight";
  if (l.loadType === "assistance") {
    if (l.lastAssistLb == null) return "Pick the help after a warm-up set";
    return `${gapDays >= 42 ? l.lastAssistLb + 11 : l.lastAssistLb} lb assist`;
  }
  if (l.lastWeightLb == null) return "Light; pick after a warm-up set";
  const step = l.increment ?? 5;
  const lb =
    gapDays >= 42
      ? Math.max(step, Math.floor((l.lastWeightLb * 0.9) / step) * step)
      : l.lastWeightLb;
  return `${lb} lb${l.loadBasis === "per_hand" ? " per hand" : ""}`;
}

/**
 * Workout `key` (A–D) for block week `week` (0-based): one lift per job.
 * Workout i takes pick (i + shift) in each job's pool; shift moves every two
 * weeks; a stalled lift passes its place to the next in its job.
 */
export function buildWorkout(
  key: string,
  week: number,
  lifts: Record<string, LiftInfo>,
  stalled: Set<string>,
  today: string,
  /** Patterns on hold in her sheet: a lift matching one never goes in. */
  holds: RegExp[] = [],
): { title: string; lifts: PlannedLift[] } {
  const i = Math.max(
    0,
    WORKOUT_KEYS.indexOf(key as (typeof WORKOUT_KEYS)[number]),
  );
  const shift = Math.floor(Math.max(0, week) / 2);
  const out: PlannedLift[] = [];
  for (const slot of SLOTS) {
    const pool = slot.pool.filter(
      (id) => lifts[id] && !holds.some((h) => h.test(lifts[id].name)),
    );
    if (!pool.length) continue;
    let pick = (i + shift) % pool.length;
    if (pool.length > 1 && stalled.has(pool[pick]))
      pick = (pick + 1) % pool.length;
    const id = pool[pick];
    const info = lifts[id];
    const alt =
      pool.length > 1 ? lifts[pool[(pick + 1) % pool.length]] : undefined;
    const isNew = !info.lastDate;
    out.push({
      exerciseId: id,
      name: info.name,
      sets: slot.sets,
      reps: repsFor(slot, id),
      target: !info.lastDate && !info.target && slot.start ? slot.start : targetFor(info, today),
      core: slot.core,
      ...(pool.length > 1 && (isNew || pick !== (i + shift) % pool.length)
        ? {
            why: isNew
              ? "New to you: start easy."
              : `In for ${lifts[pool[(i + shift) % pool.length]].name}, which stalled.`,
          }
        : {}),
      ...(alt && slot.core && alt.id !== id
        ? { standIn: { exerciseId: alt.id, name: alt.name } }
        : {}),
    });
  }
  return { title: `Full Body ${key}`, lifts: out };
}

/** A strength workout as a plan day, for the rotation and the Sunday copy. */
export function workoutDay(
  key: string,
  date: string,
  week: number,
  lifts: Record<string, LiftInfo>,
  stalled: Set<string>,
  today: string,
  holds: RegExp[] = [],
): Omit<PlannedDay, "date" | "key" | "purpose"> & { date: string } {
  const w = buildWorkout(key, week, lifts, stalled, today, holds);
  return {
    date,
    discipline: "strength",
    title: w.title,
    minutes: WORKOUT_MINUTES,
    lifts: w.lifts,
  };
}

/** The workout after `key` in A → B → C → D → A. */
export const nextWorkout = (key: string) =>
  WORKOUT_KEYS[
    (Math.max(-1, WORKOUT_KEYS.indexOf(key as (typeof WORKOUT_KEYS)[number])) +
      1) %
      WORKOUT_KEYS.length
  ];

type TopSet = { date: string; weight: number | null; reps: number | null };

/** Her top working set per session for each lift, oldest first: the heaviest
 *  load (less assistance counts as heavier), with its reps. */
export function topSets(
  logs: { logged_at: string; sets: Record<string, { reps?: string; weight?: string; assistWeight?: string }> | undefined }[],
): Record<string, TopSet[]> {
  const out: Record<string, TopSet[]> = {};
  const sorted = [...logs].sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  for (const log of sorted) {
    const best = new Map<string, { weight: number; reps: number | null }>();
    for (const [key, e] of Object.entries(log.sets ?? {})) {
      if (/_w\d+$/.test(key)) continue;
      const id = key.replace(/_s\d+$/, "");
      const w = e.weight ? Number(e.weight) : e.assistWeight ? -Number(e.assistWeight) : NaN;
      if (!Number.isFinite(w) || !e.reps) continue;
      const reps = Number.parseInt(e.reps, 10);
      const cur = best.get(id);
      if (!cur || w > cur.weight || (w === cur.weight && (reps || 0) > (cur.reps ?? 0))) best.set(id, { weight: w, reps: Number.isFinite(reps) ? reps : null });
    }
    for (const [id, b] of best) (out[id] ??= []).push({ date: log.logged_at.slice(0, 10), ...b });
  }
  return out;
}

/** Stalled: the same top set (load and reps) three sessions running, the last
 *  of them in the past six weeks. Two the same is normal while a load settles;
 *  an old stall says nothing about now. */
export function stalledLifts(history: Record<string, TopSet[]>, today: string): Set<string> {
  const out = new Set<string>();
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 42 * 86_400_000).toISOString().slice(0, 10);
  for (const [id, sessions] of Object.entries(history)) {
    const last3 = sessions.slice(-3);
    if (last3.length < 3 || last3[2].date < since || last3[0].weight == null) continue;
    if (last3.every((t) => t.weight === last3[0].weight && t.reps === last3[0].reps)) out.add(id);
  }
  return out;
}
