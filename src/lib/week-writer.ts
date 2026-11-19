import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { ACTIVITIES, HER_ACTIVITIES, activitiesText, careNames, careShelf, careText } from "@/lib/activities";
import { HAIKU, SONNET, runCoach, type CoachRun } from "@/lib/coach-run";
import { COACH_REVIEW_TOOLS } from "@/lib/coach-tools";
import { daysAgoISO, todayISO } from "@/lib/day";
import { buildLibrary, libraryText } from "@/lib/library";
import { sessionModeOf } from "@/lib/log-view";
import { getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import { isStrengthLog } from "@/lib/schedule";
import { supabase } from "@/lib/supabase";
import { activityText, runsText, type WatchWorkout } from "@/lib/training-history";
import { isSessionLog, isXtrainLog, type LogRow, type SessionLogData } from "@/lib/types";
import type { PlanSession } from "@/lib/plan-view";
import {
  BLOCK_DRAFT_SCHEMA,
  WEEK_DRAFT_SCHEMA,
  checkBlock,
  checkWeek,
  mondayOfISO,
  problemsText,
  rewritePrompt,
  weekPrompt,
  weekText,
  type BlockDraft,
  type CheckContext,
  type Hold,
  type LiftFacts,
  type Problem,
  type WeekDraft,
} from "@/lib/week-plan";

// The coach designs the block and writes the days; the check decides whether
// she sees them.
//
// Same coach, model and read tools as the brief and the program review, plus
// two tools: submit_block and submit_week. Every submission is checked
// (src/lib/week-plan.ts) and one with problems goes straight back to the coach
// with the list, inside the same run. This module reads her data and writes
// nothing: saving what was accepted is the caller's job.

export type WeekResult = {
  block: BlockDraft | null;
  /** The last days that passed the check, or null if none did. */
  accepted: WeekDraft | null;
  /** The last days handed in, passed or not. */
  last: WeekDraft | null;
  /** What was wrong with the last thing handed in (empty when it was accepted). */
  problems: Problem[];
  /** How many times the coach handed in a block, and days. */
  attempts: { block: number; week: number };
  /** Every list of problems the check sent back, in order. */
  sentBack: string[];
  /** The coach's few sentences to her about the plan. */
  note: string;
  ctx: CheckContext;
  run: CoachRun;
};

// DRAFT holds, taken from her profile's knee constraint and the current plan's
// own design notes. They belong in her sheet, where she can change them; they
// live here until that exists. Running came off this list on 2026-11-18, by
// her decision. (Moved from scripts/week-dry-run.ts so the app's rewrites use
// the same list.)
export const SHEET_HOLDS: Hold[] = [
  { label: "The stair stepper", pattern: "stair.?(stepper|master|climber|mill)", reason: "out while ordinary stair descent still feels shaky" },
  { label: "Loaded step-downs", pattern: "step.?downs?", reason: "out while ordinary stair descent still feels shaky" },
  { label: "Single-leg pressing", pattern: "single.?leg (leg )?press", reason: "the current plan keeps leg pressing on both legs for the left quad" },
  { label: "Overhead pressing", pattern: "overhead press|\\bohp\\b|shoulder press|military press", reason: "the current plan has no overhead pressing while the shoulder is a question" },
];

export function holdsText(holds: Hold[]): string {
  if (!holds.length) return "HER SHEET, ON HOLD: nothing.";
  return ["HER SHEET, ON HOLD (the check refuses a plan that includes any of these):", ...holds.map((h) => `- ${h.label}: ${h.reason}`)].join("\n");
}

type Loaded = { ctx: CheckContext; extra: string };

/** Her data, the check's context, and the coach's reading, for a first plan or a rewrite. */
async function load(input: { from: string; to: string; holds: Hold[]; maxNewLifts?: number }): Promise<Loaded> {
  const db = supabase();
  const today = todayISO();
  const [sessions, { config }, logsRes, phaseRes, reviewRes, watchRes] = await Promise.all([
    getResolvedProgram(),
    getActivePlanConfig(),
    db.from("hrl_logs").select("id, logged_at, kind, session_key, data, created_at").order("logged_at", { ascending: true }),
    db.from("hrl_phases").select("started_on, activated_on").eq("status", "active").maybeSingle(),
    db.from("hrl_briefs").select("brief_date, content").eq("kind", "program_review").order("brief_date", { ascending: false }).limit(1),
    db
      .from("hrl_workouts")
      .select("type, local_date, started_at, duration_s, avg_hr, distance_mi, log_id, status, activity:raw->>activity")
      .gte("local_date", daysAgoISO(120))
      .order("local_date", { ascending: false }),
  ]);
  if (watchRes.error) throw new Error(watchRes.error.message);
  const watch = (watchRes.data ?? []) as unknown as WatchWorkout[];
  if (logsRes.error) throw new Error(logsRes.error.message);
  const logs = (logsRes.data ?? []) as LogRow[];

  const library = buildLibrary({ logs, sessions, rotation: config.sequence });
  const facts: Record<string, LiftFacts> = Object.fromEntries(
    library.map((e) => [
      e.id,
      {
        name: e.name,
        region: e.region,
        loadType: e.loadType,
        increment: e.increment,
        planTarget: e.plan?.target ?? null,
        lastWeightLb: e.lastWeightLb,
        lastDate: e.lastDate,
        lastAssistLb: e.lastAssistLb,
        planSets: e.plan?.sets ?? null,
        planReps: e.plan?.reps ?? null,
        lastReps: e.lastReps,
        lastRir: e.lastRir,
      },
    ]),
  );

  const since = ((phaseRes.data?.activated_on as string | null | undefined) ?? (phaseRes.data?.started_on as string | undefined) ?? "").slice(0, 10);
  const rotation = new Set<string>(config.sequence);
  const latestFull = logs
    .filter((r) => isSessionLog(r) && rotation.has((r.data as SessionLogData).sessionKey) && sessionModeOf(r.data as SessionLogData) === "full" && (!since || r.logged_at >= since))
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at))[0];
  const stairs = latestFull ? ((latestFull.data as SessionLogData).stairsNextAm ?? null) : null;
  // A logged climb or CrossFit class counts as a strength session (her answer,
  // in her week's settings), for the weekly count and for spacing.
  const standIns = new Set((config.week?.countsAs?.strength ?? []).map((n) => n.trim().toLowerCase()));
  const strengthDates = logs
    .filter((r) => isStrengthLog(r) || (isXtrainLog(r) && standIns.has(String(r.data.modality ?? "").trim().toLowerCase())))
    .map((r) => r.logged_at)
    .sort();
  const lastStrength = strengthDates[strengthDates.length - 1] ?? null;
  const { routines } = careShelf();

  const ctx: CheckContext = {
    from: input.from,
    to: input.to,
    blockStart: mondayOfISO(input.from),
    holds: input.holds,
    minDaysBetweenStrength: Math.max(1, Math.ceil(config.schedule.minHoursBetween / 24)),
    lastStrengthDate: lastStrength,
    stairsOk: stairs === "same" || stairs === "steadier",
    library: facts,
    activities: ACTIVITIES.map((a) => a.name),
    care: careNames(),
    maxNewLifts: input.maxNewLifts ?? 2,
    block: null,
    strengthPerWeek: config.schedule.strengthPerWeek,
    loggedStrengthDates: strengthDates,
    exposures: Math.max(1, config.progression.exposures || 2),
    aerobicActivities: ACTIVITIES.filter((a) => a.group === "aerobic").map((a) => a.name),
    herActivities: HER_ACTIVITIES,
    maxSets: Math.max(1, ...config.sequence.flatMap((k) => sessions[k].exercises.map((e) => e.sets))),
    today,
    careRoutines: Object.fromEntries(routines.map((r) => [r.name, r.items])),
    week: config.week ?? null,
  };

  const review = reviewRes.data?.[0];
  const extra = [
    holdsText(input.holds),
    review?.content ? `YOUR LAST REVIEW OF THE CURRENT PLAN (${review.brief_date}). Where it says running is out, that has changed: she has since put running back in.\n${review.content}` : "",
    runsText(logs, watch),
    activityText(logs, watch, daysAgoISO(90)),
    libraryText(library),
    activitiesText(),
    careText(),
  ]
    .filter(Boolean)
    .join("\n\n");
  return { ctx, extra };
}

