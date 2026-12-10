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

const PT_BLOCK = ["r1_warmup", "p1_knee_ext_l", "p1_leg_press_l", "l1_leg_curl", "c1_hip_abd", "ROW", "p1_side_er", "p1_serratus"];

test("four different workouts, each leading with the PT block and covering every job", () => {
  const all = WORKOUT_KEYS.map((k) => ids(k));
  for (const w of all) {
    assert.deepEqual(
      w.slice(0, PT_BLOCK.length).map((id) => (id === "u1_row" || id === "u2_row" ? "ROW" : id)),
      PT_BLOCK,
      "warm-up, then her PT plan's gym work in its order",
    );
    assert.equal(w.length, SLOTS.length, "one lift per job");
    assert.ok(!w.includes("l1_leg_press"), "the left leg presses alone now");
  }
  assert.equal(new Set(all.map((w) => w.join())).size, 4, "A, B, C and D differ");
  assert.equal(buildWorkout("C", 0, lifts, new Set(), TODAY).title, "Full Body C");
});

test("the PT block is core and the rest is optional", () => {
  const w = buildWorkout("B", 0, lifts, new Set(), TODAY).lifts;
  assert.ok(w.slice(0, PT_BLOCK.length).every((l) => l.core), "the PT block stays when she's short on time");
  assert.ok(w.slice(PT_BLOCK.length).every((l) => !l.core), "press, hip lift and trunk are optional");
  const knee = w.find((l) => l.exerciseId === "p1_knee_ext_l")!;
  assert.equal(knee.sets, 3);
  assert.equal(knee.reps, "8–12");
});

test("a PT lift she has never logged starts where her plan says", () => {
  const fresh = { ...lifts, p1_side_er: { ...lifts.p1_side_er, lastWeightLb: null, lastDate: null }, p1_serratus: { ...lifts.p1_serratus, lastWeightLb: null, lastDate: null, loadType: "bodyweight" } };
  const w = buildWorkout("A", 0, fresh, new Set(), TODAY).lifts;
  assert.match(w.find((l) => l.exerciseId === "p1_side_er")?.target ?? "", /^Light/);
  assert.equal(w.find((l) => l.exerciseId === "p1_serratus")?.target, "No weight");
  assert.match(buildWorkout("A", 0, { ...lifts, p1_knee_ext_l: { ...lifts.p1_knee_ext_l, lastWeightLb: null, lastDate: null } }, new Set(), TODAY).lifts[1].target, /^Light/);
});

test("picks shift every two weeks of the block", () => {
  assert.deepEqual(ids("A", 0), ids("A", 1));
  assert.notDeepEqual(ids("A", 1), ids("A", 2));
});

test("a stalled lift hands its place to the next in its job, and says so", () => {
  const at = SLOTS.findIndex((s) => s.job === "Hip lift");
  const hinge = ids("A")[at]!;
  const w = buildWorkout("A", 0, lifts, new Set([hinge]), TODAY);
  assert.notEqual(w.lifts[at].exerciseId, hinge);
  assert.match(w.lifts[at].why ?? "", /stalled/);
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
  const pullup: LiftInfo = { id: "u1_pullup", name: "Assisted Pull-Up", loadType: "assistance", lastWeightLb: null, lastAssistLb: 55, lastDate: "2026-11-09" };
  assert.equal(targetFor({ ...pullup, lastDate: "2026-09-01" }, TODAY), "66 lb assist", "more help after a long gap");
  assert.match(targetFor({ ...lifts.l2_rdl, lastWeightLb: null, lastDate: null }, TODAY), /^Light/);
  assert.equal(targetFor({ ...lifts.l2_rdl, id: "u1_face_pull", name: "Face Pull", lastWeightLb: null, loadType: "bodyweight" }, TODAY), "Light cable");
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
