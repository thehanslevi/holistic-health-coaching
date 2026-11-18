// Run: npm test
//
// The checks between the coach's plan and her screen. Each test is one way a
// block or its days can be wrong, and the sentence the coach gets back.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkBlock,
  checkWeek,
  loadCeiling,
  mondayOfISO,
  targetHighLb,
  type BlockDraft,
  type CheckContext,
  type PlannedDay,
  type PlannedLift,
  type WeekDraft,
} from "./week-plan.ts";

const ctx: CheckContext = {
  from: "2026-11-18",
  to: "2026-11-22",
  blockStart: "2026-11-16",
  holds: [
    { label: "The stair stepper", pattern: "stair.?(stepper|master)", reason: "out while stair descent feels shaky" },
    { label: "Overhead pressing", pattern: "overhead press|\\bohp\\b|shoulder press", reason: "the shoulder is a question" },
  ],
  minDaysBetweenStrength: 2,
  lastStrengthDate: "2026-11-16",
  stairsOk: false,
  library: {
    l1_leg_press: { name: "Bilateral Leg Press", region: "lower", increment: 10, planTarget: "155–175 lb", lastWeightLb: 210 },
    r1_db_bench: { name: "Neutral-Grip Dumbbell Bench Press", region: "upper", increment: 5, planTarget: "25 lb per hand", lastWeightLb: null },
    u1_row: { name: "Seated Machine Row", region: "upper", increment: 5, planTarget: "75–85 lb", lastWeightLb: 85 },
    u1_pullup: { name: "Assisted Pull-Up", region: "upper", loadType: "assistance", lastWeightLb: null },
    l1_leg_ext: { name: "Leg Extension (top 30° only)", region: "lower", lastWeightLb: 85 },
    u1_ohp: { name: "Barbell Overhead Press", region: "upper", lastWeightLb: 45 },
  },
  activities: ["Yoga", "Dance", "Zone 2 bike", "Stair stepper", "Other"],
  care: ["Run warm-up", "Ankle CARs", "Resisted TKE"],
  maxNewLifts: 2,
  block: null,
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
const draft = (days: PlannedDay[], over: Partial<WeekDraft> = {}): WeekDraft => ({ days, changes: [], ...over });
const good = () => [strength("2026-11-18"), rest("2026-11-19"), rest("2026-11-20"), strength("2026-11-21", [lift({ why: undefined })]), rest("2026-11-22")];
const first = (lifts: PlannedLift[]) => [strength("2026-11-18", lifts), ...good().slice(1)];
const rules = (d: WeekDraft, c: CheckContext = ctx) => checkWeek(d, c).map((p) => p.rule);

const block = (over: Partial<BlockDraft> = {}): BlockDraft => ({
  name: "Working weights",
  aim: "A working weight on record for every main lift, and the row at 95.",
  startsOn: "2026-11-16",
  weeks: 4,
  lifts: [
    { exerciseId: "l1_leg_press", name: "Bilateral Leg Press", workout: "A and B", role: "The left quad's main loader.", byWeek: ["155–175 lb", "155–175 lb", "165–185 lb", "175–195 lb"], gate: "Stairs same or steadier the morning after a loaded day." },
    { exerciseId: "u1_row", name: "Seated Machine Row", workout: "A", role: "Pulling strength toward the pull-up.", byWeek: ["75–85 lb", "80–90 lb", "85–95 lb", "85–95 lb"] },
    { exerciseId: "u1_pullup", name: "Assisted Pull-Up", workout: "B", role: "The pull-up itself.", byWeek: ["44 lb assist", "44 lb assist", "40 lb assist", "40 lb assist"] },
  ],
  running: ["One easy run, 15 min.", "Two easy runs, 15 min.", "Two easy runs, 20 min.", "Two easy runs, 20 min."],
  changes: [],
  ...over,
});
const blockRules = (b: BlockDraft, c: CheckContext = ctx) => checkBlock(b, c).map((p) => p.rule);

// ─── The days ─────────────────────────────────────────────────────────────────

test("days that keep to the sheet pass", () => {
  assert.deepEqual(checkWeek(draft(good()), ctx), []);
});

test("every date must be there, once, in order", () => {
  assert.deepEqual(rules(draft(good().slice(0, 4))), ["dates"]);
  const swapped = good();
  [swapped[1], swapped[2]] = [swapped[2], swapped[1]];
  assert.deepEqual(rules(draft(swapped)), ["dates"]);
});

test("a run day passes now that running is off the hold list", () => {
  const days = good();
  days[1] = { date: "2026-11-19", discipline: "run", title: "Easy run", key: false, minutes: 20, purpose: "First run back.", detail: "20 min easy, flat.", care: [{ name: "Run warm-up", when: "before" }] };
  assert.deepEqual(rules(draft(days)), []);
});

test("an activity that is on hold comes back, with the sheet's reason", () => {
  const days = good();
  days[1] = { date: "2026-11-19", discipline: "activity", activity: "Stair stepper", title: "Stair stepper", key: false, minutes: 20, purpose: "Aerobic work.", detail: "20 min steady." };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["hold"]);
  assert.match(problems[0].message, /The stair stepper is on hold in her sheet \(out while stair descent feels shaky\)/);
});

