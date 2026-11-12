// The brief can't state the progression rule as reps done. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { guardBrief } from "./brief-guard.ts";

const CONTEXT = "NEXT STRENGTH SESSION: Full Body A\n- Leg press 2×8–10 @ 155–175\n";
const rules = (text: string) => guardBrief(text, CONTEXT, null).map((v) => v.rule);

test("the 2026-11-12 brief is caught: 'if you get 5+ clean reps, go up' drops 'left'", () => {
  const shipped =
    "Full Body A today: leg press 2×8-10 @ 155-175. After warm-up, if you get 5+ clean reps, go up. Under 2 clean reps, drop the weight.";
  const r = rules(shipped);
  assert.equal(r.filter((x) => x === "reps-left-dropped").length, 2);
});

test("the rule stated with reps left passes", () => {
  assert.deepEqual(
    rules("Full Body A today: leg press 2×8-10 @ 155-175. After the warm-up, 5+ clean reps left means go up a little; fewer than 2 reps left, go down."),
    [],
  );
  assert.deepEqual(rules("Leg press @ 155. With 2 or more reps in the tank, add 10 next time."), []);
});

test("a stray 'left' elsewhere doesn't excuse it", () => {
  assert.ok(rules("Left knee first: if you get 5+ clean reps on leg press, go up.").includes("reps-left-dropped"));
});

test("reps without a go-up/go-down call aren't the rule, so they pass", () => {
  assert.deepEqual(rules("Full Body A today: leg press 2×8-10 @ 155-175, then 10+ reps of calf raises."), []);
});

test("session names, 'drop a set' and other ways of saying reps in reserve pass", () => {
  assert.deepEqual(rules("Lower Hypertrophy today: hip thrust 2×8-12 @ 155, stop each set 2+ reps short of failure."), []);
  assert.deepEqual(rules("Yellow readiness: drop a set and keep 3+ reps shy of failure on leg press @ 155."), []);
  assert.deepEqual(rules("If 5+ reps remain after the warm-up, go up a little."), []);
});

test("one 'left' can't excuse the other half of a semicolon sentence", () => {
  assert.ok(rules("After warm-up: 5+ clean reps, go up; under 2 reps left, drop.").includes("reps-left-dropped"));
  assert.deepEqual(rules("5+ clean reps left after the warm-up, go up a little; fewer than 2 reps left, go down."), []);
});


test("an opening time isn't read as a load", () => {
  assert.deepEqual(rules("Rest day by the plan: Full Body B opens tomorrow at 10:30 AM."), []);
  assert.deepEqual(rules("Rest day: B opens tomorrow at 11 am."), []);
  assert.ok(rules("Leg press at 135 today.").includes("load-not-in-session"));
});
