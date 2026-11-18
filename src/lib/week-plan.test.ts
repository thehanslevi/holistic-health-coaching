// Run: npm test
//
// The check between the coach's week and her screen. Each test is one way a
// draft can be wrong, and the sentence the coach gets back.

import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWeek, loadCeiling, targetHighLb, type CheckContext, type PlannedDay, type PlannedLift, type WeekDraft } from "./week-plan.ts";

const ctx: CheckContext = {
  from: "2026-11-18",
  to: "2026-11-22",
  holds: [
    { label: "Running", pattern: "\\brun(ning|s)?\\b|\\bjog", reason: "out while stair descent feels shaky" },
    { label: "Overhead pressing", pattern: "overhead press|\\bohp\\b|shoulder press", reason: "the shoulder is a question" },
  ],
  minDaysBetweenStrength: 2,
  lastStrengthDate: "2026-11-16",
  stairsOk: false,
  library: {
    l1_leg_press: { name: "Bilateral Leg Press", region: "lower", increment: 10, planTarget: "155–175 lb", lastWeightLb: 210 },
    r1_db_bench: { name: "Neutral-Grip Dumbbell Bench Press", region: "upper", increment: 5, planTarget: "25 lb per hand", lastWeightLb: null },
    u1_pullup: { name: "Assisted Pull-Up", region: "upper", loadType: "assistance", lastWeightLb: null },
    l1_leg_ext: { name: "Leg Extension (top 30° only)", region: "lower", lastWeightLb: 85 },
    u1_ohp: { name: "Barbell Overhead Press", region: "upper", lastWeightLb: 45 },
  },
  maxNewLifts: 2,
};

const lift = (over: Partial<PlannedLift> = {}): PlannedLift => ({
  exerciseId: "l1_leg_press",
  name: "Bilateral Leg Press",
  sets: 2,
  reps: "8–10",
  target: "155–175 lb",
  why: "First, while her legs are fresh; no working weight in this plan yet.",
  core: true,
  ...over,
});
const rest = (date: string): PlannedDay => ({ date, discipline: "rest", title: "Rest", key: false, minutes: null, purpose: "Day after a full session." });
const strength = (date: string, lifts: PlannedLift[] = [lift()]): PlannedDay => ({
  date,
  discipline: "strength",
  title: "Full Body B",
  key: true,
  minutes: 50,
  purpose: "Two days after A.",
  lifts,
});
const draft = (days: PlannedDay[], over: Partial<WeekDraft> = {}): WeekDraft => ({
  block: { name: "Working weights", aim: "A working weight on record for every main lift.", week: 2, of: 4 },
  days,
  changes: [],
  ...over,
});
const good = () => [strength("2026-11-18"), rest("2026-11-19"), rest("2026-11-20"), strength("2026-11-21"), rest("2026-11-22")];
const rules = (d: WeekDraft, c: CheckContext = ctx) => checkWeek(d, c).map((p) => p.rule);

test("a plan that keeps to the sheet passes", () => {
  assert.deepEqual(checkWeek(draft(good()), ctx), []);
});

test("every date must be there, once, in order", () => {
  assert.deepEqual(rules(draft(good().slice(0, 4))), ["dates"]);
  const swapped = good();
  [swapped[1], swapped[2]] = [swapped[2], swapped[1]];
  assert.deepEqual(rules(draft(swapped)), ["dates"]);
});

test("a day that is on hold comes back, with the sheet's reason", () => {
  const days = good();
  days[1] = { date: "2026-11-19", discipline: "run", title: "Easy run", key: false, minutes: 20, purpose: "Aerobic work.", detail: "20 min easy." };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["hold"]);
  assert.match(problems[0].message, /Running is on hold in her sheet \(out while stair descent feels shaky\)/);
});

test("a held lift is caught as a lift and as a stand-in", () => {
  const ohp = lift({ exerciseId: "u1_ohp", name: "Barbell Overhead Press", target: "45 lb", why: "Shoulder strength." });
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), ohp]), ...good().slice(1)])), ["hold"]);
  const viaStandIn = lift({ standIn: { name: "DB shoulder press" } });
  assert.deepEqual(rules(draft([strength("2026-11-18", [viaStandIn]), ...good().slice(1)])), ["hold"]);
});

