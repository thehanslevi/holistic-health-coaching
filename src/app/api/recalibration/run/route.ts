import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth";
import { sendPushToAll } from "@/lib/push";
import { buildRecalibration, profileCheckBody } from "@/lib/recalibration";
import { supabase } from "@/lib/supabase";

// Workstream #5 — the monthly trigger. Runs on a Vercel Cron (1st of the month):
// finds profile notes she hasn't confirmed in a while and, if there are any,
// pushes a single reminder to check them. Nothing stale sends nothing, rather
// than a hollow "all good" ping.
//
// Auth mirrors the other cron routes: Vercel Cron bearer (CRON_SECRET) or the
// app passcode.
function authorize(req: NextRequest): boolean {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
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
    const recal = await buildRecalibration(supabase());

    const dry = req.nextUrl.searchParams.get("dry") === "1";
    const body = profileCheckBody(recal.count);
    let pushed = false;
    if (body && !dry) {
      await sendPushToAll({
        title: "Monthly recalibration",
        body,
        url: "/?tab=progress",
      });
      pushed = true;
    }

    return NextResponse.json({ ok: true, count: recal.count, pushed, recal });
  } catch (e) {
    return errorResponse(e);
  }
}
