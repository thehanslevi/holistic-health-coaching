import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { runCoach, type CoachRun } from "@/lib/coach-run";
import { COACH_REVIEW_TOOLS } from "@/lib/coach-tools";
import { todayISO } from "@/lib/day";
import { buildLibrary, libraryText } from "@/lib/library";
import { sessionModeOf } from "@/lib/log-view";
import { getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import { isStrengthLog } from "@/lib/schedule";
import { supabase } from "@/lib/supabase";
import { isSessionLog, type LogRow, type SessionLogData } from "@/lib/types";
import {
  WEEK_DRAFT_SCHEMA,
  checkWeek,
  problemsText,
  weekPrompt,
  type CheckContext,
  type Hold,
  type LiftFacts,
  type Problem,
  type WeekDraft,
} from "@/lib/week-plan";

// The coach writes the plan; the check decides whether she sees it.
//
// Same coach, model and read tools as the brief and the program review, plus
// one tool: submit_week. Every submission is checked (src/lib/week-plan.ts) and
// a plan with problems goes straight back to the coach with the list, inside
// the same run. This module reads her data and writes nothing: saving an
// accepted plan is the caller's job.

export type WeekResult = {
  /** The last plan that passed the check, or null if none did. */
  accepted: WeekDraft | null;
  /** The last plan handed in, passed or not. */
  last: WeekDraft | null;
  /** What was wrong with `last` (empty when it was accepted). */
  problems: Problem[];
  /** How many times the coach handed a plan in. */
  attempts: number;
  /** The coach's few sentences to her about the plan. */
  note: string;
  ctx: CheckContext;
  run: CoachRun;
};

export function holdsText(holds: Hold[]): string {
  if (!holds.length) return "HER SHEET, ON HOLD: nothing.";
  return ["HER SHEET, ON HOLD (the check refuses a plan that includes any of these):", ...holds.map((h) => `- ${h.label}: ${h.reason}`)].join("\n");
}

export async function writeWeek(input: { from: string; to: string; holds: Hold[]; maxNewLifts?: number }): Promise<WeekResult> {
  const db = supabase();
  const today = todayISO();
  const [sessions, { config }, logsRes, phaseRes] = await Promise.all([
    getResolvedProgram(),
    getActivePlanConfig(),
    db.from("hrl_logs").select("id, logged_at, kind, session_key, data, created_at").order("logged_at", { ascending: true }),
    db.from("hrl_phases").select("started_on, activated_on").eq("status", "active").maybeSingle(),
  ]);
  if (logsRes.error) throw new Error(logsRes.error.message);
  const logs = (logsRes.data ?? []) as LogRow[];

  const library = buildLibrary({ logs, sessions, rotation: config.sequence });
  const facts: Record<string, LiftFacts> = Object.fromEntries(
    library.map((e) => [
      e.id,
      { name: e.name, region: e.region, loadType: e.loadType, increment: e.increment, planTarget: e.plan?.target ?? null, lastWeightLb: e.lastWeightLb },
    ]),
  );

  const since = ((phaseRes.data?.activated_on as string | null | undefined) ?? (phaseRes.data?.started_on as string | undefined) ?? "").slice(0, 10);
  const rotation = new Set<string>(config.sequence);
  const latestFull = logs
    .filter((r) => isSessionLog(r) && rotation.has((r.data as SessionLogData).sessionKey) && sessionModeOf(r.data as SessionLogData) === "full" && (!since || r.logged_at >= since))
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at))[0];
  const stairs = latestFull ? ((latestFull.data as SessionLogData).stairsNextAm ?? null) : null;
  const lastStrength = logs.filter(isStrengthLog).map((r) => r.logged_at).sort().pop() ?? null;

  const ctx: CheckContext = {
    from: input.from,
    to: input.to,
    holds: input.holds,
    minDaysBetweenStrength: Math.max(1, Math.ceil(config.schedule.minHoursBetween / 24)),
    lastStrengthDate: lastStrength,
    stairsOk: stairs === "same" || stairs === "steadier",
    library: facts,
    maxNewLifts: input.maxNewLifts ?? 2,
  };

  let accepted: WeekDraft | null = null;
  let last: WeekDraft | null = null;
  let problems: Problem[] = [];
  let attempts = 0;
  const submitWeek = betaTool({
    name: "submit_week",
    description:
      "Hand in the plan for the dates asked for. It is checked against her sheet at once. Returns 'Accepted', or the list of problems to fix before you submit again.",
    inputSchema: WEEK_DRAFT_SCHEMA,
    run: async (args) => {
      attempts += 1;
      last = args as unknown as WeekDraft;
      problems = checkWeek(last, ctx);
      if (!problems.length) {
        accepted = last;
        return "Accepted. Now reply to her.";
      }
      return `Not accepted. Fix these and submit again:\n${problemsText(problems)}`;
    },
  });

  const run = await runCoach({
    tools: [...COACH_REVIEW_TOOLS, submitWeek],
    // Per request, thinking and the plan together. Above ~21,000 the SDK
    // refuses a non-streaming request outright.
    maxTokens: 20000,
    prompt: weekPrompt({ from: input.from, to: input.to, today, minDays: ctx.minDaysBetweenStrength, maxNew: ctx.maxNewLifts, stairsOk: ctx.stairsOk }),
    extraContext: [holdsText(input.holds), libraryText(library)].join("\n\n"),
  });

  return { accepted, last, problems: accepted === last ? [] : problems, attempts, note: run.text, ctx, run };
}