export async function writeWeek(input: { from: string; to: string; holds: Hold[]; maxNewLifts?: number; effort?: "low" | "medium" | "high" }): Promise<WeekResult> {
  const { ctx, extra } = await load(input);
  const today = ctx.today;

  let block: BlockDraft | null = null;
  let accepted: WeekDraft | null = null;
  let last: WeekDraft | null = null;
  let problems: Problem[] = [];
  const attempts = { block: 0, week: 0 };
  const sentBack: string[] = [];

  const submitBlock = betaTool({
    name: "submit_block",
    description: "Hand in the block. It is checked against her sheet at once. Returns 'Accepted', or the list of problems to fix before you submit again.",
    inputSchema: BLOCK_DRAFT_SCHEMA,
    run: async (args) => {
      attempts.block += 1;
      const draft = args as unknown as BlockDraft;
      problems = checkBlock(draft, ctx);
      if (!problems.length) {
        block = draft;
        ctx.block = draft;
        return "Accepted. Now write the days and hand them in with submit_week.";
      }
      sentBack.push(`block ${attempts.block}:\n${problemsText(problems)}`);
      return `Not accepted. Fix these and submit the block again:\n${problemsText(problems)}`;
    },
  });

  const submitWeek = betaTool({
    name: "submit_week",
    description: "Hand in the days for the dates asked for, after the block is accepted. They are checked against her sheet and the block at once. Returns 'Accepted', or the list of problems to fix before you submit again.",
    inputSchema: WEEK_DRAFT_SCHEMA,
    run: async (args) => {
      if (!ctx.block) return "Not accepted. Hand in the block with submit_block first.";
      attempts.week += 1;
      last = args as unknown as WeekDraft;
      problems = checkWeek(last, ctx);
      if (!problems.length) {
        accepted = last;
        return "Accepted. You're done.";
      }
      sentBack.push(`days ${attempts.week}:\n${problemsText(problems)}`);
      return `Not accepted. Fix these and submit the days again:\n${problemsText(problems)}`;
    },
  });

  const run = await runCoach({
    tools: [...COACH_REVIEW_TOOLS, submitBlock, submitWeek],
    // Per turn, thinking and the plan together. A block and twelve days with
    // reasons don't fit in 20,000 once she has a full record to read (Nov 18:
    // the run ended mid-sentence, nothing handed in), so this one streams.
    maxTokens: 64000,
    stream: true,
    // API spend rules (2026-11-18): medium unless asked for more; every turn
    // re-sends her whole context, so the turn limit is the other big lever.
    effort: input.effort ?? "medium",
    surface: "plan_dry_run",
    // Designing a block is the hardest planning the app asks for.
    model: SONNET,
    onTurnEnd: () =>
      !block
        ? "You haven't handed in the block. Hand it in now with submit_block, then the days with submit_week."
        : !accepted
          ? "The days aren't accepted yet. Hand them in with submit_week, fixing anything the check sent back."
          : null,
    // Reading, a block, the days, and room for each to come back once or twice.
    maxIterations: 12,
    prompt: weekPrompt({
      from: input.from,
      to: input.to,
      today,
      blockStart: ctx.blockStart,
      minDays: ctx.minDaysBetweenStrength,
      maxNew: ctx.maxNewLifts,
      stairsOk: ctx.stairsOk,
      strengthPerWeek: ctx.strengthPerWeek,
      exposures: ctx.exposures,
      week: ctx.week,
    }),
    extraContext: extra,
  });

  const final = accepted as WeekDraft | null;
  return { block, accepted, last, problems: final && final === last ? [] : problems, attempts, sentBack, note: final?.note ?? run.text, ctx, run };
}

