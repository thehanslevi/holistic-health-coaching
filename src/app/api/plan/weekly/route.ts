import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { writeNextWeek } from "@/lib/plan-rewrite";
import { copyWeekForward } from "@/lib/plan-store";
import { todayISO } from "@/lib/day";

// Sunday evening (Vercel Cron): write next week's days from the block and how
// this week went. Auth: CRON_SECRET bearer, or the app passcode to run it by hand.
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
    const outcome = await writeNextWeek();
    // Without the coach (budget or API), next week is this week copied
    // forward at the block's targets, so the plan never runs out.
    const copied = outcome.status === "applied" ? null : await copyWeekForward(todayISO());
    return NextResponse.json({ outcome, copied });
  } catch (e) {
    return errorResponse(e);
  }
}
