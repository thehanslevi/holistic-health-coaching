import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { pendingRuns } from "@/lib/analytics";
import { readPlan } from "@/lib/plan-store";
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
// notification from any due stairs check, today's sessions from the coached
// plan (or the rotation's next workout when there's no plan) and any pending
// run-scoring reminder, then fans it out to every stored subscription. No model
// call: the coach's morning brief was removed on 2026-11-18 (her call: "absurd
// cost", "not worth it").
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

    // Today's sessions from the coached plan, when there is one. With a plan,
    // the rotation never speaks: a rest day or a day before the plan starts
    // names no workout.
    const todayPlan = await readPlan(today, today);
    const planToday = todayPlan.sessions.filter((s) => s.status === "planned" && s.discipline !== "rest");

    // The plan's own call, computed without the model.
    const [{ config }, sessions, movesRes] = await Promise.all([
      getActivePlanConfig(),
      getResolvedProgram(),
      db.from("hrl_schedule_moves").select("*"),
    ]);
    const moves = (movesRes.data ?? []) as ScheduleMove[];
    const next = nextWorkout({ logs, sessions, config, moves, today, now: new Date(), zone: ATHLETE_TZ });
    const rotationMinutes = config.schedule.targetMinutes ? config.schedule.targetMinutes.join("–") : String(next.minutes);
    // Only full sessions feed the decision, so only they ask the stairs question.
    const fullOnly = logs.filter((r) => !isSessionLog(r) || sessionModeOf(r.data) === "full");
    const stairs = pendingStairChecks(fullOnly, today, 4, config).sort((a, b) => b.date.localeCompare(a.date))[0];

    const composed = composeMorningPush({
      today,
      brief: null,
      next: todayPlan.block
        ? planToday.length
          ? { label: planToday.map((s) => s.title).join(" + "), date: today, minutes: String(planToday.reduce((m, s) => m + (s.minutes ?? 0), 0)) }
          : null
        : { label: next.label, date: next.date, minutes: rotationMinutes },
      stairs: stairs ? { date: stairs.date, label: sessions[stairs.sessionKey as keyof typeof sessions]?.label ?? stairs.sessionKey } : null,
      run: pending.length ? { dist: pending[0].dist || "" } : null,
    });
    const payload: PushPayload = {
      title: composed.title,
      body: composed.body,
      url: "/",
      tag: "morning",
    };

    // ?dry=1 → build the payload but don't send (for inspecting content).
    if (req.nextUrl.searchParams.get("dry") === "1") {
      return NextResponse.json({ dryRun: true, payload, pending: pending.length });
    }

    const result = await sendPushToAll(payload);
    return NextResponse.json({ ...result, payload });
  } catch (e) {
    return errorResponse(e);
  }
}
