import type { SupabaseClient } from "@supabase/supabase-js";
import { freshness, localTodayISO } from "@/lib/freshness";
import type { ProfileEntry } from "@/lib/types";

// Workstream #5 — the monthly recalibration, now profile-only.
//
// Once a month the app asks her to re-confirm living profile facts she hasn't
// touched in a while, so the coach never reasons from something that stopped
// being true. Lift targets aren't part of it: the active plan's own rules move
// those, through the decision on Today that she confirms.

export const PROFILE_STALE_DAYS = 45; // an active fact unconfirmed this long is worth re-checking

export type StaleProfileItem = {
  id: string;
  kind: string;
  text: string;
  age_days: number;
};

export type Recalibration = {
  generated_at: string;
  stale_profile: StaleProfileItem[];
  /** Profile notes needing a look — 0 means nothing to re-confirm this month. */
  count: number;
};

/** Push copy for the monthly check; null when there's nothing to re-confirm. */
export function profileCheckBody(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? `1 profile note hasn't been confirmed in ${PROFILE_STALE_DAYS} days. Check it's still true.`
    : `${n} profile notes haven't been confirmed in ${PROFILE_STALE_DAYS} days. Check they're still true.`;
}

/** Assemble the monthly checklist from live data. Pure read; writes nothing. */
export async function buildRecalibration(db: SupabaseClient): Promise<Recalibration> {
  const today = localTodayISO();

  const { data } = await db
    .from("hrl_profile")
    .select("*")
    .eq("status", "active")
    .order("updated_at", { ascending: true });

  const stale_profile: StaleProfileItem[] = [];
  for (const e of (data ?? []) as ProfileEntry[]) {
    const { ageDays } = freshness(e.updated_at.slice(0, 10), PROFILE_STALE_DAYS, today);
    if (ageDays != null && ageDays >= PROFILE_STALE_DAYS) {
      stale_profile.push({ id: e.id, kind: e.kind, text: e.text, age_days: ageDays });
    }
  }

  return { generated_at: today, stale_profile, count: stale_profile.length };
}