test("an activity day names one of her activities and says what to do", () => {
  const day = (over: Partial<PlannedDay>): PlannedDay => ({ date: "2026-11-19", discipline: "activity", title: "Class", key: false, minutes: 45, purpose: "Easy day.", ...over });
  const days = (d: PlannedDay) => [good()[0], d, ...good().slice(2)];
  assert.deepEqual(rules(draft(days(day({ activity: "Dance", detail: "Your usual class." })))), []);
  assert.deepEqual(rules(draft(days(day({ detail: "Something." })))), ["activity"]);
  assert.deepEqual(rules(draft(days(day({ activity: "Underwater hockey", detail: "One hour." })))), ["activity"]);
  assert.deepEqual(rules(draft(days(day({ activity: "Yoga" })))), ["detail"]);
});

test("care has to come from her care shelf", () => {
  const days = good();
  days[1] = { ...days[1], care: [{ name: "Ankle CARs", when: "any time" }, { name: "Ice bath", when: "after" }] };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["care"]);
  assert.match(problems[0].message, /"Ice bath" isn't on her care shelf/);
});

test("a held lift is caught as a lift and as a stand-in", () => {
  const ohp = lift({ exerciseId: "u1_ohp", name: "Barbell Overhead Press", target: "45 lb", why: "Shoulder strength." });
  assert.deepEqual(rules(draft(first([lift(), ohp]))), ["hold"]);
  assert.deepEqual(rules(draft(first([lift({ standIn: { name: "DB shoulder press" } })]))), ["hold"]);
});

