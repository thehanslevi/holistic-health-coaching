import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  executeImport,
  planImport,
  type ExistingLog,
  type ExistingWorkout,
  type ImportSink,
  type ParsedWorkout,
} from "@/lib/hae-import";

// Health Auto Export import. The browser parses the file (routes and metrics
// never leave the phone) and sends only workout summary rows here.
//
// POST { workouts, dryRun: true }            → the preview: what each row would do
// POST { workouts, dryRun: false, exclude }  → import (rows she unticked excluded)
//
// The plan is recomputed server-side against the live database on every call,
// so a stale preview can't create duplicates: an already-stored key is skipped
// at insert time too (hrl_workouts.uuid is the primary key).
export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const workouts = (Array.isArray(body?.workouts) ? body.workouts : []) as ParsedWorkout[];
    if (!workouts.length) return NextResponse.json({ error: "No workouts to import." }, { status: 400 });
    if (workouts.length > 2000) return NextResponse.json({ error: "Too many rows in one import (2000 max)." }, { status: 400 });
    const db = supabase();

    const dates = workouts.map((w) => w.localDate).sort();
    const pad = (d: string, n: number) => {
      const x = new Date(`${d}T12:00:00Z`);
      x.setUTCDate(x.getUTCDate() + n);
      return x.toISOString().slice(0, 10);
    };
    const from = pad(dates[0], -2);
    const to = pad(dates[dates.length - 1], 2);

    const [wRes, keyRes, logRes] = await Promise.all([
      db.from("hrl_workouts").select("uuid, type, started_at, duration_s, log_id").gte("started_at", `${from}T00:00:00Z`).lte("started_at", `${to}T23:59:59Z`),
      db.from("hrl_workouts").select("uuid, type, started_at, duration_s, log_id").in("uuid", [...new Set(workouts.flatMap((w) => [w.key, w.sourceId].filter(Boolean) as string[]))]),
      db.from("hrl_logs").select("id, logged_at, kind, session_key, data").gte("logged_at", from).lte("logged_at", to),
    ]);
    const existingWorkouts = [...(wRes.data ?? []), ...(keyRes.data ?? [])] as ExistingWorkout[];
    const linkedLogIds = new Set(existingWorkouts.map((w) => w.log_id).filter(Boolean));
    const logs: ExistingLog[] = (logRes.data ?? []).map((l) => {
      const d = l.data as Record<string, unknown>;
      return {
        id: l.id as string,
        logged_at: l.logged_at as string,
        kind: l.kind as ExistingLog["kind"],
        sessionKey: (l.session_key as string | null) ?? null,
        label: (d.sessionLabel as string | undefined) ?? (l.session_key as string | undefined),
        runMiles: l.kind === "run" && Number(d.run_dist) > 0 ? Number(d.run_dist) : null,
        linked: linkedLogIds.has(l.id) || !!d.source_workout || !!d.linkedWorkout,
      };
    });

    const plan = planImport(workouts, { workouts: existingWorkouts, logs });
    if (body?.dryRun !== false) return NextResponse.json({ plan });

    const sink: ImportSink = {
      async insertWorkout(w) {
        const { error } = await db.from("hrl_workouts").insert(w);
        if (!error) return true;
        if (error.code === "23505") return false; // already stored: idempotent
        throw new Error(error.message);
      },
      async insertLog(row) {
        const { data, error } = await db.from("hrl_logs").insert({ ...row, session_key: null }).select("id").single();
        if (error) throw new Error(error.message);
        return (data?.id as string) ?? null;
      },
      async linkLog(logId, linked) {
        // Merge the watch facts beside the log. Sets and weights are untouched.
        const { data: cur } = await db.from("hrl_logs").select("data").eq("id", logId).single();
        const data = { ...(cur?.data as object), linkedWorkout: linked };
        const { error } = await db.from("hrl_logs").update({ data }).eq("id", logId);
        if (error) throw new Error(error.message);
      },
      async linkWorkout(key, logId) {
        await db.from("hrl_workouts").update({ status: "logged", log_id: logId }).eq("uuid", key);
      },
    };
    const exclude = new Set<string>(Array.isArray(body?.exclude) ? body.exclude : []);
    const result = await executeImport(plan, sink, exclude);
    return NextResponse.json({ plan, result });
  } catch (e) {
    return errorResponse(e);
  }
}
