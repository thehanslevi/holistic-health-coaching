import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { putBack } from "@/lib/plan-store";

// "Put it back": undo one change a rewrite made. The session the plan had
// returns; the coach's version steps aside (both stay on record).
export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json().catch(() => null);
    const rewriteId = typeof body?.rewriteId === "string" ? body.rewriteId : "";
    const index = Number.isInteger(body?.index) ? (body.index as number) : -1;
    if (!rewriteId || index < 0) return NextResponse.json({ error: "rewriteId and index are required" }, { status: 400 });
    const res = await putBack(rewriteId, index);
    return NextResponse.json(res, { status: res.ok ? 200 : 409 });
  } catch (e) {
    return errorResponse(e);
  }
}