test("strength sessions need two days between them, counting her last one", () => {
  const days = [strength("2026-11-18"), strength("2026-11-19", [lift({ why: undefined })]), rest("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
  assert.deepEqual(rules(draft(days)), ["spacing"]);
  const one = [strength("2026-11-18"), rest("2026-11-19"), rest("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
  assert.deepEqual(rules(draft(one), { ...ctx, lastStrengthDate: "2026-11-17" }), ["spacing"]);
});

test("a leg lift does not go up without the stairs answer", () => {
  const up = [strength("2026-11-18", [lift({ target: "185 lb" })]), ...good().slice(1, 3), strength("2026-11-21", [lift({ target: "185 lb", why: undefined })]), rest("2026-11-22")];
  const problems = checkWeek(draft(up), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["load", "load"]);
  assert.match(problems[0].message, /185 lb is above 175 lb/);
  // With the answer in, one step is allowed and two are not.
  assert.deepEqual(rules(draft(up), { ...ctx, stairsOk: true }), []);
  assert.deepEqual(rules(draft(first([lift({ target: "195 lb" })])), { ...ctx, stairsOk: true }), ["load", "why"]);
});

test("an upper lift may take one step; a lift coming back may not exceed its last load", () => {
  const bench = (target: string) => lift({ exerciseId: "r1_db_bench", name: "DB Bench", target, why: "Pressing, neutral grip." });
  assert.deepEqual(rules(draft(first([lift(), bench("30 lb per hand")]))), []);
  assert.deepEqual(rules(draft(first([lift(), bench("35 lb per hand")]))), ["load"]);
  const ext = (target: string) => lift({ exerciseId: "l1_leg_ext", name: "Leg Extension", target, why: "Quad work in the top range." });
  assert.deepEqual(rules(draft(first([lift(), ext("85 lb")]))), []);
  assert.deepEqual(rules(draft(first([lift(), ext("90 lb")]))), ["load"]);
});

test("assistance is never read as load", () => {
  const pullup = lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target: "44 lb assist", why: "Direct work toward the strict pull-up." });
  assert.deepEqual(rules(draft(first([lift(), pullup]))), []);
  assert.equal(targetHighLb("44 lb assist"), null);
  assert.equal(loadCeiling(ctx.library.u1_pullup, true), null);
});

test("an id that isn't in her library is sent back", () => {
  assert.deepEqual(rules(draft(first([lift(), lift({ exerciseId: "x_goblet", name: "Goblet Squat", why: "Squat pattern." })]))), ["library"]);
});

test("at most two lifts she's never logged", () => {
  const fresh = (name: string) => lift({ exerciseId: undefined, name, target: "Bodyweight", why: `${name} for trunk control.` });
  assert.deepEqual(rules(draft(first([lift(), fresh("Bird Dog"), fresh("Side Plank")]))), []);
  assert.deepEqual(rules(draft(first([lift(), fresh("Bird Dog"), fresh("Side Plank"), fresh("Copenhagen Plank")]))), ["new"]);
});

test("a reason is owed the first time a lift appears and when its dose changes, not otherwise", () => {
  // good() already repeats the leg press on the 21st with no reason: allowed.
  assert.deepEqual(rules(draft(first([lift({ why: " " })]))), ["why"]);
  const changed = [...good().slice(0, 3), strength("2026-11-21", [lift({ sets: 3, why: undefined })]), rest("2026-11-22")];
  const problems = checkWeek(draft(changed), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["why"]);
  assert.match(problems[0].message, /the dose changed/);
  const same = "Builds strength.";
  assert.deepEqual(rules(draft(first([lift({ why: same }), lift({ exerciseId: "r1_db_bench", name: "DB Bench", target: "25 lb per hand", why: same })]))), ["why"]);
});

test("a strength day needs lifts and a core", () => {
  assert.deepEqual(rules(draft([{ ...strength("2026-11-18"), lifts: [] }, ...good().slice(1)])), ["lifts", "core", "why"]);
  assert.deepEqual(rules(draft(first([lift({ core: false })]))), ["core"]);
});

test("nothing about food", () => {
  const days = good();
  days[4] = { ...days[4], purpose: "Rest, and set up protein for the week." };
  assert.deepEqual(rules(draft(days)), ["nutrition"]);
  assert.deepEqual(rules(draft(first([lift({ why: "Fuel well before this one." })]))), ["nutrition"]);
});

test("the days are held to the block: no load above the week's target, no main lift left out", () => {
  const withBlock: CheckContext = { ...ctx, from: "2026-11-23", to: "2026-11-29", lastStrengthDate: "2026-11-21", stairsOk: true, block: block() };
  const row = (target: string) => lift({ exerciseId: "u1_row", name: "Seated Machine Row", reps: "10–12", target, why: "Row moves this week." });
  const pull = lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target: "44 lb assist", why: "The pull-up itself." });
  const week = (lifts: PlannedLift[]) => [
    rest("2026-11-23"), rest("2026-11-24"), strength("2026-11-25", lifts), rest("2026-11-26"), rest("2026-11-27"), rest("2026-11-28"), rest("2026-11-29"),
  ];
  assert.deepEqual(rules(draft(week([lift(), row("80–90 lb"), pull])), withBlock), []);
  const over = checkWeek(draft(week([lift(), row("85–95 lb"), pull])), withBlock);
  // Above the block's target for the week, and above one step from today's plan.
  assert.deepEqual(over.map((p) => p.rule), ["block", "load"]);
  assert.match(over[0].message, /95 lb is above the block's week 2 target \(80–90 lb\)/);
  const missing = checkWeek(draft(week([lift(), row("80–90 lb")])), withBlock);
  assert.deepEqual(missing.map((p) => p.rule), ["block"]);
  assert.match(missing[0].message, /Week 2 of the block leaves out its main lift: Assisted Pull-Up/);
});

// ─── The block ────────────────────────────────────────────────────────────────

test("a block that keeps to the sheet passes", () => {
  assert.deepEqual(checkBlock(block(), ctx), []);
  assert.equal(mondayOfISO("2026-11-18"), "2026-11-16");
  assert.equal(mondayOfISO("2026-11-22"), "2026-11-16");
  assert.equal(mondayOfISO("2026-11-23"), "2026-11-23");
});

test("a block starts on this week's Monday and runs three to five weeks", () => {
  assert.deepEqual(blockRules(block({ startsOn: "2026-11-23" })), ["block"]);
  assert.deepEqual(blockRules(block({ weeks: 8 })), ["block"]);
});

test("every main lift has a target for every week", () => {
  const b = block();
  b.lifts[1] = { ...b.lifts[1], byWeek: ["75–85 lb", "80–90 lb"] };
  assert.deepEqual(blockRules(b), ["weeks"]);
});

test("a block's targets rise one step a week at most, from no higher than today's ceiling", () => {
  const b = block();
  b.lifts[1] = { ...b.lifts[1], byWeek: ["75–85 lb", "85–100 lb", "85–100 lb", "85–100 lb"] };
  const problems = checkBlock(b, ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["load"]);
  assert.match(problems[0].message, /week 2: 100 lb is more than one 5 lb step above week 1's 85 lb/);
  const high = block();
  high.lifts[0] = { ...high.lifts[0], byWeek: ["185 lb", "185 lb", "185 lb", "195 lb"] };
  assert.match(checkBlock(high, ctx)[0].message, /week 1: 185 lb is above 175 lb/);
});

test("a leg lift that rises needs its gate; a held lift can't be a main lift", () => {
  const b = block();
  b.lifts[0] = { ...b.lifts[0], gate: undefined };
  assert.deepEqual(blockRules(b), ["gate"]);
  const held = block();
  held.lifts.push({ exerciseId: "u1_ohp", name: "Barbell Overhead Press", workout: "A", role: "Shoulders.", byWeek: ["45 lb", "45 lb", "45 lb", "45 lb"] });
  assert.deepEqual(blockRules(held), ["hold"]);
});

test("a block where nothing moves is sent back; so is one with no running line per week", () => {
  const b = block();
  b.lifts = b.lifts.map((l) => ({ ...l, byWeek: Array(4).fill(l.byWeek[0]) }));
  assert.deepEqual(blockRules(b), ["static"]);
  assert.deepEqual(blockRules(block({ running: ["Two easy runs."] })), ["running"]);
});
