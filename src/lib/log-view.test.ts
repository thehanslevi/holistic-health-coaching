// Run: npm test
//
// A completed workout must read exactly as recorded, whatever the plan says now.
// Before Nov 2026 history walked the CURRENT template: retiring a lift or
// cutting its set count made logged sets vanish from view and from the CSV.

import { test } from "node:test";
import assert from "node:assert/strict";
import { kneeScores, sessionView, setText } from "./log-view.ts";
import { resolveProgram } from "./program-resolve.ts";
import { formatLogAsText } from "./format.ts";
import { logsToCSV } from "./export.ts";
import type { LogRow, SessionLogData } from "./types.ts";

// An old U1 session as it sits in the database: a lift since retired
// (u1_hammer), a 4th bench set (U1 bench is 3 sets now), no per-exercise
// records, and the legacy 0/0 knee default.
const oldU1: SessionLogData = {
  date: "2026-07-21",
  sessionKey: "U1",
  kneeStart: 0,
  kneeEnd: 0,
  bikeMin: 0,
  ptDone: false,
  exerciseTherapyDone: false,
  cooldownCount: 0,
  cooldownTotal: 3,
  notes: "felt strong",
  sets: {
    u1_bench_s0: { reps: "8", weight: "70" },
    u1_bench_s1: { reps: "8", weight: "70" },
    u1_bench_s2: { reps: "8", weight: "70" },
    u1_bench_s3: { reps: "7", weight: "70" },
    u1_hammer_s0: { reps: "10", weight: "15" },
    u1_hammer_s1: { reps: "10", weight: "15" },
    u1_pullup_s0: { reps: "6", assistWeight: "55" },
    u1_llr_s0: { reps: "" }, // empty set: not a set
  },
};
const row = (data: SessionLogData, id = "log-1"): LogRow => ({
  id,
  logged_at: data.date,
  kind: "session",
  session_key: data.sessionKey,
  data,
  created_at: `${data.date}T18:00:00Z`,
});

test("every filled set renders, including retired lifts and sets above today's count", () => {
  const v = sessionView(oldU1);
  const rendered = v.exercises.reduce((n, e) => n + e.sets.length, 0);
  assert.equal(v.filledSets, 7);
  assert.equal(rendered, 7);
  const hammer = v.exercises.find((e) => e.id === "u1_hammer");
  assert.ok(hammer, "retired lift is shown");
  assert.equal(hammer!.name, "Hammer Curl (DB, neutral)");
  assert.equal(hammer!.nameSource, "archive");
  assert.equal(v.exercises.find((e) => e.id === "u1_bench")!.sets.length, 4);
});

test("a plan edit (rename, cut sets, retire the lift) leaves the old session unchanged", () => {
  const edited = resolveProgram({
    U1: {
      label: "Upper — renamed",
      subtitle: "x",
      exercises: [{ id: "u1_pullup", name: "Assisted Pull-Up", sets: 1, reps: "5", target: "40" }],
      cooldown: [],
    },
  });
  const before = sessionView(oldU1).exercises.map((e) => [e.id, e.sets.map((s) => s.text)]);
  const after = sessionView(oldU1, edited).exercises.map((e) => [e.id, e.sets.map((s) => s.text)]);
  // Same sets, same text. (Names may come from a different layer, sets may not.)
  assert.deepEqual(
    after.map(([id, sets]) => [id, sets]).sort(),
    before.map(([id, sets]) => [id, sets]).sort(),
  );
  const text = formatLogAsText(row(oldU1), edited);
  assert.equal((text.match(/Set \d/g) ?? []).length, 7, text);
  assert.match(text, /Hammer Curl/);
  assert.match(text, /Notes: felt strong/);
});

