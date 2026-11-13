import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import type { RunLogData } from "@/lib/types";

// Watch/HealthKit workouts from the native shell. Idempotent on HealthKit UUID.
//
// Runs log themselves: a `running` workout becomes a run log (distance, time,
// date) with the ankle fields empty — so the next-morning check still asks,
// which is the one thing she should have to type. Everything else (strength,
// walks, rides) is stored as "detected" for a confirm surface: the logger can't
// know which rotation session a strength workout was, and a walk isn't a run.

type Incoming = {
  uuid: string;
  type: string;
  local_date?: string;
  start: string;
  end: string;
  duration_s: number;
  distance_mi?: number;
  avg_hr?: number;
  energy_kcal?: number;
  /** The Watch's own name for the workout ("Yoga", "Core training"). */
  activity?: string;
};

function mmss(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Fallback only — the shell sends local_date. New York is her home zone.
function localDateOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const list = (Array.isArray(body?.workouts) ? body.workouts : []) as Incoming[];
    if (!list.length) return NextResponse.json({ ok: true, seen: 0, logged: 0 });

    const db = supabase();
    const uuids = list.map((w) => w.uuid).filter(Boolean);
    // A failed lookup must not read as "nothing stored": runs in the window
    // would get a second log, and a rename pass would name nothing yet succeed.
    const { data: existing, error: lookupError } = await db.from("hrl_workouts").select("uuid, raw, local_date").in("uuid", uuids);
    if (lookupError) throw new Error(lookupError.message);
    const known = new Set((existing ?? []).map((r) => r.uuid as string));

    // A workout already stored can come back with more to say: the app now
    // sends the Watch's activity name, and older rows were filed as "other"
    // with no name. Fill that in (and a missing local date); nothing else.
    let named = 0;
    let unnamed = 0;
    for (const row of existing ?? []) {
      const w = list.find((x) => x.uuid === row.uuid);
      if (!w) continue;
      const raw = (row.raw ?? {}) as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      if (w.activity && raw.activity !== w.activity) patch.raw = { ...raw, activity: w.activity };
      if (!row.local_date && w.local_date && /^\d{4}-\d{2}-\d{2}$/.test(w.local_date)) patch.local_date = w.local_date;
      if (Object.keys(patch).length) {
        const { error } = await db.from("hrl_workouts").update(patch).eq("uuid", row.uuid as string);
        if (error) unnamed++;
        else named++;
      }
    }

    let logged = 0;
    let inserted = 0;
    // The app's one-time re-send of older workouts only fills in names; it
    // never inserts (and never logs a run) for anything not already stored.
    const renameOnly = body?.rename_only === true;
    // The app marks its one-time pass done on any 2xx; if a patch failed, say
    // so, and it tries again on the next open (the patches are idempotent).
    if (renameOnly && unnamed) {
      return NextResponse.json({ ok: false, named, failed: unnamed }, { status: 500 });
    }
    for (const w of renameOnly ? [] : list) {
      if (!w.uuid || known.has(w.uuid) || !w.start || !w.end) continue;
      const date = w.local_date && /^\d{4}-\d{2}-\d{2}$/.test(w.local_date) ? w.local_date : localDateOf(w.start);
      let logId: string | null = null;
      let status: "detected" | "logged" = "detected";

      if (w.type === "running" && (w.distance_mi ?? 0) > 0.25) {
        // Don't double-log a run she already typed in: link to a typed run that
        // day that no other workout claims yet. A second run the same day is a
        // second run — it gets its own log.
        const { data: sameDay } = await db
          .from("hrl_logs")
          .select("id, data")
          .eq("kind", "run")
          .eq("logged_at", date);
        const { data: claimed } = await db
          .from("hrl_workouts")
          .select("log_id")
          .in("log_id", (sameDay ?? []).map((r) => r.id as string));
        const taken = new Set((claimed ?? []).map((r) => r.log_id as string));
        const typed = (sameDay ?? []).find(
          (r) => !taken.has(r.id as string) && !(r.data as { source_workout?: string }).source_workout,
        );
        if (typed) {
          logId = typed.id as string;
          status = "logged";
        } else {
          const data: RunLogData = {
            type: "run",
            date,
            run_date: date,
            run_dist: String(w.distance_mi),
            run_time: mmss(w.duration_s),
            run_knee_end: "",
            run_ankle: "",
            run_am_knee: "",
            run_am_ankle: "",
            run_notes: `From Apple Watch${w.avg_hr ? ` · avg HR ${w.avg_hr}` : ""}`,
            run_type: null,
            source_workout: w.uuid,
            source: "healthkit",
          };
          const { data: row } = await db
            .from("hrl_logs")
            .insert({ logged_at: date, kind: "run", session_key: null, data })
            .select("id")
            .single();
          if (row?.id) {
            logId = row.id as string;
            status = "logged";
            logged++;
          }
        }
      }

      const { error } = await db.from("hrl_workouts").insert({
        uuid: w.uuid,
        type: w.type,
        started_at: w.start,
        ended_at: w.end,
        duration_s: Math.round(w.duration_s || 0),
        distance_mi: w.distance_mi ?? null,
        avg_hr: w.avg_hr ?? null,
        energy_kcal: w.energy_kcal ?? null,
        status,
        log_id: logId,
        raw: w,
        source: "healthkit",
        local_date: date,
      });
      if (!error) inserted++;
    }
    return NextResponse.json({ ok: true, seen: list.length, new: inserted, logged, named });
  } catch (e) {
    return errorResponse(e);
  }
}