test("strength sessions need two days between them, counting her last one", () => {
  const days = [strength("2026-11-18"), strength("2026-11-19"), rest("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
  assert.deepEqual(rules(draft(days)), ["spacing"]);
  const tooSoon = [rest("2026-11-18"), rest("2026-11-19"), rest("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
  tooSoon[0] = strength("2026-11-18");
  assert.deepEqual(rules(draft(tooSoon), { ...ctx, lastStrengthDate: "2026-11-17" }), ["spacing"]);
});

test("a leg lift does not go up without the stairs answer", () => {
  const up = [strength("2026-11-18", [lift({ target: "185 lb" })]), ...good().slice(1)];
  const problems = checkWeek(draft(up), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["load"]);
  assert.match(problems[0].message, /185 lb is above 175 lb/);
  // With the answer in, one step is allowed and two are not.
  assert.deepEqual(rules(draft(up), { ...ctx, stairsOk: true }), []);
  const two = [strength("2026-11-18", [lift({ target: "195 lb" })]), ...good().slice(1)];
  assert.deepEqual(rules(draft(two), { ...ctx, stairsOk: true }), ["load"]);
});

test("an upper lift may take one step; a lift coming back may not exceed its last load", () => {
  const bench = (target: string) => lift({ exerciseId: "r1_db_bench", name: "DB Bench", target, why: "Pressing, neutral grip." });
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), bench("30 lb per hand")]), ...good().slice(1)])), []);
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), bench("35 lb per hand")]), ...good().slice(1)])), ["load"]);
  const ext = (target: string) => lift({ exerciseId: "l1_leg_ext", name: "Leg Extension", target, why: "Quad work in the top range." });
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), ext("85 lb")]), ...good().slice(1)])), []);
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), ext("90 lb")]), ...good().slice(1)])), ["load"]);
});

test("assistance is never read as load", () => {
  const pullup = lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target: "44 lb assist", why: "Direct work toward the strict pull-up." });
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), pullup]), ...good().slice(1)])), []);
  assert.equal(targetHighLb("44 lb assist"), null);
  assert.equal(loadCeiling(ctx.library.u1_pullup, true), null);
});

test("an id that isn't in her library is sent back", () => {
  const ghost = lift({ exerciseId: "x_goblet", name: "Goblet Squat", why: "Squat pattern." });
  assert.deepEqual(rules(draft([strength("2026-11-18", [lift(), ghost]), ...good().slice(1)])), ["library"]);
});

test("at most two lifts she's never logged", () => {
  const fresh = (name: string) => lift({ exerciseId: undefined, name, target: "Bodyweight", why: `${name} for trunk control.` });
  const two = [strength("2026-11-18", [lift(), fresh("Bird Dog"), fresh("Side Plank")]), ...good().slice(1)];
  assert.deepEqual(rules(draft(two)), []);
  const three = [strength("2026-11-18", [lift(), fresh("Bird Dog"), fresh("Side Plank"), fresh("Copenhagen Plank")]), ...good().slice(1)];
  assert.deepEqual(rules(draft(three)), ["new"]);
});

test("every lift carries its own reason", () => {
  const blank = [strength("2026-11-18", [lift({ why: " " })]), ...good().slice(1)];
  assert.deepEqual(rules(draft(blank)), ["why"]);
  const same = "Builds strength.";
  const copied = [
    strength("2026-11-18", [lift({ why: same }), lift({ exerciseId: "r1_db_bench", name: "DB Bench", target: "25 lb per hand", why: same })]),
    ...good().slice(1),
  ];
  assert.deepEqual(rules(draft(copied)), ["why"]);
});

test("a strength day needs lifts and a core; other days need something to do", () => {
  const empty = [{ ...strength("2026-11-18"), lifts: [] }, ...good().slice(1)];
  assert.deepEqual(rules(draft(empty)), ["lifts", "core"]);
  const noCore = [strength("2026-11-18", [lift({ core: false })]), ...good().slice(1)];
  assert.deepEqual(rules(draft(noCore)), ["core"]);
  const days = good();
  days[1] = { date: "2026-11-19", discipline: "mobility", title: "Hips and ankles", key: false, minutes: 15, purpose: "Day after legs." };
  assert.deepEqual(rules(draft(days)), ["detail"]);
});

test("the block needs a name, an aim, and weeks that add up", () => {
  assert.deepEqual(rules(draft(good(), { block: { name: "", aim: "", week: 1, of: 4 } })), ["block"]);
  assert.deepEqual(rules(draft(good(), { block: { name: "Base", aim: "Working weights.", week: 5, of: 4 } })), ["block"]);
});