test("a log that recorded its own names keeps them after the plan renames the lift", () => {
  const data: SessionLogData = {
    ...oldU1,
    schemaVersion: 2,
    exercises: { u1_bench: { name: "Bench (the July name)", planned: { sets: 3, reps: "6–8", target: "70 lbs" } } },
  };
  const v = sessionView(data);
  const bench = v.exercises.find((e) => e.id === "u1_bench")!;
  assert.equal(bench.name, "Bench (the July name)");
  assert.equal(bench.nameSource, "log");
  assert.equal(bench.sets.filter((s) => s.extra).length, 1, "4th set beyond the planned 3 is marked extra");
});

test("the CSV export carries every filled set", () => {
  const csv = logsToCSV([row(oldU1)], resolveProgram(null));
  const lines = csv.trim().split("\n").slice(1);
  const setRows = lines.filter((l) => /,strength,U1,/.test(l) && /Hammer|Bench|Pull/.test(l));
  assert.equal(setRows.length, 7, csv);
});

test("units, per-hand, sides, holds and bands read back as recorded", () => {
  assert.equal(setText({ reps: "10", weight: "20" }, "external", "per_hand"), "10 reps × 20 lb/hand");
  assert.equal(setText({ reps: "8", weight: "30", unit: "kg" }), "8 reps × 30 kg");
  assert.equal(
    setText({ side: "L", reps: "10", holdSec: "2", band: "lightest loop" }, "band"),
    "L · 10 reps · 2-sec hold · lightest loop band",
  );
  assert.equal(setText({ reps: "6", assistWeight: "55" }, "assistance"), "6 reps · 55 lb assistance");
  assert.equal(setText({ reps: "10" }, "bodyweight"), "10 reps (bodyweight)");
});

test("legacy 0→0 knee is 'not recorded', a real v2 zero is zero, and v2 blanks stay blank", () => {
  assert.deepEqual(kneeScores(oldU1), { start: null, end: null, legacyDefault: true });
  assert.deepEqual(kneeScores({ kneeStart: 0, kneeEnd: 2, schemaVersion: 2 }), { start: 0, end: 2, legacyDefault: false });
  assert.deepEqual(kneeScores({ kneeStart: null, kneeEnd: null, schemaVersion: 2 }), { start: null, end: null, legacyDefault: false });
  assert.match(formatLogAsText(row(oldU1)), /Knee: not recorded/);
});

// A lift she added that the plan didn't have (Add a lift, Nov 2026): it shows
// after the plan's lifts, under her name for it, and the coach is told it was hers.
test("an added lift reads in history, the coach's text and the export", () => {
  const data: SessionLogData = {
    date: "2026-11-20",
    sessionKey: "B",
    kneeStart: null,
    kneeEnd: null,
    bikeMin: 0,
    ptDone: false,
    exerciseTherapyDone: false,
    cooldownCount: 0,
    cooldownTotal: 0,
    notes: "",
    sessionRPE: null,
    lastSetRIR: null,
    schemaVersion: 2,
    sets: {
      l1_leg_press_s0: { reps: "10", weight: "165" },
      x_goblet_squat_s0: { reps: "10", weight: "35" },
      x_goblet_squat_s1: { reps: "8", weight: "35" },
    },
    exercises: {
      l1_leg_press: { name: "Bilateral Leg Press", position: 2 },
      x_goblet_squat: { name: "Goblet Squat", added: true, position: 8, planned: null, loadType: "external" },
    },
  };
  const view = sessionView(data, resolveProgram(null));
  const names = view.exercises.map((e) => e.name);
  assert.deepEqual(names.slice(-1), ["Goblet Squat"]);
  const goblet = view.exercises.find((e) => e.name === "Goblet Squat")!;
  assert.equal(goblet.added, true);
  assert.deepEqual(goblet.sets.map((s) => s.text), ["10 reps × 35 lb", "8 reps × 35 lb"]);
  const row = { id: "r1", logged_at: "2026-11-20", created_at: "2026-11-20T20:00:00Z", kind: "session", session_key: "B", data } as unknown as LogRow;
  assert.match(formatLogAsText(row), /Goblet Squat \[added by her, not in the plan\]/);
  assert.match(logsToCSV([row]), /Goblet Squat/);
});
