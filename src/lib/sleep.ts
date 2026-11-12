// A night with under 2 hours of recorded sleep is "not tracked", not a short
// night. Health keeps scraps when the Watch wasn't worn (a nap, phone-detected
// fragments): 0.13h, 0.30h, 0.54h nights were being read as real nights by the
// brief, Today's readiness hint and the insights. Hannah's call, 2026-11-12.
//
// Stored values stay exactly as Health recorded them (the CSV export is the
// record). Every place that reads sleep for meaning goes through here, so an
// untracked night reads as missing, never as zero and never as a short night.

export const MIN_TRACKED_SLEEP_HOURS = 2;

/** Health recorded something, but too little to be a night. */
export function sleepUntracked(v: unknown): boolean {
  if (v === null || v === undefined || v === "") return false;
  const n = Number(v);
  return Number.isFinite(n) && n < MIN_TRACKED_SLEEP_HOURS;
}

/** The night's sleep in hours, or null when missing or untracked. */
export function trackedSleep(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < MIN_TRACKED_SLEEP_HOURS) return null;
  return n;
}

/** A health row as the app reads it: an untracked night becomes missing, flagged. */
export function readHealthRow<T extends { sleep_hours?: unknown }>(row: T): T & { sleep_untracked?: boolean } {
  if (!sleepUntracked(row.sleep_hours)) return row;
  return { ...row, sleep_hours: null, sleep_untracked: true };
}
