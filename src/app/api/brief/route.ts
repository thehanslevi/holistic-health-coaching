import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { getOrCreateDailyBrief } from "@/lib/brief";
import { SupabaseConfigError, supabase } from "@/lib/supabase";
import { coachFailureReason } from "@/lib/morning-push";

// The coach's morning brief. Cached per (date, readiness) — see lib/brief.ts.
// ?refresh=1 forces regeneration, mirroring /api/review.
//
// When the model can't be reached, answer 503 with the reason in plain words
// and the date of the last brief that did get written, so Today can say the
// coach is offline and since when instead of pointing at the check-in.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const refresh = new URL(req.url).searchParams.get("refresh") === "1";
    const { content, cached, inputs } = await getOrCreateDailyBrief(refresh);
    return NextResponse.json({ content, cached, inputs });
  } catch (e) {
    if (e instanceof SupabaseConfigError) return errorResponse(e);
    console.error("[brief] coach unavailable", e instanceof Error ? e.message : e);
    let lastBrief: string | null = null;
    try {
      const { data } = await supabase()
        .from("hrl_briefs")
        .select("brief_date")
        .eq("kind", "daily")
        .order("brief_date", { ascending: false })
        .limit(1);
      lastBrief = (data?.[0]?.brief_date as string | undefined) ?? null;
    } catch {
      /* the reason alone still helps */
    }
    return NextResponse.json(
      { error: "coach_offline", reason: coachFailureReason(e), lastBrief },
      { status: 503 },
    );
  }
}
