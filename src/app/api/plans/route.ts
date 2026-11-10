import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { draftOf, duplicatePlan, type PlanRow } from "@/lib/program-server";

// GET → every plan, as the editor needs it (structure + rules), active first.
// POST { from, name, focus? } → duplicate a plan into a new inactive one.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const { data, error } = await supabase().from("hrl_phases").select("*").order("phase_number", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as PlanRow[];
    rows.sort((a, b) => (a.status === "active" ? -1 : b.status === "active" ? 1 : b.phase_number - a.phase_number));
    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        phase_number: r.phase_number,
        status: r.status,
        started_on: r.started_on,
        ended_on: r.ended_on,
        activated_on: r.activated_on,
        edited: r.program_snapshot != null || r.config != null,
        draft: draftOf(r),
      })),
    );
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const from = String(body?.from ?? "");
    const name = String(body?.name ?? "").trim();
    if (!from || !name) return NextResponse.json({ error: "from and name are required" }, { status: 400 });
    const plan = await duplicatePlan(from, name, body?.focus ? String(body.focus) : null);
    return NextResponse.json({ id: plan.id, draft: draftOf(plan) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
