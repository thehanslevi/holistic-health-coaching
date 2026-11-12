// Nights under 2h read as "not tracked", never as short nights. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readHealthRow, sleepUntracked, trackedSleep } from "./sleep.ts";
import { suggestReadiness } from "./analytics.ts";
import type { HealthRow } from "./types.ts";

const row = (date: string, sleep: number | string | null, hrv: number | null = 40): HealthRow => ({
  date,
  sleep_hours: sleep as number | null,
  steps: 8000,
  resting_hr: 60,
  hrv,
  active_energy: 400,
  source: "healthkit",
  updated_at: `${date}T12:00:00Z`,
});

test("under 2h is untracked; 2h and up is a night; blank stays blank", () => {
  assert.equal(trackedSleep(0.54), null);
  assert.equal(trackedSleep("0.13"), null);
  assert.equal(trackedSleep(2), 2);
  assert.equal(trackedSleep("3.04"), 3.04);
  assert.equal(trackedSleep(null), null);
  assert.equal(sleepUntracked(0.54), true);
  assert.equal(sleepUntracked(null), false); // missing isn't "untracked", it's missing
  assert.equal(sleepUntracked(7.2), false);
});

test("a health row with an untracked night reads as missing, flagged; others pass through", () => {
  const r = readHealthRow(row("2026-11-11", "0.54"));
  assert.equal(r.sleep_hours, null);
  assert.equal(r.sleep_untracked, true);
  assert.equal(r.hrv, 40); // the rest of the day is untouched
  const ok = row("2026-11-10", 7.13);
  assert.equal(readHealthRow(ok), ok);
});

test("the readiness hint doesn't call an untracked night a short one", () => {
  const health = [row("2026-11-12", 8.4), readHealthRow(row("2026-11-11", 0.54)), row("2026-11-10", 7.1)];
  const s = suggestReadiness(health, "2026-11-12");
  assert.ok(!s || !s.reasons.some((r) => /sleep/.test(r)));
});

test("...and doesn't reach past it to quote an older short night as last night", () => {
  const health = [row("2026-11-12", 8.4), readHealthRow(row("2026-11-11", 0.3)), row("2026-11-10", 4.2)];
  const s = suggestReadiness(health, "2026-11-12");
  assert.ok(!s || !s.reasons.some((r) => /sleep 4\.2h/.test(r)));
});

test("a real short night (over 2h) still counts", () => {
  const health = [row("2026-11-12", 8.4), row("2026-11-11", 3.04)];
  const s = suggestReadiness(health, "2026-11-12");
  assert.ok(s?.reasons.some((r) => /sleep 3\.04h/.test(r)));
});
