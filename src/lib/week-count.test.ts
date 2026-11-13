// The week counts what happened, Watch included, and the nudge only asks for
// what the 48h rule can still fit. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { activeDaysInWindow, nextMove, weekMix, type TrainingCycle, type WatchWorkout } from "./analytics.ts";
import type { LogRow, SessionLogData } from "./types.ts";

function lift(date: string, key = "A"): LogRow {
  const data: SessionLogData = {
    date,
    sessionKey: key,
    kneeStart: null,
    kneeEnd: null,
    bikeMin: 0,
    ptDone: false,
    exerciseTherapyDone: false,
    sets: {},
    cooldownCount: 0,
    cooldownTotal: 0,
    notes: "",
    schemaVersion: 2,
  };
  return { id: `l-${date}-${key}`, logged_at: date, created_at: `${date}T18:00:00Z`, kind: "session", data } as LogRow;
}

const watch = (date: string, type: string): WatchWorkout => ({ key: `${date}-${type}`, date, type, minutes: 30 });

// Week of Mon 2026-11-09; "now" is Thu 11-12 at noon.
const MON = "2026-11-09";
const NOW = new Date("2026-11-12T12:00:00");

test("a week the Watch recorded is not an empty week", () => {
  const mix = weekMix([], MON, NOW, [watch("2026-11-11", "other"), watch("2026-11-11", "other")]);
  assert.equal(mix.activeDays, 1);
  assert.equal(mix.restDays, 2); // Mon, Tue; Wed moved; today isn't over
});

test("Watch strength counts once a day, and not on a day with a Volt lift log", () => {
  const mix = weekMix(
    [lift("2026-11-10")],
    MON,
    NOW,
    [watch("2026-11-10", "strength"), watch("2026-11-11", "strength"), watch("2026-11-11", "functional")],
  );
  assert.equal(mix.strengthDone, 2); // the Volt log on Tue + one Watch-only day (Wed)
});

test("Watch walks and swims count as aerobic, 'other' only as a day moved", () => {
  const mix = weekMix([], MON, NOW, [watch("2026-11-09", "walking"), watch("2026-11-10", "swimming"), watch("2026-11-11", "other")]);
  assert.equal(mix.aerobicDone, 2);
  assert.equal(mix.activeDays, 3);
});

test("days moved in the last 7 include Watch-only days", () => {
  assert.equal(activeDaysInWindow([lift("2026-11-06")], 7, NOW, ["2026-11-11", "2026-11-11", "2026-11-01"]), 2);
});

const cycle = (over: Partial<TrainingCycle>): TrainingCycle => ({
  windowDays: 7,
  strengthDone: 0,
  strengthTarget: 2,
  zone2Done: 0,
  zone2Min: 0,
  zone2Max: 3,
  runsDone: 0,
  runTarget: 0,
  aerobicDone: 0,
  recoveryDays: 0,
  lastStrength: null,
  lastStrengthDate: null,
  nextStrength: "A",
  lastWasLower: false,
  lastStrengthAt: null,
  nextStrengthAt: null,
  strengthSpacingOk: true,
  ...over,
});

test("Saturday morning: only one more 48h-spaced session fits, so it asks for one", () => {
  const m = nextMove(cycle({}), new Date("2026-11-14T09:00:00"), { label: "Full Body A" });
  assert.ok(m);
  assert.match(m!.text, /^1 more strength session still fits this week/);
});

test("Thursday morning: two still fit, so the full ask stands", () => {
  const m = nextMove(cycle({}), new Date("2026-11-12T09:00:00"), { label: "Full Body A" });
  assert.match(m!.text, /^2 more strength sessions round out your week/);
});

test("when the next session can't open before the week ends, say nothing about lifting", () => {
  // Last lift Sat 07:00 → opens Mon 07:00; it's Sunday.
  const m = nextMove(cycle({ strengthDone: 1, lastStrengthAt: "2026-11-14T07:00:00" }), new Date("2026-11-15T10:00:00"), {
    label: "Full Body B",
  });
  assert.equal(m, null);
});

test("...but an easy aerobic day can still be suggested", () => {
  const m = nextMove(
    cycle({ strengthDone: 1, lastStrengthAt: "2026-11-14T07:00:00", zone2Min: 2 }),
    new Date("2026-11-15T10:00:00"),
    { label: "Full Body B" },
  );
  assert.equal(m?.tag, "easy");
});

test("the opening time uses the plan's spacing, not a fixed 48h", () => {
  // Last lift Mon 17:00 with 72h spacing → opens Thu 17:00; it's Tue.
  const m = nextMove(cycle({ lastStrengthAt: "2026-11-09T17:00:00" }), new Date("2026-11-10T09:00:00"), { label: "Full Body B" }, 72);
  assert.match(m!.text, /72 hours after the last/);
  assert.match(m!.text, /Thu/);
});

