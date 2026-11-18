import { NextRequest, NextResponse, after } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { afterLogSaved } from "@/lib/plan-rewrite";
import { supabase } from "@/lib/supabase";
import type { LogRow } from "@/lib/types";

// A saved log can set off a rewrite of the rest of the week (the coached plan),
// which runs after the response and needs the time.
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const { searchParams } = new URL(req.url);
    const since = searchParams.get("since");
    const kind = searchParams.get("kind");

    let query = supabase()
      .from("hrl_logs")
      .select("*")
      .order("logged_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500);
    if (since) query = query.gte("logged_at", since);
    if (kind) query = query.eq("kind", kind);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const body = await req.json();
    const { logged_at, kind, session_key, data } = body ?? {};
    if (!logged_at || !kind || !data) {
      return NextResponse.json(
        { error: "logged_at, kind, and data are required" },
        { status: 400 },
      );
    }
    // The phone repeats a save that got no answer (src/lib/save-log.ts). If the
    // first try did land, hand back that row instead of logging the workout
    // twice. Two tries arriving in the same instant could still both insert;
    // the phone only sends the second after the first has been given up on.
    const clientId = typeof data.clientId === "string" && data.clientId ? data.clientId : null;
    if (clientId) {
      const { data: existing, error: findError } = await supabase()
        .from("hrl_logs")
        .select("*")
        .eq("data->>clientId", clientId)
        .order("created_at", { ascending: true })
        .limit(1);
      if (findError) throw new Error(findError.message);
      if (existing?.length) return NextResponse.json(existing[0], { status: 200 });
    }
    const { data: row, error } = await supabase()
      .from("hrl_logs")
      .insert({ logged_at, kind, session_key: session_key ?? null, data })
      .select()
      .single();
    if (error) throw new Error(error.message);
    // The coached plan: link this to its planned session and rewrite the rest
    // of the week. After the response, so the save never waits on the coach.
    after(() => afterLogSaved(row as LogRow));
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
