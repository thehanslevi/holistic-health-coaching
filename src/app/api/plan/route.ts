import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { todayISO } from "@/lib/day";
import { readPlan } from "@/lib/plan-store";
import { addDaysISO, mondayOfISO } from "@/lib/week-plan";

// The coached plan for the app: the block, its sessions from `from` to `to`
// (default: last week through next week), what recent rewrites replaced, and
// the rewrites themselves.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const monday = mondayOfISO(todayISO());
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const from = req.nextUrl.searchParams.get("from") ?? addDaysISO(monday, -7);
    const to = req.nextUrl.searchParams.get("to") ?? addDaysISO(monday, 13);
    if (!iso.test(from) || !iso.test(to)) return NextResponse.json({ error: "from and to are YYYY-MM-DD" }, { status: 400 });
    return NextResponse.json(await readPlan(from, to));
  } catch (e) {
    return errorResponse(e);
  }
}
