import { test } from "node:test";
import assert from "node:assert/strict";
import { SLOTS, WORKOUT_KEYS, buildWorkout, nextWorkout, stalledLifts, targetFor, topSets, type LiftInfo } from "./workouts.ts";

const TODAY = "2026-11-23";
// Every lift in the pools, logged two weeks ago at 50 lb (pull-ups: 55 lb assist).
const lifts: Record<string, LiftInfo> = Object.fromEntries(
  SLOTS.flatMap((s) => s.pool).map((id) => [
    id,
    { id, name: id.replace(/_/g, " "), lastWeightLb: id === "u1_pullup" ? null : 50, lastAssistLb: id === "u1_pullup" ? 55 : null, loadType: id === "u1_pullup" ? "assistance" : undefined, lastDate: "2026-11-09" },
  ]),
);
const ids = (key: string, week = 0, stalled = new Set<string>()) => buildWorkout(key, week, lifts, stalled, TODAY).lifts.map((l) => l.exerciseId);

test("four different workouts, each with the leg press and every job", () => {
  const all = WORKOUT_KEYS.map((k) => ids(k));
  for (const w of all) {
    assert.ok(w.includes("l1_leg_press"), "the leg press is in every workout");
    assert.equal(w.length, SLOTS.length, "one lift per job");
  }
  assert.equal(new Set(all.map((w) => w.join())).size, 4, "A, B, C and D differ");
  assert.equal(buildWorkout("C", 0, lifts, new Set(), TODAY).title, "Full Body C");
});

test("picks shift every two weeks of the block", () => {
  assert.deepEqual(ids("A", 0), ids("A", 1));
  assert.notDeepEqual(ids("A", 1), ids("A", 2));
});

test("a stalled lift hands its place to the next in its job, and says so", () => {
  const before = ids("A");
  const hinge = before[3]!;
  const w = buildWorkout("A", 0, lifts, new Set([hinge]), TODAY);
  assert.notEqual(w.lifts[3].exerciseId, hinge);
  assert.match(w.lifts[3].why ?? "", /stalled/);
});

test("nothing on hold goes in", () => {
  const held = { ...lifts, u2_chest: { ...lifts.u2_chest, name: "Overhead Press" } };
  for (const k of WORKOUT_KEYS) {
    const w = buildWorkout(k, 0, held, new Set(), TODAY, [/overhead press/i]);
    assert.ok(!w.lifts.some((l) => /overhead/i.test(l.name)));
  }
});

test("targets come from the plan, else her last load, lighter after six weeks away", () => {
  assert.equal(targetFor({ ...lifts.l2_rdl, target: "95–105 lb" }, TODAY), "95–105 lb");
  assert.equal(targetFor(lifts.l2_rdl, TODAY), "50 lb");
  assert.equal(targetFor({ ...lifts.l2_rdl, lastWeightLb: 100, lastDate: "2026-09-01" }, TODAY), "90 lb");
  assert.equal(targetFor({ ...lifts.u1_pullup, lastDate: "2026-09-01" }, TODAY), "66 lb assist", "more help after a long gap");
  assert.match(targetFor({ ...lifts.l2_rdl, lastWeightLb: null, lastDate: null }, TODAY), /^Light/);
  assert.equal(targetFor({ ...lifts.u1_face_pull, name: "Face Pull", lastWeightLb: null, loadType: "bodyweight" }, TODAY), "Light cable");
  assert.equal(targetFor({ ...lifts.c1_side_plank, name: "Side Plank", loadType: "timed" }, TODAY), "Bodyweight");
});

test("the rotation runs A → B → C → D → A", () => {
  assert.deepEqual(["A", "B", "C", "D"].map(nextWorkout), ["B", "C", "D", "A"]);
});

test("a stall is the same top set three sessions running, recently", () => {
  const rdl = (d: string, w = "95") => ({ logged_at: d, sets: { l2_rdl_s0: { weight: w, reps: "8" }, l2_rdl_w0: { weight: "135", reps: "3" } } });
  const history = topSets([rdl("2026-11-01"), rdl("2026-11-08"), { logged_at: "2026-11-12", sets: { u1_row_s0: { weight: "75", reps: "10" } } }, rdl("2026-11-15")]);
  assert.deepEqual(history.l2_rdl.map((t) => t.weight), [95, 95, 95], "warm-ups don't count");
  assert.deepEqual([...stalledLifts(history, TODAY)], ["l2_rdl"]);
  assert.equal(stalledLifts(topSets([rdl("2026-11-08"), rdl("2026-11-15")]), TODAY).size, 0, "two the same is a load settling");
  assert.equal(stalledLifts(history, "2027-02-01").size, 0, "an old stall doesn't count");
  assert.equal(stalledLifts(topSets([rdl("2026-11-01"), rdl("2026-11-08", "100"), rdl("2026-11-15")]), TODAY).size, 0);
});
