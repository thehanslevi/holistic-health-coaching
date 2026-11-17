import { ApiError } from "@/lib/client";
import type { LogRow } from "@/lib/types";

// Saving a workout from a phone. The save used to be one fetch with no time
// limit: when the phone's connection stalled (the app back from a locked
// screen, a dead socket), the button sat on "Saving…" for as long as iOS let
// it (2026-11-16, Full Body A). Now each try has a time limit, a stalled or
// failed try is repeated once, and then the screen says it didn't save.
//
// Repeating is safe because every save carries a clientId and the server
// returns the row it already has for that id instead of inserting a second.

/** How long each try may take. Two tries: 25 seconds at worst. */
export const SAVE_TIMEOUTS_MS = [10_000, 15_000];

/** Shown when no try got an answer. Copy: Claude's draft. */
export const SAVE_FAILED_MESSAGE = "That didn't save. What you entered is still here. Try again.";

export function newSaveId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export type SaveLogBody = {
  logged_at: string;
  kind: string;
  session_key?: string | null;
  /** Must carry clientId: the same id on every try for the same log. */
  data: object & { clientId: string };
};

export async function saveLog(
  body: SaveLogBody,
  opts: {
    fetchImpl?: typeof fetch;
    timeouts?: number[];
    /** Called before each try after the first. */
    onRetry?: () => void;
  } = {},
): Promise<LogRow> {
  const doFetch = opts.fetchImpl ?? fetch;
  const timeouts = opts.timeouts ?? SAVE_TIMEOUTS_MS;
  const payload = JSON.stringify(body);
  let last: unknown = null;

  for (let i = 0; i < timeouts.length; i++) {
    if (i > 0) opts.onRetry?.();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeouts[i]);
    try {
      const res = await doFetch("/api/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: ctrl.signal,
      });
      if (!res.ok) {
        let message = `Request failed (${res.status})`;
        try {
          const b = await res.json();
          if (b?.error) message = b.error;
        } catch {
          /* non-JSON error body */
        }
        throw new ApiError(res.status, message);
      }
      // Reading the body is inside the time limit too.
      return (await res.json()) as LogRow;
    } catch (e) {
      // The server understood and refused: trying again won't change that.
      if (e instanceof ApiError && e.status < 500) throw e;
      last = e;
    } finally {
      clearTimeout(timer);
    }
  }
  if (last instanceof ApiError) throw last;
  throw new Error(SAVE_FAILED_MESSAGE);
}
