import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { applyLadderStepToActivePlan, applyWeightToActivePlan, revertProgramChange } from "@/lib/program-server";
import { planConfigOf } from "@/lib/plan";

// She confirms the suggested next step. Three shapes:
//   { action: "apply_step", step_key, reason }  → add that ONE ladder step
//   { action: "undo", change_id, reason }       → reduce: back to the last dose
//   { action: "acknowledge", verdict, reason }  → repeat / hold, nothing to apply
// Every confirmation is written to the decision journal, so the coach (and the
// weekly review) can see what was decided and why.
export async function POST(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const action = String(body?.action ?? "");
    const reason = String(body?.reason ?? "").slice(0, 600);
    const db = supabase();
    let decision = "";

    if (action === "apply_step") {
      const { data: plan } = await db.from("hrl_phases").select("config, phase_number").eq("status", "active").maybeSingle();
      const config = planConfigOf(plan?.config ?? null, plan?.phase_number as number | undefined);
      const step = config.progression.ladder.find((s) => s.key === body?.step_key);
      if (!step) return NextResponse.json({ error: "That step isn't in the active plan." }, { status: 400 });
      const res = await applyLadderStepToActivePlan(step, `Confirmed in the app. ${reason}`);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      decision = `Progress: ${step.offer}`;
    } else if (action === "apply_weight") {
      const exerciseId = String(body?.exercise_id ?? "");
      const toTarget = String(body?.to_target ?? "").slice(0, 60);
      if (!exerciseId || !toTarget) return NextResponse.json({ error: "exercise_id and to_target required" }, { status: 400 });
      const res = await applyWeightToActivePlan(exerciseId, toTarget, `Confirmed in the app. ${reason}`);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      decision = res.summary;
    } else if (action === "undo") {
      const res = await revertProgramChange(String(body?.change_id ?? ""));
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      decision = `Reduce: ${res.summary}`;
    } else if (action === "acknowledge") {
      const verdict = String(body?.verdict ?? "repeat");
      decision = `${verdict.charAt(0).toUpperCase()}${verdict.slice(1)} at the current dose`;
    } else {
      return NextResponse.json({ error: "unknown action" }, { status: 400 });
    }

    await db.from("hrl_decisions").insert({
      decision,
      rationale: `${reason} (confirmed by her in the app)`,
      review_trigger: "The next full session's next-morning check.",
    });
    return NextResponse.json({ ok: true, decision });
  } catch (e) {
    return errorResponse(e);
  }
}
