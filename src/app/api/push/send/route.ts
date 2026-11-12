import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { pendingRuns } from "@/lib/analytics";
import { getOrCreateDailyBrief } from "@/lib/brief";
import { supabase } from "@/lib/supabase";
import { isSessionLog, type LogRow } from "@/lib/types";
import { sendPushToAll, type PushPayload } from "@/lib/push";
import { ATHLETE_TZ, todayISO } from "@/lib/day";
import { getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import { nextWorkout, type ScheduleMove } from "@/lib/schedule";
import { pendingStairChecks } from "@/lib/restart";
import { sessionModeOf } from "@/lib/log-view";
import { composeMorningPush } from "@/lib/morning-push";

// Daily morning push. Triggered by Vercel Cron (see vercel.json). Composes the
// notification from any due stairs check, the coach's brief (or, when the coach
// can't be reached, the plan's next workout) and any pending run-scoring
// reminder, then fans it out to every stored subscription. A coach failure
// never stops the push: it used to, silently, from 2026-09-27.
//
// Auth: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. We also accept
// the app passcode (?key= or bearer) so the send can be triggered/tested by hand.

function authorize(req: NextRequest): boolean {
  const header = req.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  const queryToken = req.nextUrl.searchParams.get("key") ?? "";
  const cronSecret = process.env.CRON_SECRET;
  const passcode = process.env.APP_PASSCODE;
  if (cronSecret && token === cronSecret) return true;
  if (passcode && (token === passcode || queryToken === passcode)) return true;
  return false;
}

export async function GET(req: NextRequest) {
  if (!authorize(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // ?test=1 → a quick confirmation push (no brief generation), for the
    // "Test" button in the opt-in control.
    if (req.nextUrl.searchParams.get("test") === "1") {
      // A test isn't the morning push: it doesn't stamp "last arrived".
      const result = await sendPushToAll(
        {
          title: "Volt · test",
          body: "Test push. This is where the morning one lands.",
          url: "/",
          tag: "test",
        },
        { recordSuccess: false },
      );
      return NextResponse.json({ test: true, ...result });
    }

    const db = supabase();
    // The same logs Today reads (/api/logs), so the push and the app name the
    // same next workout even after a long gap. The checks keep their own windows.
    const logsRes = await db
      .from("hrl_logs")
      .select("*")
      .order("logged_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500);
    const logs = (logsRes.data ?? []) as LogRow[];

    const today = todayISO();
    const pending = pendingRuns(logs);

    // The coach's brief, when the model answers. Its failure is logged and the
    // push goes on without it.
    let brief: string | null = null;
    let coachError: string | null = null;
    try {
      brief = (await getOrCreateDailyBrief()).content?.trim() || null;
    } catch (e) {
      coachError = e instanceof Error ? e.message : String(e);
      console.error("[push/send] brief failed; sending the computed push", coachError);
    }

    // The plan's own call, computed without the model.
    const [{ config }, sessions, movesRes] = await Promise.all([
      getActivePlanConfig(),
      getResolvedProgram(),
      db.from("hrl_schedule_moves").select("*"),
    ]);
    const moves = (movesRes.data ?? []) as ScheduleMove[];
    const next = nextWorkout({ logs, sessions, config, moves, today, now: new Date(), zone: ATHLETE_TZ });
    const minutes = config.schedule.targetMinutes ? config.schedule.targetMinutes.join("–") : String(next.minutes);
    // Only full sessions feed the decision, so only they ask the stairs question.
    const fullOnly = logs.filter((r) => !isSessionLog(r) || sessionModeOf(r.data) === "full");
    const stairs = pendingStairChecks(fullOnly, today, 4, config).sort((a, b) => b.date.localeCompare(a.date))[0];

    const composed = composeMorningPush({
      today,
      brief,
      next: { label: next.label, date: next.date, minutes },
      stairs: stairs ? { date: stairs.date, label: sessions[stairs.sessionKey as keyof typeof sessions]?.label ?? stairs.sessionKey } : null,
      run: pending.length ? { dist: pending[0].dist || "" } : null,
    });
    const payload: PushPayload = {
      title: composed.title,
      body: composed.body,
      url: "/",
      tag: "morning-brief",
    };

    // ?dry=1 → build the payload but don't send (for inspecting content).
    if (req.nextUrl.searchParams.get("dry") === "1") {
      return NextResponse.json({ dryRun: true, payload, pending: pending.length, coachError });
    }

    const result = await sendPushToAll(payload);
    return NextResponse.json({ ...result, payload, coachError });
  } catch (e) {
    return errorResponse(e);
  }
}
