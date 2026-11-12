// The server runs in UTC; Hannah doesn't. The morning push computes the next
// workout on the server, so it passes her zone. Run: npm test
process.env.TZ = "UTC"; // this file runs in its own process
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextWorkout } from "./schedule.ts";
import { resolveProgram } from "./program-resolve.ts";
import { planConfigOf } from "./plan.ts";
import type { LogRow } from "./types.ts";

const sessions = resolveProgram(null);
const config = { ...planConfigOf(null, 6), sequence: ["A", "B"], fullSession: "A" } as ReturnType<typeof planConfigOf>;
// Tuesday 11-10, saved 9:10pm Eastern (02:10Z Wednesday), 50 minutes long.
const tuesdayEvening = {
  id: "a1",
  kind: "session",
  logged_at: "2026-11-10",
  created_at: "2026-11-11T02:10:00Z",
  data: { sessionKey: "A", mode: "full", durationMin: 50, sets: {} },
} as unknown as LogRow;
const args = { logs: [tuesdayEvening], sessions, config, today: "2026-11-12", now: new Date("2026-11-12T12:00:00Z") };

test("on a UTC server, the athlete's zone keeps the 48h window on the right day", () => {
  assert.equal(nextWorkout({ ...args, zone: "America/New_York" }).date, "2026-11-12");
});

test("without the zone, UTC rolls it to the next day (why the push passes it)", () => {
  assert.equal(nextWorkout(args).date, "2026-11-13");
});
