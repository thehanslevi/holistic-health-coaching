// How a health sync becomes rows in hrl_health, without losing anything.
//
// What went wrong (found 2026-11-12): syncs arrive as several days at once and
// were written in one batch upsert. A batch upsert names the UNION of every
// row's columns and writes null wherever a row lacks one. The native shell's
// 7-day window catches the edge day's resting-HR sample, so every sync carried
// one day with only resting HR, and that day's sleep, HRV, steps and energy
// were blanked. 31 days (2026-08-25 → 10-31) ended up holding only resting HR.
//
// Two rules now:
//  1. A field is only ever written with a real value. Rows are grouped by their
//     exact column set, so no batch names a column a row doesn't carry.
//  2. The native shell reads HealthKit directly, so once it has written a day
//     it owns that day. Health Auto Export and the Shortcut still fill that
//     day's gaps; they don't overwrite sleep, HRV or resting HR there. Steps
//     and active energy only grow through a day, so a larger value from them
//     replaces a smaller one (an early-morning fill can't freeze the day).
//
// Pure: incoming values + what's stored → the batches to upsert.

export const HEALTH_FIELDS = ["sleep_hours", "steps", "resting_hr", "hrv", "active_energy"] as const;
export type HealthField = (typeof HEALTH_FIELDS)[number];

/** The source name the native shell posts under. */
export const SHELL_SOURCE = "healthkit";

/** Totals that only grow through a day: the larger value is the more complete. */
const CUMULATIVE = new Set<HealthField>(["steps", "active_energy"]);

export type IncomingDay = { date: string } & Partial<Record<HealthField, number | null>>;
export type StoredDay = { date: string; source: string | null } & Partial<Record<HealthField, number | string | null>>;

const present = (v: unknown): boolean => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));

/**
 * The upserts to run, as batches whose rows all name exactly the same columns.
 * A day with nothing to write (no values, or only values the shell already
 * owns) produces no row at all.
 */
export function planHealthWrites(
  incoming: IncomingDay[],
  stored: StoredDay[],
  source: string,
  now: string,
): Record<string, unknown>[][] {
  const storedByDate = new Map(stored.map((r) => [r.date, r]));
  const rows: Record<string, unknown>[] = [];
  for (const day of incoming) {
    const prior = storedByDate.get(day.date);
    // Another source arriving on a day the shell has written: gaps only.
    const gapsOnly = source !== SHELL_SOURCE && prior?.source === SHELL_SOURCE;
    const row: Record<string, unknown> = { date: day.date };
    let fields = 0;
    for (const f of HEALTH_FIELDS) {
      const v = day[f];
      if (!present(v)) continue;
      if (gapsOnly && present(prior?.[f])) {
        if (!CUMULATIVE.has(f) || Number(v) <= Number(prior?.[f])) continue;
      }
      row[f] = v;
      fields++;
    }
    if (!fields) continue;
    // Filling the shell's gaps leaves the day credited to the shell.
    if (!gapsOnly) row.source = source;
    row.updated_at = now;
    rows.push(row);
  }

  const batches = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const shape = Object.keys(row).sort().join(",");
    const batch = batches.get(shape);
    if (batch) batch.push(row);
    else batches.set(shape, [row]);
  }
  return [...batches.values()];
}
