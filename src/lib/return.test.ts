// Run: npm test
//
// Back after a break (review 3.3 + 7.1, quiet direction, 2026-11-13).

import { test } from "node:test";
import assert from "node:assert/strict";
import { returnDecision, returnState } from "./return.ts";
import type { LogRow } from "./types.ts";

const session = (date: string, key = "A") =>
  ({ id: `s-${date}`, logged_at: date, kind: "session", session_key: key, created_at: `${date}T18:00:00Z`, data: { date, sessionKey: key, exercises: [] } }) as unknown as LogRow;
const run = (date: string) =>
  ({ id: `r-${date}`, logged_at: date, kind: "run", session_key: null, created_at: `${date}T18:00:00Z`, data: { date } }) as unknown as LogRow;

test("a Watch strength workout counts as the last lift", () => {
  const s = returnState({
    logs: [session("2026-09-08"), run("2026-11-04")],
    watch: [{ date: "2026-10-15", type: "strength", activity: "Strength" }, { date: "2026-11-12", type: "other", activity: "Yoga" }],
    today: "2026-11-13",
  });
  assert.deepEqual(s, { lastDate: "2026-10-15", days: 29, returning: true });
});

test("under 7 days is not a return; no strength ever is not a return", () => {
  assert.equal(returnState({ logs: [session("2026-11-07")], today: "2026-11-13" }).returning, false);
  assert.equal(returnState({ logs: [session("2026-11-06")], today: "2026-11-13" }).returning, true);
  assert.deepEqual(returnState({ logs: [run("2026-11-12")], today: "2026-11-13" }), { lastDate: null, days: null, returning: false });
});

test("the first session back offers no step up; a step down passes", () => {
  const back = returnState({ logs: [session("2026-10-01")], today: "2026-11-13" });
  const up = {
    verdict: "progress" as const,
    reason: "Leg press earned 185.",
    change: { kind: "weight" as const, exerciseId: "lp", name: "Leg press", direction: "up" as const, fromLb: 175, toLb: 185, toTarget: "185" },
  };
  const held = returnDecision(up, back);
  assert.equal(held.verdict, "repeat");
  assert.equal(held.change, null);
  assert.match(held.reason, /^First lift since Oct 1: same weights, no step up this time\.$/);
  const down = { ...up, verdict: "reduce" as const, change: { ...up.change, direction: "down" as const, toLb: 165 } };
  assert.equal(returnDecision(down, back), down);
  const notBack = returnState({ logs: [session("2026-11-11")], today: "2026-11-13" });
  assert.equal(returnDecision(up, notBack), up);
});
