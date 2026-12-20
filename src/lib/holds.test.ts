import { test } from "node:test";
import assert from "node:assert/strict";
import { SHEET_HOLDS, heldBy, runningOnHold } from "./holds.ts";

const held = (text: string) => heldBy(text)?.label ?? null;

test("her PT plan's holds: running, jumping, the stair stepper, calf raises, resisted inversion", () => {
  assert.equal(held("run Easy run  25 minutes easy, effort 4–5/10"), "Running", "a run day");
  assert.equal(held("Run warm-up"), "Running", "the run warm-up goes with the runs");
  assert.equal(held("Walk-to-Jog Build-Up"), "Running");
  assert.equal(held("Low-Intensity A-Skip"), "Jumping and impact sports");
  assert.equal(held("activity Tabata Tabata 20 min"), "Jumping and impact sports");
  assert.equal(held("Jump rope"), "Jumping and impact sports");
  assert.equal(held("CrossFit"), "Jumping and impact sports");
  assert.equal(held("Stair stepper"), "The stair stepper");
  assert.equal(held("Calf Raise"), "Calf raises (up on one leg, or loaded)");
  assert.equal(held("Single-Leg Calf Raise"), "Calf raises (up on one leg, or loaded)");
  assert.equal(held("Seated / Standing Calf Raise"), "Calf raises (up on one leg, or loaded)");
  assert.equal(held("Banded Foot Adduction / Inversion"), "Resisted ankle inversion");
  assert.equal(held("Overhead Press"), "Overhead pressing");
  assert.equal(held("Loaded step-downs"), "Loaded step-downs");
  assert.ok(runningOnHold());
});

test("what her PT plan prescribes is not held", () => {
  for (const name of [
    "Left Single-Leg Leg Press",
    "Left Single-Leg Knee Extension",
    "Leg Curl",
    "Hip Abduction (machine)",
    "Hip Abduction / Adduction",
    "Seated Machine Row",
    "Side-Lying Shoulder External Rotation",
    "Supine Serratus Punches",
    "Seated short-foot exercise",
    "Toe yoga",
    "Unloaded ankle pumps",
    "Seated inward-press isometrics",
    "Unweighted seated heel raises",
    // Her Spear exercises, 2026-12-20.
    "Heel Raises — Down on the Right",
    "Banded Foot Turn-In — Right",
    "Side-Lying Hip Lifts",
  ]) {
    assert.equal(held(name), null, name);
  }
});

test("ordinary words in a day don't trip a hold", () => {
  for (const text of [
    "strength Full Body A",
    "activity Swim Swim 20 minutes easy, effort 3/10. Skip it if the ankle is sore.",
    "activity Zone 2 bike Zone 2 bike 45 minutes, effort 3/10, pain-free only",
    "activity Dance Dance 60 minutes, effort 5/10",
    "activity Aqua jog Aqua jog 30 minutes, effort 3/10",
    "activity Walk Park walk 45 minutes, effort 2/10",
    "rest Rest",
    "Brisk Walk",
    "Easy Walk",
  ]) {
    assert.equal(held(text), null, text);
  }
});

test("every hold compiles and says why", () => {
  for (const h of SHEET_HOLDS) {
    assert.doesNotThrow(() => new RegExp(h.pattern, "i"), h.label);
    assert.ok(h.reason.length > 10, h.label);
  }
  assert.equal(runningOnHold(SHEET_HOLDS.filter((h) => h.label !== "Running")), false);
});