const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayName = (iso: string) => `${DAY_NAME[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(5)}`;

/** What she's done this week, as the plan saw it, for the coach. */
export function doneText(sessions: PlanSession[]): string {
  const lines = sessions
    .filter((s) => s.status === "done" || s.status === "partial" || s.status === "missed")
    .map((s) => `${dayName(s.date)} · ${s.title}${s.minutes ? ` · ${s.minutes} min` : ""} · ${s.status === "partial" ? "partly done (a core lift had no sets)" : s.status}`);
  return lines.length ? lines.join("\n") : "Nothing planned this week has been done or missed yet.";
}

/**
 * Rewrite the rest of a week after a session, a miss or her change. The block
 * stays as it is; the coach hands back the days, keeping what still fits and
 * giving a reason for each change. Sized for the app: thinks at "medium", a
 * few turns, and the caller holds the clock.
 */
export async function rewriteDays(input: {
  from: string;
  to: string;
  holds: Hold[];
  block: BlockDraft;
  /** Sessions still to do in [from, to], in order. */
  planned: PlanSession[];
  /** This week's sessions she's done, partly done or missed. */
  week: PlanSession[];
  /** What happened, in a sentence or two, for the coach: the facts it needs,
   *  since a rewrite has no lookup tools. */
  what: string;
  surface?: "rewrite" | "weekly";
}): Promise<WeekResult> {
  const { ctx, extra } = await load({ from: input.from, to: input.to, holds: input.holds });
  ctx.block = input.block;
  ctx.blockStart = input.block.startsOn;
  // Reasons are owed only where something was planned; a fresh week has none.
  ctx.previous = input.planned.length ? input.planned : undefined;
  let accepted: WeekDraft | null = null;
  let last: WeekDraft | null = null;
  let problems: Problem[] = [];
  const attempts = { block: 0, week: 0 };
  const sentBack: string[] = [];

  const submitWeek = betaTool({
    name: "submit_week",
    description: "Hand in the days for the dates asked for. They are checked against her sheet and the block at once. Returns 'Accepted', or the list of problems to fix before you submit again.",
    inputSchema: WEEK_DRAFT_SCHEMA,
    run: async (args) => {
      attempts.week += 1;
      last = args as unknown as WeekDraft;
      problems = checkWeek(last, ctx);
      if (!problems.length) {
        accepted = last;
        return "Accepted. You're done.";
      }
      sentBack.push(`days ${attempts.week}:\n${problemsText(problems)}`);
      return `Not accepted. Fix these and submit the days again:\n${problemsText(problems)}`;
    },
  });

  // No lookup tools (API spend rules, 2026-11-18): her record is already in the
  // context, and the trigger's facts are in `what`. Each lookup was another
  // full turn re-sending everything; without them a rewrite is one or two turns.
  const run = await runCoach({
    tools: [submitWeek],
    maxTokens: 24000,
    stream: true,
    effort: "medium",
    maxIterations: 4,
    surface: input.surface ?? "rewrite",
    // The block is fixed and the check sends back anything wrong: Haiku's job.
    model: HAIKU,
    onTurnEnd: () => (!accepted ? "The days aren't accepted yet. Hand them in with submit_week, fixing anything the check sent back." : null),
    prompt: rewritePrompt({
      from: input.from,
      to: input.to,
      today: ctx.today,
      blockStart: ctx.blockStart,
      minDays: ctx.minDaysBetweenStrength,
      maxNew: ctx.maxNewLifts,
      stairsOk: ctx.stairsOk,
      strengthPerWeek: ctx.strengthPerWeek,
      exposures: ctx.exposures,
      week: ctx.week,
      what: input.what,
      planned: weekText({ days: input.planned, changes: [], note: "" }),
      done: doneText(input.week),
    }),
    extraContext: extra,
  });

  const final = accepted as WeekDraft | null;
  return { block: input.block, accepted: final, last, problems: final && final === last ? [] : problems, attempts, sentBack, note: final?.note ?? run.text, ctx, run };
}
