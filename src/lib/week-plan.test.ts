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
  movementOf,
  assistFloor,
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
    u1_pullup: { name: "Assisted Pull-Up", region: "upper", loadType: "assistance", lastWeightLb: null, lastAssistLb: 44, lastDate: "2026-09-07" },
    l1_leg_ext: { name: "Leg Extension (top 30° only)", region: "lower", lastWeightLb: 85 },
    u1_ohp: { name: "Barbell Overhead Press", region: "upper", lastWeightLb: 45 },
  },
  activities: ["Yoga", "Dance", "Zone 2 bike", "Swim", "Walk", "Stair stepper", "Other"],
  care: ["Run warm-up", "Ankle CARs", "Resisted TKE", "Knee PT circuit"],
  maxNewLifts: 2,
  block: null,
  strengthPerWeek: 2,
  loggedStrengthDates: ["2026-11-10", "2026-11-12"],
  exposures: 2,
  aerobicActivities: ["Zone 2 bike", "Swim", "Walk"],
  careRoutines: { "Knee PT circuit": ["Resisted Clamshell", "Resisted TKE"], "Run warm-up": ["Brisk Walk", "Ankle CARs"] },
  herActivities: ["Yoga", "Dance", "Walk", "Swim"],
  maxSets: 2,
  today: "2026-11-18",
};

