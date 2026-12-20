// Run: npm test
//
// The two shelves beside the lift library: activities, and care.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES, HER_ACTIVITIES, activitiesText, careNames, careShelf, careText } from "./activities.ts";
import { XTRAIN_MODALITIES } from "./program.ts";
import { SHEET_HOLDS } from "./holds.ts";

test("every type the cross-training logger offers is an activity, under the same name", () => {
  for (const m of XTRAIN_MODALITIES) assert.ok(ACTIVITIES.some((a) => a.name === m), m);
  assert.ok(ACTIVITIES.length > XTRAIN_MODALITIES.length * 3);
  assert.equal(new Set(ACTIVITIES.map((a) => a.name.toLowerCase())).size, ACTIVITIES.length, "no activity listed twice");
});

test("the activities she named are all on the shelf and marked as hers", () => {
  for (const name of HER_ACTIVITIES) assert.ok(ACTIVITIES.find((a) => a.name === name)?.hers, name);
  assert.equal(ACTIVITIES.filter((a) => a.hers).length, HER_ACTIVITIES.length);
});

test("the coach sees activities by group, with hers, leg load and impact marked", () => {
  const text = activitiesText();
  assert.match(text, /What she does, in her own words: Zone 2 bike, Bike commute, Swim, Dance, Yoga, Walk, Bike \(other\), Spin class, Hike, Rowing machine, Tabata, CrossFit, Climbing, "just to name a few"/);
  assert.match(text, /- studio: .*Dance \[hers\] \(impact\).*Yoga \[hers\]/);
  assert.match(text, /Tabata \[hers\] \(hard on legs\) \(impact\)/);
  assert.match(text, /Spin class \[hers\] \(hard on legs\)/);
});

test("the care shelf leads with her PT plan's daily routine, once each", () => {
  const { items, routines } = careShelf();
  const names = items.map((i) => i.name);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length, "left/right pairs fold into one item");
  const item = (n: string) => items.find((i) => i.name === n);
  assert.equal(item("Quad sets")?.area, "knee");
  assert.equal(item("Banded terminal knee extensions")?.dose, "2 × 12");
  assert.equal(item("Table slides")?.area, "shoulder");
  assert.equal(item("Resisted Clamshell")?.area, "hip");
  assert.equal(item("Seated inward-press isometrics")?.area, "ankle", "the next ankle step, if it stays settled");
  assert.match(item("Seated short-foot exercise")?.note ?? "", /without curling the toes/);
  assert.equal(item("Seated short-foot exercise")?.dose, "2 × 8, hold 5 seconds");
  assert.equal(item("Short-Foot Exercise"), undefined, "the old standing drill gave way to the seated one");
  assert.deepEqual(routines.map((r) => r.name), ["Daily PT", "Knee PT circuit", "Ankle routine", "Shoulder routine"]);
  assert.equal(routines[0].items.length, 8, "the eight-item daily checklist");
  assert.deepEqual(routines.find((r) => r.name === "Ankle routine")?.items, ["Seated short-foot exercise", "Toe yoga", "Unloaded ankle pumps"]);
  assert.ok(careNames().includes("Daily PT") && careNames().includes("Seated short-foot exercise"));
  assert.match(careText(), /- Knee PT circuit: Quad sets, Banded terminal knee extensions/);
});

test("her Spear changes, 2026-12-20: on the shelf, with how often", () => {
  const { items } = careShelf();
  const item = (n: string) => items.find((i) => i.name === n);
  assert.equal(item("Banded Foot Turn-In")?.dose, "3 × 15 reps, once or twice a day");
  assert.equal(item("Banded Foot Turn-In")?.area, "ankle");
  assert.equal(item("Heel Raises — Down on the Right")?.dose, "3 × 12 reps");
  assert.match(item("Heel Raises — Down on the Right")?.note ?? "", /down on the right over 3 to 5 seconds, on flat floor/);
  assert.equal(item("Side-Lying Hip Lifts")?.dose, "3 × 10 each side, three days a week");
  assert.equal(item("Resisted Clamshell")?.dose, "3 × 12 reps", "the others as they were");
});

test("nothing on hold or waiting on the ankle exam is on the shelf", () => {
  const names = careNames();
  for (const gone of ["Run warm-up", "Run cool-down", "Standing Heel Raise", "Single-Leg Calf Raise", "Seated Calf Raise", "Banded Foot Adduction / Inversion", "Low-Intensity A-Skip", "Walk-to-Jog Build-Up", "Ankle CARs", "Banded Ankle Distraction", "Single-Leg Balance"]) {
    assert.ok(!names.includes(gone), gone);
  }
  // With running back, its routines come back.
  const noRunHold = careShelf(SHEET_HOLDS.filter((h) => h.label !== "Running")).routines.map((r) => r.name);
  assert.ok(noRunHold.includes("Run warm-up") && noRunHold.includes("Run cool-down"));
});

test("held activities are marked for the coach", () => {
  assert.match(activitiesText(), /Tabata \[hers\] \(hard on legs\) \(impact\) \(on hold\)/);
  assert.match(activitiesText(), /Swim \[hers\](?! \(on hold\))/);
});
