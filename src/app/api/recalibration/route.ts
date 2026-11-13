import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { buildRecalibration } from "@/lib/recalibration";
import { supabase } from "@/lib/supabase";

// Workstream #5 — the monthly recalibration checklist: profile notes not
// confirmed in a while. Read-only; each item is confirmed or resolved through
// the profile endpoint.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const recal = await buildRecalibration(supabase());
    return NextResponse.json(recal);
  } catch (e) {
    return errorResponse(e);
  }
}