const lift = (over: Partial<PlannedLift> = {}): PlannedLift => ({
  exerciseId: "l1_leg_press",
  name: "Bilateral Leg Press",
  sets: 2,
  reps: "8–10",
  target: "155–175 lb",
  why: "First, while your legs are fresh; no working weight in this plan yet.",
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
const bike = (date: string): PlannedDay => ({ date, discipline: "activity", activity: "Walk", title: "Brisk walk", key: false, minutes: 45, purpose: "Aerobic work off the legs' hardest days.", detail: "45 min at RPE 3." });
const NOTE = "This block finds your working weights. The pull-up comes in for the pulldown. Watch the stairs the morning after each leg day.";
const draft = (days: PlannedDay[], over: Partial<WeekDraft> = {}): WeekDraft => ({ days, changes: [], note: NOTE, ...over });
const good = () => [strength("2026-11-18"), rest("2026-11-19"), bike("2026-11-20"), strength("2026-11-21", [lift({ why: undefined })]), rest("2026-11-22")];
const first = (lifts: PlannedLift[]) => [strength("2026-11-18", lifts), ...good().slice(1)];
const rules = (d: WeekDraft, c: CheckContext = ctx) => checkWeek(d, c).map((p) => p.rule);

const block = (over: Partial<BlockDraft> = {}): BlockDraft => ({
  name: "Working weights",
  aim: "A working weight for every main lift, and the row at 95.",
  startsOn: "2026-11-16",
  weeks: 4,
  lifts: [
    { exerciseId: "l1_leg_press", name: "Bilateral Leg Press", workout: "A and B", role: "The left quad's main loader.", byWeek: ["155–175 lb", "155–175 lb", "165–185 lb", "175–195 lb"], gate: "Stairs same or steadier the morning after a loaded day." },
    { exerciseId: "u1_row", name: "Seated Machine Row", workout: "A", role: "Pulling strength toward the pull-up.", byWeek: ["75–85 lb", "75–85 lb", "80–90 lb", "80–90 lb"] },
    { exerciseId: "u1_pullup", name: "Assisted Pull-Up", workout: "B", role: "The pull-up itself.", byWeek: ["50 lb assist", "50 lb assist", "44 lb assist", "44 lb assist"] },
  ],
  running: ["One run, 25 min at RPE 3.", "Two runs, 25 min each at RPE 3.", "Two runs, 25 and 30 min at RPE 3.", "Two runs, 30 min each at RPE 3."],
  aerobic: ["Zone 2 bike, 45 min, RPE 3.", "Zone 2 bike, 50 min, RPE 3.", "Zone 2 bike, 60 min, RPE 3.", "Swim, 45 min, RPE 3."],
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
  days[1] = { date: "2026-11-19", discipline: "run", title: "Easy run", key: false, minutes: 20, purpose: "First run back.", detail: "20 min at RPE 3, flat.", care: [{ name: "Run warm-up", when: "before" }] };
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
  const days = [strength("2026-11-18"), strength("2026-11-19", [lift({ why: undefined })]), bike("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
  assert.deepEqual(rules(draft(days)), ["spacing"]);
  const one = [strength("2026-11-18"), rest("2026-11-19"), bike("2026-11-20"), rest("2026-11-21"), rest("2026-11-22")];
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
  const pullup = lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target: "50 lb assist", why: "Direct work toward the strict pull-up." });
  assert.deepEqual(rules(draft(first([lift(), pullup]))), []);
  assert.equal(targetHighLb("44 lb assist"), null);
  assert.equal(loadCeiling(ctx.library.u1_pullup, true), null);
  assert.equal(assistFloor(ctx.library.u1_pullup, "2026-11-18")?.lb, 45);
  assert.equal(assistFloor(ctx.library.u1_pullup, "2026-09-20")?.lb, 44);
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
  const changed = [...good().slice(0, 3), strength("2026-11-21", [lift({ reps: "10–12", why: undefined })]), rest("2026-11-22")];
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
  const pull = lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target: "50 lb assist", why: "The pull-up itself." });
  const week = (lifts: PlannedLift[]) => [
    bike("2026-11-23"), bike("2026-11-24"), strength("2026-11-25", lifts), bike("2026-11-26"), bike("2026-11-27"), bike("2026-11-28"), rest("2026-11-29"),
  ];
  assert.deepEqual(rules(draft(week([lift(), row("75–85 lb"), pull])), withBlock), []);
  const over = checkWeek(draft(week([lift(), row("80–90 lb"), pull])), withBlock);
  assert.deepEqual(over.map((p) => p.rule), ["block"]);
  assert.match(over[0].message, /90 lb is above the block's week 2 target \(75–85 lb\)/);
  const missing = checkWeek(draft(week([lift(), row("75–85 lb")])), withBlock);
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
  b.lifts[1] = { ...b.lifts[1], byWeek: ["75–85 lb", "75–85 lb", "85–100 lb", "85–100 lb"] };
  const problems = checkBlock(b, ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["load"]);
  assert.match(problems[0].message, /week 3: 100 lb is more than one 5 lb step above week 2's 85 lb/);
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

// ─── Checks added after the Nov 18 review (33 confirmed problems) ─────────────

test("a lift done once a week holds a load two weeks before it rises; assistance too", () => {
  const b = block();
  b.lifts[1] = { ...b.lifts[1], byWeek: ["75–85 lb", "80–90 lb", "80–90 lb", "85–95 lb"] };
  const problems = checkBlock(b, ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["pace"]);
  assert.match(problems[0].message, /week 2: rises after 1 week at 85 lb. Done once a week, it holds a load 2 weeks \(2 sessions\)/);
  const pull = block();
  pull.lifts[2] = { ...pull.lifts[2], byWeek: ["50 lb assist", "44 lb assist", "44 lb assist", "44 lb assist"] };
  assert.deepEqual(blockRules(pull), ["pace"]);
  // In both workouts it is done twice a week, so a week at a load is two sessions.
  assert.deepEqual(blockRules(block()), []);
});

test("a block's running is in minutes, and it plans aerobic work besides running", () => {
  assert.deepEqual(blockRules(block({ running: ["One run, 2 mi.", "Two runs.", "Two runs.", "Two runs."] })), ["running"]);
  assert.deepEqual(blockRules(block({ aerobic: ["Bike.", "Bike.", "Bike.", "Bike."] })), ["aerobic"]);
  assert.deepEqual(blockRules(block({ aerobic: ["Bike, 40 min, RPE 3."] })), ["aerobic"]);
});

test("the days hold a load for two sessions before it rises", () => {
  const bench = (target: string, why?: string) => lift({ exerciseId: "r1_db_bench", name: "DB Bench", target, why });
  const days = [strength("2026-11-18", [lift(), bench("25 lb per hand", "Pressing, neutral grip.")]), rest("2026-11-19"), bike("2026-11-20"), strength("2026-11-21", [lift({ why: undefined }), bench("30 lb per hand", "Up a step.")]), rest("2026-11-22")];
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["pace"]);
  assert.match(problems[0].message, /goes up to 30 lb after 1 session at 25 lb/);
});

test("an effort answer under 2 reps left brings the next load down", () => {
  const withRir: CheckContext = { ...ctx, library: { ...ctx.library, l1_leg_press: { ...ctx.library.l1_leg_press, lastRir: 1, lastWeightLb: null } } };
  const problems = checkWeek(draft(good()), withRir);
  assert.deepEqual(problems.map((p) => p.rule), ["load", "load"]);
  assert.match(problems[0].message, /175 lb is above 155 lb \(her last session ended with 1 clean rep left, and her plan says to reduce/);
  const low = [strength("2026-11-18", [lift({ target: "145–155 lb" })]), rest("2026-11-19"), bike("2026-11-20"), strength("2026-11-21", [lift({ target: "145–155 lb", why: undefined })]), rest("2026-11-22")];
  assert.deepEqual(rules(draft(low), withRir), []);
  const known = { ...ctx, library: { ...ctx.library, u1_row: { ...ctx.library.u1_row, lastRir: 0 } } };
  assert.equal(loadCeiling(known.library.u1_row, true)?.lb, 80);
});

test("three strength sessions in a Monday–Sunday week are sent back, counting what's logged", () => {
  const withMonday: CheckContext = { ...ctx, loggedStrengthDates: [...ctx.loggedStrengthDates, "2026-11-16"] };
  const problems = checkWeek(draft(good()), withMonday);
  assert.deepEqual(problems.map((p) => p.rule), ["weekly"]);
  assert.match(problems[0].message, /The week of 2026-11-16 has 3 strength sessions \(2026-11-16, 2026-11-18, 2026-11-21, counting what she's logged\)/);
});

test("a stand-in has to be a different movement", () => {
  const curl = (standIn: string) => lift({ exerciseId: undefined, name: "Leg Curl", target: "55–60 lb", why: "Hamstrings.", standIn: { name: standIn } });
  assert.deepEqual(rules(draft(first([lift(), curl("Leg Curl")]))), ["standin"]);
  assert.deepEqual(rules(draft(first([lift(), curl("Lying Leg Curl (machine)")]))), ["standin"]);
  assert.deepEqual(rules(draft(first([lift(), curl("Swiss ball hamstring curl")]))), []);
  assert.equal(movementOf("Seated Machine Row"), movementOf("Machine / Cable Row"));
  assert.equal(movementOf("Barbell Romanian Deadlift"), movementOf("Romanian Deadlift (BB)"));
  assert.equal(movementOf("Left Band Terminal Knee Extension"), movementOf("Resisted TKE"));
});

test("a drill in the day's care routine isn't listed again as a lift", () => {
  const tke = lift({ exerciseId: undefined, name: "Left Band Terminal Knee Extension", target: "Light band", why: "Wakes the left quad." });
  const days = first([tke, lift()]);
  days[0] = { ...days[0], care: [{ name: "Knee PT circuit", when: "before" }] };
  assert.deepEqual(rules(draft(days)), ["duplicate"]);
});

test("runs and aerobic days say how hard; runs are given in minutes", () => {
  const run = (detail: string, minutes: number | null = 25): PlannedDay => ({ date: "2026-11-19", discipline: "run", title: "Easy run", key: true, minutes, purpose: "First run back.", detail });
  const days = (d: PlannedDay) => [good()[0], d, ...good().slice(2)];
  assert.deepEqual(rules(draft(days(run("25 min easy, conversational.")))), ["effort"]);
  assert.deepEqual(rules(draft(days(run("25 min, HR under 150.")))), ["effort", "hr"]);
  assert.deepEqual(rules(draft(days(run("25 min at RPE 3; your steady runs average HR 152.")))), []);
  assert.deepEqual(rules(draft(days(run("25 min at 3/10.")))), []);
  assert.deepEqual(rules(draft(days(run("25 min at 3/10.", null)))), ["minutes"]);
  const noCap = good();
  noCap[2] = { ...noCap[2], activity: "Swim", title: "Swim", detail: "40 min easy." };
  assert.deepEqual(rules(draft(noCap)), ["effort"]);
});

test("a full week with no aerobic work besides running is sent back", () => {
  const days = good();
  days[2] = rest("2026-11-20");
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["aerobic"]);
});

test("her copy rules: written to her, nothing she knows, no slang, a short note", () => {
  const voice = (why: string) => rules(draft(first([lift({ why })])));
  assert.deepEqual(voice("Builds her quads."), ["voice"]);
  assert.deepEqual(voice("Holds muscle on the medication."), ["voice"]);
  assert.deepEqual(voice("The actual movement."), ["voice"]);
  assert.deepEqual(voice("Start at 25 to learn the groove."), ["voice"]);
  assert.deepEqual(rules(draft(good(), { note: "" })), ["note"]);
  assert.deepEqual(rules(draft(good(), { note: "One. Two. Three. Four. Five." })), ["note"]);
});

// ─── Checks added after the third review and her Nov 18 correction ────────────

test("set counts stay as her plan writes them", () => {
  const curl = lift({ exerciseId: "r1_db_bench", name: "DB Bench", sets: 3, target: "25 lb per hand", why: "Pressing, neutral grip." });
  const problems = checkWeek(draft(first([lift(), curl])), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["sets"]);
  assert.match(problems[0].message, /3 sets is more than her plan's 2/);
});

test("an assisted lift doesn't come back harder than she left it, and gets more help after a long gap", () => {
  const pull = (target: string) => lift({ exerciseId: "u1_pullup", name: "Assisted Pull-Up", reps: "4–6", target, why: "The pull-up itself." });
  const problems = checkWeek(draft(first([lift(), pull("44 lb assist")])), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["load"]);
  assert.match(problems[0].message, /44 lb assist is less help than 45 lb \(she last used 44 lb assist 10 weeks ago/);
  const b = block();
  b.lifts[2] = { ...b.lifts[2], byWeek: ["44 lb assist", "44 lb assist", "44 lb assist", "44 lb assist"] };
  assert.deepEqual(blockRules(b), ["load"]);
});

test("a loaded core lift needs a line in the block", () => {
  const withBlock: CheckContext = { ...ctx, block: block() };
  const bench = lift({ exerciseId: "r1_db_bench", name: "DB Bench", target: "25 lb per hand", why: "Pressing, neutral grip." });
  assert.deepEqual(rules(draft(first([lift(), bench])), withBlock), ["block"]);
  assert.deepEqual(rules(draft(first([lift(), { ...bench, core: false }])), withBlock), []);
});

test("the week's aerobic session comes from what she does", () => {
  const days = good();
  days[2] = { ...days[2], activity: "Zone 2 bike", title: "Zone 2 bike" };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["aerobic"]);
  assert.match(problems[0].message, /no aerobic session from what she does \(Walk, Swim\)/);
});

test("grinding, owning it and plan jargon are sent back", () => {
  assert.deepEqual(rules(draft(first([lift({ why: "You ground 65 to 12." })]))), ["voice"]);
  assert.deepEqual(rules(draft(first([lift({ why: "Own it clean before 65." })]))), ["voice"]);
  assert.deepEqual(rules(draft(first([lift({ why: "Start the trial load light." })]))), ["voice"]);
});

// ─── After her Nov 18 notes: no made-up heart rates, athlete-sized easy days ──

test("no heart-rate ceilings: her zones aren't on record", () => {
  const days = good();
  days[2] = { ...days[2], detail: "45 min, HR 135 or under, RPE 3." };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["hr"]);
  assert.deepEqual(blockRules(block({ running: ["One run, 25 min, HR ceiling 150, RPE 3.", "Two runs, 25 min each at RPE 3.", "Two runs, 25 and 30 min at RPE 3.", "Two runs, 30 min each at RPE 3."] })), ["hr"]);
});

test("an easy aerobic day is a real session", () => {
  const days = good();
  days[2] = { ...days[2], minutes: 24, detail: "24 min at RPE 2." };
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["volume"]);
  assert.match(problems[0].message, /24 minutes. She's an athlete/);
});

test("one rest day a week", () => {
  const withBlock: CheckContext = { ...ctx, from: "2026-11-23", to: "2026-11-29", lastStrengthDate: "2026-11-21", block: block() };
  const week = [rest("2026-11-23"), bike("2026-11-24"), rest("2026-11-25"), bike("2026-11-26"), rest("2026-11-27"), bike("2026-11-28"), bike("2026-11-29")];
  const problems = checkWeek(draft(week), withBlock);
  assert.ok(problems.some((p) => p.rule === "rest" && /3 rest days/.test(p.message)));
});

// ─── After the fourth review ──────────────────────────────────────────────────

test("a set run past the prescribed reps doesn't cut the load", () => {
  const bench = { name: "Barbell Bench Press", region: "upper" as const, increment: 5, planTarget: "65–70 lb total", planReps: "6–8 reps", lastWeightLb: 65, lastReps: 12, lastRir: -1 };
  assert.equal(loadCeiling(bench, true)?.lb, 65);
  assert.match(loadCeiling(bench, true)!.because, /went to 12 reps at 65 lb against 6–8 reps/);
  assert.equal(loadCeiling({ ...bench, lastReps: 7 }, true)?.lb, 60, "form broke inside the range: reduce");
});

test("a longer run says what decides it, by the run's own knee and ankle scores", () => {
  const run = (date: string, minutes: number, detail: string): PlannedDay => ({ date, discipline: "run", title: "Easy run", key: true, minutes, purpose: "Building time on feet.", detail });
  const days = [strength("2026-11-18"), run("2026-11-19", 20, "20 min at RPE 3."), bike("2026-11-20"), run("2026-11-21", 25, "25 min at RPE 3."), rest("2026-11-22")];
  const problems = checkWeek(draft(days), ctx);
  assert.deepEqual(problems.map((p) => p.rule), ["rungate"]);
  days[3] = run("2026-11-21", 25, "25 min at RPE 3, only if Thursday's next-morning knee and ankle were 2/10 or less; otherwise 20.");
  assert.deepEqual(rules(draft(days)), []);
  days[1] = run("2026-11-19", 20, "20 min at RPE 3. Log the knee on stairs tomorrow.");
  assert.deepEqual(rules(draft(days)), ["runcheck"]);
});

test("the coach coaches her instead of narrating the app's records", () => {
  assert.deepEqual(rules(draft(first([lift({ why: "First time logged; keep it light." })]))), ["voice"]);
  assert.deepEqual(rules(draft(first([lift({ why: "Gated by the stairs answer." })]))), ["voice"]);
});

test("\"flat ground\" is plain words, not slang", () => {
  const days = good();
  days[2] = { ...days[2], detail: "60 minutes at effort 3 on flat ground." };
  assert.deepEqual(rules(draft(days)), []);
});

// ─── Her week (2026-11-18, "use your draft") ──────────────────────────────────

test("a full week matches the structure she set", () => {
  const week = { runs: 3, bike: 2, longBikeMin: 90, swim: [1, 2] as [number, number], restDays: 1, hours: [7, 9] as [number, number] };
  const withWeek: CheckContext = { ...ctx, from: "2026-11-23", to: "2026-11-29", lastStrengthDate: "2026-11-20", strengthPerWeek: 3, week };
  const run = (date: string, min: number): PlannedDay => ({ date, discipline: "run", title: "Easy run", key: true, minutes: min, purpose: "Time on feet.", detail: `${min} min at RPE 4.` });
  const act = (date: string, activity: string, min: number): PlannedDay => ({ date, discipline: "activity", activity, title: activity, key: false, minutes: min, purpose: "Aerobic base.", detail: `${min} min at RPE 3.` });
  const s = (date: string) => ({ ...strength(date, [lift({ why: undefined })]), minutes: 60 });
  const good7 = [
    { ...s("2026-11-23"), lifts: [lift()] }, run("2026-11-24", 30), s("2026-11-25"), { ...act("2026-11-26", "Swim", 45) },
    s("2026-11-27"), act("2026-11-28", "Zone 2 bike", 120), run("2026-11-29", 30),
  ];
  // 3 strength, 2 runs: one run short; and no rest day, one ride.
  const problems = checkWeek(draft(good7), withWeek).filter((p) => p.rule === "week");
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /2 runs \(3\), 1 rides, 1 swims \(her week: 2 rides, 1–2 swims\), 0 rest days \(1\)/);
});

// Her week is 9–10 sessions over six training days (2026-11-18), so a date can
// hold two entries. These build that week with the answers she gave on where
// dance, climbing, Tabata and CrossFit sit.
const herWeek = {
  runs: 3,
  bike: 2,
  longBikeMin: 90,
  swim: [1, 2] as [number, number],
  restDays: 1,
  hours: [7, 9] as [number, number],
  countsAs: { strength: ["Climbing", "CrossFit"], rideOrSwim: ["Dance"], onTop: ["Tabata"] },
};
const weekCtx: CheckContext = {
  ...ctx,
  from: "2026-11-23",
  to: "2026-11-29",
  lastStrengthDate: "2026-11-20",
  strengthPerWeek: 3,
  week: herWeek,
  activities: [...ctx.activities, "Climbing", "CrossFit", "Tabata"],
  herActivities: [...ctx.herActivities, "Zone 2 bike", "Climbing", "CrossFit", "Tabata"],
};
const runOn = (date: string, min: number): PlannedDay => ({ date, discipline: "run", title: "Easy run", key: true, minutes: min, purpose: "Time on feet.", detail: `${min} min at effort 5/10.` });
const doing = (date: string, activity: string, min: number): PlannedDay => ({ date, discipline: "activity", activity, title: activity, key: false, minutes: min, purpose: "Aerobic base.", detail: `${min} min at effort 4/10.` });
const lifting = (date: string) => ({ ...strength(date, [lift({ why: undefined })]), minutes: 55 });
// Mon A + swim, Tue run, Wed B + ride, Thu rest, Fri A + run, Sat long ride, Sun run: 7h 25m.
const fullWeek = () => [
  { ...lifting("2026-11-23"), lifts: [lift()] }, doing("2026-11-23", "Swim", 40),
  runOn("2026-11-24", 30),
  lifting("2026-11-25"), doing("2026-11-25", "Zone 2 bike", 50),
  rest("2026-11-26"),
  lifting("2026-11-27"), runOn("2026-11-27", 30),
  doing("2026-11-28", "Zone 2 bike", 95),
  runOn("2026-11-29", 35),
];
const weekRules = (days: PlannedDay[], c: CheckContext = weekCtx) => checkWeek(draft(days), c).map((p) => p.rule);

test("two sessions on a day: her full week passes with doubles", () => {
  const r = weekRules(fullWeek());
  assert.ok(!r.includes("dates"), "every date is covered");
  assert.ok(!r.includes("double"));
  assert.ok(!r.includes("week"), checkWeek(draft(fullWeek()), weekCtx).filter((p) => p.rule === "week").map((p) => p.message).join(" | "));
  assert.ok(!r.includes("rest"));
});

test("a missing date, three sessions on a day, two runs on a day, and rest beside training are sent back", () => {
  const days = fullWeek();
  assert.ok(weekRules(days.filter((d) => d.date !== "2026-11-24")).includes("dates"));
  assert.ok(weekRules([...days.slice(0, 2), doing("2026-11-23", "Walk", 45), ...days.slice(2)]).includes("double"));
  const twoRuns = [...days.slice(0, 3), runOn("2026-11-24", 30), ...days.slice(3)];
  assert.match(checkWeek(draft(twoRuns), weekCtx).map((p) => p.message).join(" "), /two runs on one day/);
  const restPlus = [...days.slice(0, 6), doing("2026-11-26", "Walk", 45), ...days.slice(6)];
  assert.match(checkWeek(draft(restPlus), weekCtx).map((p) => p.message).join(" "), /a rest day is one entry, alone/);
});

test("entries out of date order are sent back", () => {
  const days = fullWeek();
  const swapped = [days[2], days[0], days[1], ...days.slice(3)];
  assert.match(checkWeek(draft(swapped), weekCtx).find((p) => p.rule === "dates")?.message ?? "", /not in date order/);
});

test("a climb takes a strength session's place, with the spacing of one", () => {
  const days = fullWeek();
  // Wednesday's B becomes a climb: still three strength sessions.
  const climb = days.map((d) => (d.date === "2026-11-25" && d.discipline === "strength" ? doing("2026-11-25", "Climbing", 90) : d));
  assert.ok(!weekRules(climb).includes("week"));
  // A climb the day after Monday's lift is too close.
  const close = [...days.slice(0, 2), doing("2026-11-24", "Climbing", 60), ...days.slice(2)].filter((d) => !(d.date === "2026-11-24" && d.discipline === "run"));
  assert.ok(weekRules(close).includes("spacing"));
});

test("dance takes a ride's or a swim's place", () => {
  const days = fullWeek();
  const dance = days.map((d) => (d.date === "2026-11-23" && d.discipline === "activity" ? doing("2026-11-23", "Dance", 60) : d));
  assert.ok(!weekRules(dance).includes("week"), "dance fills the swim");
  // Two dances can't make up for a missing long ride.
  const noLong = days.map((d) => (d.date === "2026-11-28" ? doing("2026-11-28", "Dance", 95) : d));
  assert.match(checkWeek(draft(noLong), weekCtx).find((p) => p.rule === "week")?.message ?? "", /no ride of 90 minutes or more/);
  // Without her answers, dance doesn't count.
  const noAnswers: CheckContext = { ...weekCtx, week: { ...herWeek, countsAs: undefined } };
  assert.ok(weekRules(dance, noAnswers).includes("week"));
});

test("Tabata sits on top of her week: off run and strength days, not in her hours", () => {
  const days = fullWeek();
  const onRunDay = [...days.slice(0, 3), doing("2026-11-24", "Tabata", 20), ...days.slice(3)];
  assert.ok(weekRules(onRunDay).includes("ontop"));
  const onRideDay = [...days.slice(0, 8), doing("2026-11-28", "Tabata", 20), ...days.slice(8)];
  assert.ok(!weekRules(onRideDay).includes("ontop"));
  assert.ok(!weekRules(onRideDay).includes("week"), "Tabata isn't counted, and its minutes aren't in her hours");
});

test("a rewrite owes a reason wherever it differs from what the plan had", () => {
  const days = fullWeek();
  const previous = days;
  // Friday's run comes down with no reason: sent back.
  const shorter = days.map((d) => (d.date === "2026-11-27" && d.discipline === "run" ? runOn("2026-11-27", 25) : d));
  const withPrev: CheckContext = { ...weekCtx, previous };
  assert.ok(weekRules(shorter, withPrev).includes("changewhy"));
  // With its reason: fine.
  const reasoned = shorter.map((d) => (d.date === "2026-11-27" && d.discipline === "run" ? { ...d, changeWhy: "Knee 3/10 the morning after Tuesday's run." } : d));
  assert.ok(!weekRules(reasoned, withPrev).includes("changewhy"));
  // Nothing changed: nothing owed.
  assert.ok(!weekRules(days, withPrev).includes("changewhy"));
});
