import { isStrengthLog } from "@/lib/schedule";
import { isWatchOnlyStrength } from "@/lib/format";
import { watchKind } from "@/lib/analytics";
import { isXtrainLog, type LogRow } from "@/lib/types";
import type { Decision } from "@/lib/decision";

// Coming back after a break from lifting (review 3.3 + 7.1, Hannah's pick:
// the quiet direction). After RETURN_AFTER_DAYS with no strength session from
// any source (Volt log, Watch-only strength log, or a Watch strength workout),
// Today names the gap in the next-workout card's corner, the coach's brief
// opens with it once, and no step up is offered for that first session back.
// Step-downs, holds and the stairs rule are untouched.
//
// Pure; dates are her local calendar dates (ISO).

export const RETURN_AFTER_DAYS = 7;

export type ReturnState = {
  /** Date of the last strength session from any source, or null if none ever. */
  lastDate: string | null;
  /** Whole days from lastDate to today. */
  days: number | null;
  /** At least RETURN_AFTER_DAYS since the last strength session. False when
   *  there's never been one: the plan's first-time path covers that. */
  returning: boolean;
};

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

export function lastStrengthDate(input: {
  logs: LogRow[];
  watch?: { date: string; type: string; activity?: string | null }[];
  today: string;
}): string | null {
  const dates = [
    ...input.logs
      .filter((r) => isStrengthLog(r) || (isXtrainLog(r) && isWatchOnlyStrength(r.data)))
      .map((r) => r.logged_at),
    ...(input.watch ?? []).filter((w) => watchKind(w) === "strength").map((w) => w.date),
  ].filter((d) => d && d <= input.today);
  return dates.length ? dates.sort().at(-1)! : null;
}

export function returnState(input: Parameters<typeof lastStrengthDate>[0]): ReturnState {
  const lastDate = lastStrengthDate(input);
  if (!lastDate) return { lastDate: null, days: null, returning: false };
  const days = dayDiff(lastDate, input.today);
  return { lastDate, days, returning: days >= RETURN_AFTER_DAYS };
}

/** "Oct 15" */
export function shortDay(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The first session back offers no step up. A step down, a hold or a plain
 *  repeat passes through unchanged. */
export function returnDecision<D extends Pick<Decision, "verdict" | "reason" | "change">>(d: D, state: ReturnState): D {
  if (!state.returning || !state.lastDate) return d;
  const stepUp =
    (d.change?.kind === "weight" && d.change.direction === "up") || d.change?.kind === "ladder";
  if (!stepUp) return d;
  return {
    ...d,
    verdict: "repeat",
    reason: `First lift since ${shortDay(state.lastDate)}: same weights, no step up this time.`,
    change: null,
  };
}
