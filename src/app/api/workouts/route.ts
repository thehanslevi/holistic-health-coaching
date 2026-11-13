import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { daysAgoISO } from "@/lib/day";
import { storedActivity } from "@/lib/analytics";

// Watch workouts with no log behind them (walks, rides, swims, watch-only
// strength) for the weekly review — so "other activity" isn't silently lost.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const since = new URL(req.url).searchParams.get("since") ?? daysAgoISO(70);
    const { data, error } = await supabase()
      .from("hrl_workouts")
      .select("uuid, type, started_at, duration_s, distance_mi, source, local_date, status, log_id, activity:raw->>activity, raw_type:raw->>type")
      .is("log_id", null)
      .neq("status", "dismissed")
      .gte("started_at", `${since}T00:00:00Z`)
      .order("started_at", { ascending: true });
    if (error) throw new Error(error.message);
    const ny = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    return NextResponse.json(
      (data ?? []).map((w) => ({
        key: w.uuid as string,
        date: (w.local_date as string | null) ?? ny(w.started_at as string),
        type: w.type as string,
        minutes: Math.round(((w.duration_s as number) ?? 0) / 60),
        distanceMi: (w.distance_mi as number | null) ?? null,
        source: (w.source as string | null) ?? "healthkit",
        // What the Watch called it ("Yoga", "Core training"); older rows only
        // have the coarse type.
        activity: storedActivity(w as { activity?: string | null; source?: string | null; raw_type?: string | null }),
        startedAt: w.started_at as string,
      })),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
