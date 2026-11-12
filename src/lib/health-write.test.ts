// A health sync must never blank a value it didn't carry. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { planHealthWrites, type IncomingDay, type StoredDay } from "./health-write.ts";

const NOW = "2026-11-12T16:00:00.000Z";

/** What a batch upsert actually writes: every column any row names, null where a row lacks it. */
function applyLikePostgrest(stored: Map<string, Record<string, unknown>>, batches: Record<string, unknown>[][]) {
  for (const batch of batches) {
    const columns = [...new Set(batch.flatMap((r) => Object.keys(r)))];
    for (const row of batch) {
      const prev = stored.get(row.date as string) ?? {};
      const next: Record<string, unknown> = { ...prev };
      for (const c of columns) next[c] = c in row ? row[c] : null;
      stored.set(row.date as string, next);
    }
  }
  return stored;
}

test("the 10-30 case: an edge day carrying only resting HR leaves that day's sleep, HRV and steps alone", () => {
  const stored = new Map<string, Record<string, unknown>>([
    ["2026-10-30", { date: "2026-10-30", source: "healthkit", sleep_hours: 7.1, hrv: 41, resting_hr: 64, steps: 12000, active_energy: 600 }],
  ]);
  // A 7-day sync: six full days plus the edge day with only its resting-HR sample.
  const incoming: IncomingDay[] = [
    { date: "2026-10-30", resting_hr: 65 },
    { date: "2026-10-31", sleep_hours: 6.9, hrv: 38, resting_hr: 63, steps: 9000, active_energy: 500 },
    { date: "2026-11-01", sleep_hours: 10.03, hrv: 34.1, resting_hr: 65, steps: 14435, active_energy: 548 },
  ];
  const batches = planHealthWrites(incoming, [{ date: "2026-10-30", source: "healthkit", sleep_hours: 7.1, hrv: 41, resting_hr: 64, steps: 12000, active_energy: 600 }], "healthkit", NOW);
  const after = applyLikePostgrest(stored, batches);
  assert.deepEqual(
    { ...after.get("2026-10-30"), updated_at: undefined },
    { date: "2026-10-30", source: "healthkit", sleep_hours: 7.1, hrv: 41, resting_hr: 65, steps: 12000, active_energy: 600, updated_at: undefined },
  );
  assert.equal(after.get("2026-11-01")?.sleep_hours, 10.03);
});

test("every batch names exactly the columns its rows carry", () => {
  const incoming: IncomingDay[] = [
    { date: "2026-11-01", resting_hr: 60 },
    { date: "2026-11-02", sleep_hours: 7, hrv: 40 },
    { date: "2026-11-03", resting_hr: 61 },
    { date: "2026-11-04", sleep_hours: 6, hrv: 39, steps: 8000 },
  ];
  const batches = planHealthWrites(incoming, [], "healthkit", NOW);
  for (const batch of batches) {
    const shapes = new Set(batch.map((r) => Object.keys(r).sort().join(",")));
    assert.equal(shapes.size, 1);
  }
  assert.equal(batches.flat().length, 4);
});

test("blank, null and NaN values are never written", () => {
  const batches = planHealthWrites([{ date: "2026-11-05", sleep_hours: null, hrv: Number.NaN, steps: 4000 }], [], "health-auto-export", NOW);
  assert.deepEqual(Object.keys(batches[0][0]).sort(), ["date", "source", "steps", "updated_at"]);
});

test("a day with nothing to write produces no row", () => {
  assert.deepEqual(planHealthWrites([{ date: "2026-11-05" }], [], "healthkit", NOW), []);
});

const shellDay: StoredDay = { date: "2026-11-11", source: "healthkit", sleep_hours: "0.54", hrv: "41.2", resting_hr: 70, steps: 18119, active_energy: null };

test("Health Auto Export fills the shell's gaps but doesn't overwrite what the shell wrote", () => {
  const batches = planHealthWrites(
    [{ date: "2026-11-11", sleep_hours: 6.2, hrv: 40, resting_hr: 71, steps: 18000, active_energy: 850 }],
    [shellDay],
    "health-auto-export",
    NOW,
  );
  assert.equal(batches.length, 1);
  const row = batches[0][0];
  assert.deepEqual(Object.keys(row).sort(), ["active_energy", "date", "updated_at"]);
  assert.equal(row.active_energy, 850);
  assert.equal("source" in row, false); // the day stays credited to the shell
});

test("Health Auto Export with nothing new for a shell day writes nothing", () => {
  assert.deepEqual(
    planHealthWrites([{ date: "2026-11-11", sleep_hours: 6.2, resting_hr: 71 }], [shellDay], "health-auto-export", NOW),
    [],
  );
});

test("the shell overwrites what Health Auto Export wrote, and takes the day", () => {
  const batches = planHealthWrites(
    [{ date: "2026-11-09", sleep_hours: 6.96, hrv: 39.1 }],
    [{ date: "2026-11-09", source: "health-auto-export", sleep_hours: "7.4", hrv: "37" }],
    "healthkit",
    NOW,
  );
  assert.equal(batches[0][0].sleep_hours, 6.96);
  assert.equal(batches[0][0].source, "healthkit");
});

test("between other sources, the latest real value wins", () => {
  const batches = planHealthWrites(
    [{ date: "2026-08-01", steps: 9000 }],
    [{ date: "2026-08-01", source: "shortcut", steps: 8000 }],
    "health-auto-export",
    NOW,
  );
  assert.equal(batches[0][0].steps, 9000);
  assert.equal(batches[0][0].source, "health-auto-export");
});

test("on a shell day, a larger step or energy total replaces an earlier, smaller one", () => {
  // Health Auto Export filled energy at 01:00 (20 kcal); its 18:00 post has the full day.
  const batches = planHealthWrites(
    [{ date: "2026-11-11", active_energy: 820, steps: 17000 }],
    [{ ...shellDay, active_energy: 20 }],
    "health-auto-export",
    NOW,
  );
  const row = batches[0][0];
  assert.equal(row.active_energy, 820);
  assert.equal("steps" in row, false); // 17000 < the shell's 18119
  assert.equal("source" in row, false);
});

test("on a shell day, a larger sleep value from another source does not replace the shell's", () => {
  assert.deepEqual(
    planHealthWrites([{ date: "2026-11-11", sleep_hours: 7.5 }], [shellDay], "health-auto-export", NOW),
    [],
  );
});