function xtrain(date: string, modality: string, extra: Record<string, unknown> = {}): LogRow {
  return { id: `x-${date}-${modality}`, logged_at: date, created_at: `${date}T20:00:00Z`, kind: "xtrain", data: { date, modality, ...extra } } as unknown as LogRow;
}

test("a ride logged in Volt and recorded by the Watch the same day counts once", () => {
  const mix = weekMix([xtrain("2026-11-10", "Zone 2 bike")], MON, NOW, [watch("2026-11-10", "cycling")]);
  assert.equal(mix.aerobicDone, 1);
});

test("an imported Watch-only strength log counts toward strength, once a day", () => {
  const imported = xtrain("2026-11-10", "Strength training", { source_workout: "abc" });
  assert.equal(weekMix([imported], MON, NOW, [watch("2026-11-10", "strength")]).strengthDone, 1);
  // ...and not at all on a day with a Volt lift log.
  assert.equal(weekMix([imported, lift("2026-11-10")], MON, NOW).strengthDone, 1);
});

// ── What the coach is told was Watch-only (2026-11-12) ────────────────────────
import { watchNotLogged } from "./analytics.ts";

test("a Watch lift on a day with a Volt lift log is the same workout, not a second one", () => {
  const w = watchNotLogged([lift("2026-11-10")], [watch("2026-11-10", "strength"), watch("2026-11-11", "strength")]);
  assert.deepEqual(w.map((x) => x.date), ["2026-11-11"]);
});

test("a Watch walk on a day with an aerobic Volt log is dropped; 'other' always passes", () => {
  const w = watchNotLogged(
    [xtrain("2026-11-09", "Walk")],
    [watch("2026-11-09", "walking"), watch("2026-11-09", "other"), watch("2026-11-10", "walking")],
  );
  assert.deepEqual(w.map((x) => `${x.date} ${x.type}`), ["2026-11-09 other", "2026-11-10 walking"]);
});

// ── Review fixes before v6.6 went live (2026-11-12) ──────────────────────────
import { watchKind } from "./analytics.ts";

const named = (date: string, type: string, activity: string): WatchWorkout => ({ ...watch(date, type), key: `${date}-${activity}`, activity });

test("a Watch lift recorded as Core or Cross training is still a lift", () => {
  assert.equal(watchKind({ type: "other", activity: "Core training" }), "strength");
  assert.equal(watchKind({ type: "other", activity: "Cross training" }), "strength");
  assert.equal(watchKind({ type: "other", activity: "Yoga" }), "other");
  assert.equal(watchKind({ type: "other", activity: "Mixed cardio" }), "aerobic");
  assert.equal(watchKind({ type: "running", activity: null }), "run");
  const w = watchNotLogged([lift("2026-11-10")], [named("2026-11-10", "other", "Core training")]);
  assert.deepEqual(w, []);
});

test("Watch Yoga on a day with a Volt Yoga log is one session; on another day it shows", () => {
  const w = watchNotLogged(
    [xtrain("2026-11-10", "Yoga")],
    [named("2026-11-10", "other", "Yoga"), named("2026-11-11", "other", "Yoga"), named("2026-11-10", "other", "HIIT")],
  );
  assert.deepEqual(w.map((x) => `${x.date} ${x.activity}`), ["2026-11-11 Yoga", "2026-11-10 HIIT"]);
});

test("an unnamed 'other' and a generic word don't dedupe", () => {
  const w = watchNotLogged([xtrain("2026-11-10", "Other")], [watch("2026-11-10", "other"), named("2026-11-10", "other", "Water fitness")]);
  assert.equal(w.length, 2);
});

test("the week count reads a Core training lift as strength", () => {
  const m = weekMix([], MON, NOW, [named("2026-11-10", "other", "Core training")]);
  assert.equal(m.strengthDone, 1);
});

test("Today's floor and the week count agree on a Core training lift", async () => {
  const { weeklyFloor } = await import("./schedule.ts");
  const { defaultPlanConfig } = await import("./plan.ts");
  const { watchKind: kindOf } = await import("./analytics.ts");
  const w = [named("2026-11-10", "other", "Core training")];
  const floor = weeklyFloor({
    logs: [],
    config: defaultPlanConfig(),
    weekStart: MON,
    watchStrength: w.filter((x) => kindOf(x) === "strength").map((x) => ({ key: x.key, date: x.date })),
  });
  assert.equal(floor.done, weekMix([], MON, NOW, w).strengthDone);
});


// ── The day strip on the week card (2026-11-12) ──────────────────────────────
import { dayGlyph, dayLine, weekDays } from "./analytics.ts";

const yoga = (date: string, min: number, at: string): WatchWorkout => ({
  key: `${date}-${at}`, date, type: "other", activity: "Yoga", minutes: min, startedAt: `${date}T${at}:00Z`,
});

