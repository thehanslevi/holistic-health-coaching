// Run: npm test
//
// The two shelves beside the lift library: activities, and care.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVITIES, activitiesText, careNames, careShelf, careText } from "./activities.ts";
import { XTRAIN_MODALITIES } from "./program.ts";

test("every type the cross-training logger offers is an activity, under the same name", () => {
  for (const m of XTRAIN_MODALITIES) assert.ok(ACTIVITIES.some((a) => a.name === m), m);
  assert.ok(ACTIVITIES.length > XTRAIN_MODALITIES.length * 3);
  assert.equal(new Set(ACTIVITIES.map((a) => a.name.toLowerCase())).size, ACTIVITIES.length, "no activity listed twice");
});

test("the coach sees activities by group, with leg load and impact marked", () => {
  const text = activitiesText();
  assert.match(text, /- studio: .*Dance \(impact\).*Yoga/);
  assert.match(text, /Spin class \(hard on legs\)/);
});

test("the care shelf holds the ankle work, the knee PT and the run routines, once each", () => {
  const { items, routines } = careShelf();
  const names = items.map((i) => i.name);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length, "left/right pairs fold into one item");
  const area = (n: string) => items.find((i) => i.name === n)?.area;
  assert.equal(area("Ankle CARs"), "ankle");
  assert.equal(area("Resisted TKE"), "knee");
  assert.equal(area("Left quad set (towel)"), "knee");
  assert.equal(area("Resisted Clamshell"), "hip");
  assert.equal(area("Standing March"), "run prep");
  assert.deepEqual(routines.map((r) => r.name), ["Run warm-up", "Run cool-down", "Knee PT circuit", "Ankle routine"]);
  assert.equal(routines[0].items.length, 8);
  assert.ok(careNames().includes("Run warm-up") && careNames().includes("Short-Foot Exercise"));
  assert.match(careText(), /- Knee PT circuit: Dynamic Hamstring Sweep, Resisted Clamshell, Standing Heel Raise, Resisted TKE/);
});
