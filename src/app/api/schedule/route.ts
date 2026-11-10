import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { daysAgoISO, todayISO } from "@/lib/day";

// GET → recent "Move it" notes. POST { to_date, from_date?, session_key } →
// move the next workout. Append-only: the next workout is computed, so a move
// can't leave a second one behind (see lib/schedule.ts).
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const { data, error } = await supabase()
      .from("hrl_schedule_moves")
      .select("*")
      .gte("created_at", `${daysAgoISO(30)}T00:00:00Z`)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? []);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const to = String(body?.to_date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return NextResponse.json({ error: "to_date (YYYY-MM-DD) required" }, { status: 400 });
    if (to < todayISO()) return NextResponse.json({ error: "Can't move a workout into the past." }, { status: 400 });
    const db = supabase();
    const { data: plan } = await db.from("hrl_phases").select("id").eq("status", "active").maybeSingle();
    const { data, error } = await db
      .from("hrl_schedule_moves")
      .insert({
        plan_id: (plan?.id as string | undefined) ?? null,
        session_key: String(body?.session_key ?? "R1"),
        from_date: /^\d{4}-\d{2}-\d{2}$/.test(String(body?.from_date)) ? body.from_date : null,
        to_date: to,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json(data, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
