import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { savePlan } from "@/lib/program-server";
import type { PlanDraft } from "@/lib/plan";

// PUT { draft, dryRun?, rationale? } → preview (dryRun) or save a plan edit.
// The preview is the same diff the save records, so what she reads is what
// gets applied. Saving never touches any workout log.
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const draft = body?.draft as PlanDraft | undefined;
    if (!draft || typeof draft !== "object") return NextResponse.json({ error: "draft required" }, { status: 400 });
    const res = await savePlan(id, draft, { dryRun: body?.dryRun === true, rationale: body?.rationale });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({ changes: res.changes, applied: body?.dryRun !== true && res.changes.length > 0 });
  } catch (e) {
    return errorResponse(e);
  }
}
