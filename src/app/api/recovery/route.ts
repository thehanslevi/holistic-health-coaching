import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { todayISO } from "@/lib/day";

const FIELDS = [
  "fueled",
  "post_run_protocol",
  "vipassana",
  "sleep_quality",
  "post_training_fuel",
  "protein_floor",
  "note",
  "care",
] as const;

/** Daily PT ticks: a short list of exercise keys, or null for none. */
const careOf = (v: unknown): string[] | null | undefined =>
  v === null
    ? null
    : Array.isArray(v) && v.length <= 24 && v.every((k) => typeof k === "string" && /^[a-z0-9_]{1,40}$/.test(k))
      ? [...new Set(v as string[])]
      : undefined;

export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const { searchParams } = new URL(req.url);
    const since = searchParams.get("since");
    let q = supabase()
      .from("hrl_recovery")
      .select("*")
      .order("date", { ascending: false })
      .limit(60);
    if (since) q = q.gte("date", since);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}

// Partial upsert by date — only provided fields are written.
export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const date = (body?.date as string) || todayISO();
    const row: Record<string, unknown> = { date, updated_at: new Date().toISOString() };
    for (const f of FIELDS) if (body?.[f] !== undefined) row[f] = f === "care" ? careOf(body[f]) : body[f];
    if (body?.care !== undefined && row.care === undefined) return NextResponse.json({ error: "care must be a list of exercise keys" }, { status: 400 });
    const { data, error } = await supabase()
      .from("hrl_recovery")
      .upsert(row, { onConflict: "date" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e) {
    return errorResponse(e);
  }
}
