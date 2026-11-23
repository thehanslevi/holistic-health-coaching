import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { todayISO } from "@/lib/day";
import { getActivePlanConfig } from "@/lib/program-server";
import { markMissed, reconcilePlan } from "@/lib/plan-store";
import { dayWord, rewriteAfter } from "@/lib/plan-rewrite";
import { addDaysISO } from "@/lib/week-plan";

// The morning run (Vercel Cron, before the 7 am push): yesterday's planned
// sessions with nothing logged and no Watch workout are marked missed, and the
// rest of the week is rewritten around them. A Watch workout with no log
// counts as done.
//
// Auth: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; the app
// passcode (?key= or bearer) also works, to run it by hand.
export const maxDuration = 300;

function authorize(req: NextRequest): boolean {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const queryToken = req.nextUrl.searchParams.get("key") ?? "";
  const cronSecret = process.env.CRON_SECRET;
  const passcode = process.env.APP_PASSCODE;
  return (!!cronSecret && token === cronSecret) || (!!passcode && (token === passcode || queryToken === passcode));
}

export async function GET(req: NextRequest) {
  if (!authorize(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const yesterday = addDaysISO(todayISO(), -1);
    const { config } = await getActivePlanConfig();
    // First what her record already shows (late logs, Watch workouts), then
    // what's missed, then the strength order. None of it calls the model.
    await reconcilePlan(todayISO(), config.week?.countsAs);
    const missed = await markMissed(yesterday, config.week?.countsAs);
    await reconcilePlan(todayISO(), config.week?.countsAs);
    if (!missed.length) return NextResponse.json({ yesterday, missed: [] });
    // API spend rules (2026-11-18): a missed easy session is marked, not
    // rewritten around; a missed key or strength session moves the week.
    if (!missed.some((s) => s.key || s.discipline === "strength")) {
      return NextResponse.json({ yesterday, missed: missed.map((s) => s.id), outcome: { status: "skipped", why: "Only easy sessions missed." } });
    }
    const titles = missed.map((s) => `${s.title}${s.minutes ? ` (${s.minutes} min)` : ""}`).join(" and ");
    const outcome = await rewriteAfter({
      trigger: "missed",
      ref: missed.map((s) => s.id).join(","),
      date: yesterday,
      what: `Nothing was logged for ${titles} planned on ${dayWord(yesterday)}, and the Watch has nothing for it either, so it didn't happen.`,
    });
    return NextResponse.json({ yesterday, missed: missed.map((s) => s.id), outcome });
  } catch (e) {
    return errorResponse(e);
  }
}
