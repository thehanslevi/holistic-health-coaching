// Run: npm test
//
// The library is every lift on record or in any plan, built from the logs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLibrary, libraryText } from "./library.ts";
import { resolveProgram } from "./program-resolve.ts";
import type { LogRow } from "./types.ts";

const session = (date: string, sessionKey: string, sets: Record<string, object>, exercises: Record<string, object> = {}): LogRow =>
  ({
    id: `log-${date}-${sessionKey}`,
    logged_at: date,
    created_at: `${date}T20:00:00Z`,
    kind: "session",
    session_key: sessionKey,
    data: { date, sessionKey, sets, exercises },
  }) as unknown as LogRow;

const logs: LogRow[] = [
  session("2026-09-02", "L1", { l1_leg_press_s1: { weight: "200", reps: "12" }, l1_leg_press_s2: { weight: "255", reps: "8" } }),
  session("2026-09-08", "L1", {
    l1_leg_press_w1: { weight: "135", reps: "10" },
    l1_leg_press_s1: { weight: "210", reps: "12" },
    u1_pullup_s1: { reps: "6", assistWeight: "44" },
    l1_tor_rot_s1: { reps: "12" },
    x_goblet_squat_s1: { weight: "35", reps: "10" },
  }, { x_goblet_squat: { name: "Goblet Squat" } }),
  // Nov 16 as logged: bench done, a stray leg-press effort answer with no leg-press sets.
  session("2026-11-16", "A", { u1_bench_s1: { weight: "65", reps: "8" }, l1_leg_press_s1: {} }, {
    u1_bench: { name: "Barbell Bench Press", rir: -1 },
    l1_leg_press: { name: "Bilateral Leg Press", rir: 1 },
  }),
];

const lib = buildLibrary({ logs, sessions: resolveProgram(null), rotation: ["A", "B"] });
const get = (id: string) => lib.find((e) => e.id === id)!;

test("a lift in the rotation carries the plan's prescription and her last numbers", () => {
  const press = get("l1_leg_press");
  assert.deepEqual(press.inPlan, ["A", "B"]);
  assert.equal(press.plan?.target, "155–175 lb");
  assert.equal(press.plan?.trial, true);
  assert.equal(press.sessions, 2, "an empty set row is not a session, and warm-ups don't count");
  assert.equal(press.lastDate, "2026-09-08");
  assert.equal(press.lastSet, "210 × 12");
  assert.equal(press.lastWeightLb, 210);
  assert.equal(press.bestWeightLb, 255);
});

test("an effort answer counts only on a lift with sets that day: her log is what she did", () => {
  assert.equal(get("l1_leg_press").lastRir, null, "no leg-press sets on Nov 16, so its answer there is ignored");
  assert.equal(get("u1_bench").lastRir, -1);
  assert.equal(get("u1_bench").lastRirDate, "2026-11-16");
  assert.doesNotMatch(libraryText(lib), /didn't save/);
});

test("assistance is words, never a load", () => {
  const pullup = get("u1_pullup");
  assert.equal(pullup.loadType, "assistance");
  assert.equal(pullup.lastSet, "6 reps at 44 assist");
  assert.equal(pullup.lastWeightLb, null);
  assert.equal(pullup.lastAssistLb, 44);
});

test("retired lifts and lifts the plan never had are both in the library", () => {
  assert.equal(get("l1_tor_rot").name, "Torso Rotation (machine)");
  assert.equal(get("x_goblet_squat").name, "Goblet Squat");
  assert.equal(get("x_goblet_squat").lastSet, "35 × 10");
});

test("rotation lifts lead the list; never-logged lifts say so", () => {
  assert.ok(lib[0].inPlan.length > 0);
  const text = libraryText(lib);
  assert.match(text, /\[l1_leg_press\] Bilateral Leg Press · lower · in the plan \(A\/B\): 2 × 8–10 reps at 155–175 lb \(trial range\) · last 2026-09-08: 210 × 12 · 2 sessions · heaviest 255 lb/);
  assert.match(text, /\[l2_hip_thrust\].*never logged/);
});
