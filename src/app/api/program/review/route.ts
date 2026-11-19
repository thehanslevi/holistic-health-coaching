import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import type { Violation } from "@/lib/brief-guard";
import { SONNET, runCoach, type CoachRun } from "@/lib/coach-run";
import { budgetAllows } from "@/lib/api-usage";
import { COACH_REVIEW_TOOLS } from "@/lib/coach-tools";
import { getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import {
  buildReviewPrompt,
  cacheMatches,
  countRotationSessions,
  firstWeeksLine,
  formatPlanForReview,
  guardReview,
  pickBetter,
  retryPrompt,
  type ProgramReviewInputs,
} from "@/lib/program-review";
import { supabase } from "@/lib/supabase";
import type { LogRow } from "@/lib/types";
import { todayISO } from "@/lib/day";

// The coach reads before it writes, and a retry can follow a guarded draft:
// two full runs with lookups can pass the platform default.
export const maxDuration = 300;

// Coach-driven PROGRAM DESIGN review: the live plan against this phase and her
// long-term goals, structural changes only (add / swap / drop / cut back), never
// load. Same coach, model and tools as the brief and weekly review.
// Cached per day in hrl_briefs (kind=program_review) for the plan as it stood:
// editing or undoing the plan, or switching plans, invalidates it. ?refresh=1
// regenerates.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;

  try {
    const db = supabase();
    const today = todayISO();
    const refresh = new URL(req.url).searchParams.get("refresh") === "1";

    const { data: phase } = await db
      .from("hrl_phases")
      .select("id, name, focus, activated_on, started_on")
      .eq("status", "active")
      .maybeSingle();
    const phaseId = (phase?.id as string | undefined) ?? null;
    const planMeta = [phase?.name, phase?.focus, phase?.started_on, phase?.activated_on].map((v) => (v as string | null | undefined) ?? "").join("|");

    // Undo marks rows reverted instead of adding one, so the newest LIVE row is
    // what names the plan's current state.
    let changeId: string | null = null;
    if (phaseId) {
      const { data } = await db
        .from("hrl_program_changes")
        .select("id")
        .eq("phase_id", phaseId)
        .is("reverted_at", null)
        .order("created_at", { ascending: false })
        .limit(1);
      changeId = (data?.[0]?.id as string | undefined) ?? null;
    }

    if (!refresh) {
      const { data } = await db
        .from("hrl_briefs")
        .select("content, inputs")
        .eq("brief_date", today)
        .eq("kind", "program_review")
        .maybeSingle();
      if (data?.content && cacheMatches(data.inputs, phaseId, changeId, planMeta)) {
        return NextResponse.json({ content: data.content, cached: true });
      }
    }

    const startedOn = ((phase?.activated_on as string | null | undefined) ?? (phase?.started_on as string | undefined) ?? today).slice(0, 10);
    const [sessions, { name, config }, logsRes] = await Promise.all([
      getResolvedProgram(),
      getActivePlanConfig(),
      db
        .from("hrl_logs")
        .select("id, logged_at, kind, session_key, data, created_at")
        .eq("kind", "session")
        .gte("logged_at", startedOn),
    ]);
    if (logsRes.error) throw new Error(logsRes.error.message);
    const rotationLogged = countRotationSessions((logsRes.data ?? []) as LogRow[], config, startedOn);

    const extraContext = formatPlanForReview({
      name,
      focus: (phase?.focus as string | null | undefined) ?? null,
      startedOn,
      sessions,
      config,
      rotationLogged,
    });
    const prompt = buildReviewPrompt(config, firstWeeksLine({ today, startedOn, rotationLogged, config }));
    if (!(await budgetAllows("optional"))) return NextResponse.json({ error: "This month's API budget is used up; the program review waits until next month." }, { status: 429 });
    const run = (p: string) => runCoach({ tools: COACH_REVIEW_TOOLS, maxTokens: 16000, prompt: p, extraContext, effort: "medium", surface: "program_review", model: SONNET });

    // Guard before anything is saved, like the brief: one retry with the
    // violations named; a second miss keeps the better draft, violations stored.
    const first = await run(prompt);
    const firstViolations = guardReview(first.text);
    let kept: { run: CoachRun; text: string; violations: Violation[] } = {
      run: first,
      text: first.text,
      violations: firstViolations,
    };
    // An empty first draft (tools or thinking used up the turn) gets the retry too.
    if (firstViolations.length || !first.text) {
      try {
        const second = await run(retryPrompt(prompt, first.text, firstViolations));
        kept = pickBetter(kept, { run: second, text: second.text, violations: guardReview(second.text) });
      } catch (e) {
        // A failed retry shouldn't cost her the draft she already waited for.
        console.error("[program-review] retry failed", e instanceof Error ? e.message : e);
      }
    }

    const content = kept.text;
    if (content) {
      const inputs: ProgramReviewInputs = {
        generated_at: kept.run.generated_at,
        model: kept.run.model,
        phase_id: phaseId,
        change_id: changeId,
        plan_meta: planMeta,
        context: kept.run.context,
        lookups: kept.run.lookups,
        guard: {
          first_draft_violations: firstViolations,
          retried: firstViolations.length > 0 || !first.text,
          final_violations: kept.violations,
        },
      };
      const { error } = await db
        .from("hrl_briefs")
        .upsert(
          { brief_date: today, kind: "program_review", readiness: null, content, inputs },
          { onConflict: "brief_date,kind" },
        );
      // She still gets the review she waited for; it just isn't cached.
      if (error) console.error("[program-review] cache write failed", error.message);
    }
    if (!content) return NextResponse.json({ error: "The coach didn't finish a review." }, { status: 502 });
    return NextResponse.json({ content, cached: false });
  } catch (e) {
    return errorResponse(e);
  }
}
