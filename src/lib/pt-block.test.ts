import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES, HER_ACTIVITIES, careNames } from "@/lib/activities";
import { SHEET_HOLDS } from "@/lib/holds";
import { ptBlock, ptWeek, type MakeWorkout } from "@/lib/pt-block";
import { checkBlock, checkWeek, daysBetween, type CheckContext, type LiftFacts } from "@/lib/week-plan";
import { workoutDay, type LiftInfo } from "@/lib/workouts";

// Her record as of Dec 10, 2026 (read from the database): the leg curl last at
// 60 lb on Nov 20, the seated row at 85 lb on Sep 7, the PT lifts not yet done.
const L = (name: string, more: Partial<LiftFacts> = {}): LiftFacts => ({ name, region: "upper", loadType: "external", increment: 5, ...more });
const library: Record<string, LiftFacts> = {
  r1_warmup: L("Warm-Up — Easy Bike or Flat Treadmill Walk", { loadType: "timed", region: "core" }),
  p1_knee_ext_l: L("Left Single-Leg Knee Extension", { region: "lower" }),
  p1_leg_press_l: L("Left Single-Leg Leg Press", { region: "lower" }),
  l1_leg_curl: L("Leg Curl", { region: "lower", planTarget: "55–60 lb", planSets: 2, planReps: "10–12 reps", lastWeightLb: 60, lastDate: "2026-11-20", lastReps: 12 }),
  c1_hip_abd: L("Hip Abduction (machine)", { region: "lower", planTarget: "Moderate load" }),
  u1_row: L("Seated Machine Row", { planTarget: "75–85 lb", planSets: 2, lastWeightLb: 85, lastDate: "2026-09-07", lastReps: 12 }),
  u2_row: L("Machine / Cable Row", { planTarget: "Lighter than U1" }),
  p1_side_er: L("Side-Lying Shoulder External Rotation", { increment: 1 }),
  p1_serratus: L("Supine Serratus Punches", { loadType: "bodyweight" }),
  r1_db_bench: L("Dumbbell Bench Press", { lastWeightLb: 25, lastDate: "2026-11-20" }),
  u1_bench: L("Bench Press", { lastWeightLb: 65, lastDate: "2026-11-16" }),
  u2_chest: L("Chest Press (machine)"),
  l2_hip_thrust: L("Hip Thrust", { region: "lower" }),
  l2_rdl: L("Romanian Deadlift", { region: "lower" }),
  l2_glute_brdg: L("Glute Bridge", { region: "lower", loadType: "bodyweight" }),
  l2_dead_bug: L("Dead Bug", { region: "core", loadType: "bodyweight" }),
  l1_pallof: L("Pallof Press", { region: "core" }),
  c1_bird_dog: L("Bird Dog", { region: "core", loadType: "bodyweight" }),
  c1_rev_crunch: L("Reverse Crunch", { region: "core", loadType: "bodyweight" }),
  u1_llr: L("Lying Leg Raise", { region: "core", loadType: "bodyweight" }),
  c1_side_plank: L("Side Plank", { region: "core", loadType: "timed" }),
};

const today = "2026-12-11";
const ctx = (): CheckContext => ({
  from: "2026-12-14",
  to: "2026-12-20",
  blockStart: "2026-12-14",
  holds: SHEET_HOLDS,
  minDaysBetweenStrength: 2,
  lastStrengthDate: "2026-11-20",
  stairsOk: false,
  library,
  activities: ACTIVITIES.map((a) => a.name),
  care: careNames(),
  maxNewLifts: 2,
  block: null,
  strengthPerWeek: 3,
  loggedStrengthDates: ["2026-11-16", "2026-11-20"],
  exposures: 2,
  aerobicActivities: ACTIVITIES.filter((a) => a.group === "aerobic").map((a) => a.name),
  careRoutines: {},
  herActivities: HER_ACTIVITIES,
  maxSets: 3,
  today,
  // Her week once scripts/apply-pt-plan.ts is written; her countsAs as it stands.
  week: { runs: 0, bike: 1, longBikeMin: 0, swim: [2, 3], restDays: 1, hours: [4, 7], countsAs: { strength: ["Climbing", "CrossFit"], rideOrSwim: ["Dance"], onTop: ["Tabata"] } },
});

const block = ptBlock({ startsOn: "2026-12-14", library, stairsOk: false, today });
// What workoutMaker does, without the database: the block's target for the week, else her record.
const make: MakeWorkout = (key, date) => {
  const week = Math.floor(daysBetween(block.startsOn, date) / 7);
  const lifts: Record<string, LiftInfo> = {};
  for (const [id, f] of Object.entries(library)) {
    lifts[id] = { id, name: f.name, loadType: f.loadType, increment: f.increment, lastWeightLb: f.lastWeightLb ?? null, lastAssistLb: null, lastDate: f.lastDate ?? null, target: block.lifts.find((b) => b.exerciseId === id)?.byWeek[week] ?? null };
  }
  return workoutDay(key, date, week, lifts, new Set(), today, SHEET_HOLDS.map((h) => new RegExp(h.pattern, "i")));
};

test("the hand-drafted block passes the plan check", () => {
  assert.deepEqual(checkBlock(block, ctx()), []);
  assert.deepEqual(
    block.lifts.map((l) => `${l.exerciseId}: ${l.byWeek[0]}`),
    ["p1_knee_ext_l: Light; pick after a warm-up set", "p1_leg_press_l: Light; pick after a warm-up set", "l1_leg_curl: 60 lb", "u1_row: 75 lb"],
  );
  assert.ok(block.running.every((r) => /^None/.test(r)));
});

test("Dec 14–20 passes the week check: her PT plan's week with the dance night", () => {
  const week = ptWeek({ from: "2026-12-14", firstWorkout: "C", make });
  const c = ctx();
  c.block = block;
  assert.deepEqual(checkWeek(week, c), []);
  const strength = week.days.filter((d) => d.discipline === "strength");
  assert.deepEqual(strength.map((d) => `${d.date} ${d.title}`), ["2026-12-14 Full Body C", "2026-12-16 Full Body D", "2026-12-18 Full Body A"]);
  // The left-leg work leads every workout, after the warm-up.
  for (const d of strength) assert.deepEqual(d.lifts!.slice(1, 3).map((l) => l.exerciseId), ["p1_knee_ext_l", "p1_leg_press_l"]);
  assert.equal(week.days.find((d) => d.date === "2026-12-19")?.activity, "Dance");
  assert.equal(week.days.find((d) => d.date === "2026-12-20")?.discipline, "rest");
});