test("her week of Nov 9: Wednesday's two yoga classes are named, in outline; the rest is empty or still to come", () => {
  const days = weekDays([], MON, NOW, [yoga("2026-11-11", 35, "19:17"), yoga("2026-11-11", 20, "18:23")]);
  assert.deepEqual(days.map((d) => d.dow), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  const wed = days[2];
  assert.equal(dayLine(wed), "Yoga 20m + 35m"); // in the order they happened
  assert.deepEqual(dayGlyph(wed), { letter: "Y", counted: false });
  assert.equal(dayGlyph(days[0]), null);
  assert.equal(days[3].isToday, true);
  assert.equal(days[4].isFuture, true);
});

test("a lift fills the S box; a Watch lift the same day is that lift, not a second line", () => {
  const days = weekDays([lift("2026-11-10")], MON, NOW, [named("2026-11-10", "strength", "Strength")], { A: "Full Body A" });
  assert.equal(dayLine(days[1]), "Full Body A");
  assert.deepEqual(dayGlyph(days[1]), { letter: "S", counted: true });
});

test("a run or a walk fills A; yoga logged in Volt and on the Watch is one line", () => {
  const run = { id: "r", logged_at: "2026-11-09", created_at: "2026-11-09T18:00:00Z", kind: "run", data: { date: "2026-11-09", run_dist: "3.1" } } as unknown as LogRow;
  const days = weekDays(
    [run, xtrain("2026-11-10", "Yoga", { duration: "45" })],
    MON,
    NOW,
    [named("2026-11-10", "other", "Yoga")],
  );
  assert.equal(dayLine(days[0]), "Run 3.1 mi");
  assert.deepEqual(dayGlyph(days[0]), { letter: "A", counted: true });
  assert.equal(dayLine(days[1]), "Yoga 45m");
  assert.equal(dayGlyph(days[1])?.counted, false);
});

test("every day that adds to a row shows its mark: S for Strength, A for Aerobic, both on a day with both", () => {
  const watchW = [named("2026-11-09", "walking", "Walk"), named("2026-11-10", "walking", "Walk"), named("2026-11-10", "walking", "Walk"), yoga("2026-11-11", 20, "18:23")];
  const logsW = [lift("2026-11-10")];
  const days = weekDays(logsW, MON, NOW, watchW);
  const mix = weekMix(logsW, MON, NOW, watchW);
  assert.equal(dayGlyph(days[1])?.letter, "S A"); // lift and two walks on Tuesday
  assert.equal(dayGlyph(days[0])?.letter, "A");
  assert.equal(days.filter((d) => d.items.length).length, mix.activeDays);
  // Rows count sessions, the strip counts days: Strength 1, Aerobic 3, A on 2 days.
  assert.equal(mix.strengthDone, days.filter((d) => dayGlyph(d)?.letter.includes("S")).length);
  assert.equal(mix.aerobicDone, 3);
  assert.equal(days.filter((d) => dayGlyph(d)?.letter.includes("A")).length, 2);
});

test("two Watch lifts on one day count once toward the floor, as on the week card", async () => {
  const { weeklyFloor } = await import("./schedule.ts");
  const w = [named("2026-11-11", "strength", "Functional strength"), named("2026-11-11", "other", "Core training")];
  const floor = weeklyFloor({ logs: [], weekStart: MON, watchStrength: w.map((x) => ({ key: x.key, date: x.date })) });
  assert.equal(floor.done, 1);
  assert.equal(weekMix([], MON, NOW, w).strengthDone, 1);
});

test("an imported workout keeps the name Health Auto Export gave it", async () => {
  const { storedActivity } = await import("./analytics.ts");
  assert.equal(storedActivity({ activity: null, source: "hae_csv", raw_type: "Pilates" }), "Pilates");
  assert.equal(storedActivity({ activity: null, source: "healthkit", raw_type: "other" }), null); // native raw.type is the coarse kind
  assert.equal(storedActivity({ activity: "Yoga", source: "healthkit", raw_type: "other" }), "Yoga");
});

test("the aerobic nudge says 'an' before the first one, 'one more' after", () => {
  const none = nextMove(cycle({ strengthDone: 1, lastStrengthAt: "2026-11-14T07:00:00", zone2Min: 2, aerobicDone: 0 }), new Date("2026-11-15T10:00:00"), { label: "Full Body B" });
  assert.equal(none?.text, "Room for an easy aerobic day: bike, swim, or a walk.");
  const one = nextMove(cycle({ strengthDone: 1, lastStrengthAt: "2026-11-14T07:00:00", zone2Min: 2, aerobicDone: 1 }), new Date("2026-11-15T10:00:00"), { label: "Full Body B" });
  assert.equal(one?.text, "Room for one more easy aerobic day: bike, swim, or a walk.");
});

test("a sauna can't pass for Strength: an S or A name gets two letters, in outline", () => {
  const days = weekDays([xtrain("2026-11-09", "Sauna", { duration: "45" })], MON, NOW);
  assert.deepEqual(dayGlyph(days[0]), { letter: "Sa", counted: false });
});

