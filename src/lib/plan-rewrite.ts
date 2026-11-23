// Rewriting the rest of her week, inside the app (direction A: the changes
// apply on their own and show in red pen, each with "put it back").
//
// Set off by a saved log, a planned session that passed with nothing logged
// (the morning run), or her own change. Runs after the response, never during
// a save, and holds its own clock: the app's functions stop at five minutes,
// and a rewrite that can't finish in time leaves the plan as it was.

import { ACTIVITIES } from "@/lib/activities";
import { todayISO } from "@/lib/day";
import { getActivePlanConfig } from "@/lib/program-server";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow, type SessionLogData } from "@/lib/types";
import { setsByExercise } from "@/lib/log-view";
import { budgetAllows } from "@/lib/api-usage";
import { supabase } from "@/lib/supabase";
import { addDaysISO, mondayOfISO } from "@/lib/week-plan";
import { activeBlock, applyRewrite, beginRewrite, failRewrite, linkLog, readPlan, reconcilePlan } from "@/lib/plan-store";
import { rewriteRange, type PlanSession, type RewriteTrigger } from "@/lib/plan-view";
import { SHEET_HOLDS, rewriteDays } from "@/lib/week-writer";

/** Leaves room inside a 300-second function for the reads and the writes. */
export const REWRITE_BUDGET_MS = 270_000;

export type RewriteOutcome =
  | { status: "skipped"; why: string }
  | { status: "applied"; rewriteId: string; changes: number; seconds: number }
  | { status: "failed"; rewriteId: string; error: string; seconds: number };

const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const dayWord = (iso: string) => DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export async function rewriteAfter(input: {
  trigger: RewriteTrigger;
  ref: string | null;
  /** The day it happened on. The rewrite covers what's left of that week. */
  date: string;
  /** What happened, in a sentence, for the coach. */
  what: string;
  budgetMs?: number;
}): Promise<RewriteOutcome> {
  const block = await activeBlock();
  if (!block) return { status: "skipped", why: "No coached plan yet." };
  const today = todayISO();
  const monday = mondayOfISO(input.date);
  const sunday = addDaysISO(monday, 6);
  if (input.date < mondayOfISO(today)) return { status: "skipped", why: "That was before this week." };
  const plan = await readPlan(monday, sunday);
  // A log saved for an earlier day never rewrites days already gone.
  const range = rewriteRange(plan.sessions, input.date < today ? today : input.date);
  if (!range) return { status: "skipped", why: "Nothing is left of this week." };
  const planned = plan.sessions.filter((s) => s.status === "planned" && s.date >= range.from && s.date <= range.to);
  if (!planned.length) return { status: "skipped", why: "Nothing is planned for the rest of this week." };

  if (!(await budgetAllows("optional"))) return { status: "skipped", why: "This month's API budget is past 70%; the week stays as written." };
  const id = await beginRewrite({ trigger: input.trigger, ref: input.ref, from: range.from, to: range.to });
  if (!id) return { status: "skipped", why: "Another rewrite is running." };

  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const budget = input.budgetMs ?? REWRITE_BUDGET_MS;
  try {
    const work = rewriteDays({
      from: range.from,
      to: range.to,
      holds: SHEET_HOLDS,
      block,
      planned,
      week: plan.sessions,
      what: input.what,
    });
    const timer = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), budget));
    const result = await Promise.race([work, timer]);
    if (result === "timeout") {
      const error = `Ran out of time after ${Math.round(budget / 1000)} seconds; the week stays as it was.`;
      await failRewrite(id, error, seconds());
      return { status: "failed", rewriteId: id, error, seconds: seconds() };
    }
    if (!result.accepted) {
      const error = `The check sent back every version${result.problems.length ? `: ${result.problems.map((p) => p.message).join(" ")}` : "."}`;
      await failRewrite(id, error, seconds());
      return { status: "failed", rewriteId: id, error, seconds: seconds() };
    }
    const changes = await applyRewrite(id, result.accepted, { seconds: seconds(), model: result.run.model });
    return { status: "applied", rewriteId: id, changes: changes.length, seconds: seconds() };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await failRewrite(id, error, seconds());
    return { status: "failed", rewriteId: id, error, seconds: seconds() };
  }
}

/** What a saved log was, in a sentence, for the coach. */
export function whatLogged(row: LogRow, session: PlanSession | null): string {
  const day = dayWord(row.logged_at.slice(0, 10));
  const planned = session ? ` It was the plan's ${session.title}${session.status === "partial" ? ", partly done: a core lift had no sets" : ""}.` : " It wasn't one of the planned sessions.";
  if (isSessionLog(row)) return `She just saved a strength session on ${day}.${planned} What she did: ${liftsDone(row)}.`;
  if (isRunLog(row)) return `She just logged a run on ${day}.${planned} Its next-morning knee and ankle scores come tomorrow.`;
  if (isXtrainLog(row)) return `She just logged ${row.data.modality}${row.data.duration ? ` (${row.data.duration})` : ""} on ${day}.${planned}`;
  return `She just logged something on ${day}.${planned}`;
}

/** "Leg press 175×10, 10; Bench 65×8" from a session log, for a rewrite that
 *  can't look it up. A lift with no sets isn't listed: her log is what she did. */
function liftsDone(row: LogRow): string {
  const data = row.data as SessionLogData;
  const parts: string[] = [];
  for (const [id, sets] of setsByExercise(data.sets)) {
    const name = data.exercises?.[id]?.name ?? id;
    const shown = sets.map((s) => {
      const e = s.entry;
      const load = e.assistWeight ? `${e.assistWeight} assist` : e.weight ? `${e.weight}` : "";
      return load && e.reps ? `${load}×${e.reps}` : (e.reps ?? e.duration ?? "");
    });
    const rir = data.exercises?.[id]?.rir;
    parts.push(`${name} ${shown.filter(Boolean).join(", ")}${rir != null ? ` (${rir < 0 ? "form broke" : `${rir} left`})` : ""}`);
  }
  return parts.length ? parts.join("; ") : "no sets recorded";
}

const RECOVERY = new Set(ACTIVITIES.filter((a) => a.group === "recovery").map((a) => a.name.toLowerCase()));

/**
 * After a log is saved (the response already sent): link it to its planned
 * session, then rewrite the rest of the week only when the week has changed
 * (API spend rules, 2026-11-18): a session done as planned changes nothing; a
 * partial one, or a workout the plan didn't have, does. Recovery entries
 * (sauna, massage) never do. At most one after-save rewrite a day. Never throws.
 */
export async function afterLogSaved(row: LogRow): Promise<RewriteOutcome | null> {
  try {
    if (!(await activeBlock())) return null;
    const { config } = await getActivePlanConfig();
    const session = await linkLog(row, config.week?.countsAs);
    // No model needed: strength order follows what she did, late logs count.
    await reconcilePlan(todayISO(), config.week?.countsAs);
    if (isXtrainLog(row) && RECOVERY.has(String(row.data.modality ?? "").toLowerCase())) return null;
    if (session && session.status === "done") return { status: "skipped", why: "Done as planned; nothing to change." };
    if (await rewroteToday("logged")) return { status: "skipped", why: "Already rewrote after a session today." };
    return await rewriteAfter({ trigger: "logged", ref: row.id, date: row.logged_at.slice(0, 10), what: whatLogged(row, session) });
  } catch (e) {
    console.error("[plan] after a saved log:", e);
    return null;
  }
}

/**
 * Sunday: write next week's days from the block and how this week went. Not a
 * change to anything, so no red pen. Skipped when next week already has days,
 * or when it falls past the block (a new block needs the long run, which
 * doesn't fit in the app's five minutes).
 */
export async function writeNextWeek(budgetMs = REWRITE_BUDGET_MS): Promise<RewriteOutcome> {
  const block = await activeBlock();
  if (!block) return { status: "skipped", why: "No coached plan yet." };
  const today = todayISO();
  const from = addDaysISO(mondayOfISO(today), 7);
  const to = addDaysISO(from, 6);
  const lastDay = addDaysISO(block.startsOn, block.weeks * 7 - 1);
  if (from > lastDay) return { status: "skipped", why: `The block ends ${lastDay}; the next block is written outside the app for now.` };
  const next = await readPlan(from, to);
  if (next.sessions.length) return { status: "skipped", why: "Next week already has its days." };
  const thisWeek = await readPlan(mondayOfISO(today), addDaysISO(mondayOfISO(today), 6));

  if (!(await budgetAllows("optional"))) return { status: "skipped", why: "This month's API budget is past 70%; next week isn't written." };
  const id = await beginRewrite({ trigger: "weekly", ref: null, from, to });
  if (!id) return { status: "skipped", why: "Another rewrite is running." };
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  try {
    const work = rewriteDays({
      from,
      to,
      holds: SHEET_HOLDS,
      block,
      planned: [],
      week: thisWeek.sessions,
      surface: "weekly",
      what: `This week is ending. Write next week's days, week ${Math.floor((Date.parse(from) - Date.parse(block.startsOn)) / (7 * 86_400_000)) + 1} of the block, from the block and how this week went (below).`,
    });
    const timer = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), budgetMs));
    const result = await Promise.race([work, timer]);
    if (result === "timeout") {
      const error = `Ran out of time after ${Math.round(budgetMs / 1000)} seconds; next week isn't written yet.`;
      await failRewrite(id, error, seconds());
      return { status: "failed", rewriteId: id, error, seconds: seconds() };
    }
    if (!result.accepted) {
      const error = `The check sent back every version${result.problems.length ? `: ${result.problems.map((p) => p.message).join(" ")}` : "."}`;
      await failRewrite(id, error, seconds());
      return { status: "failed", rewriteId: id, error, seconds: seconds() };
    }
    const changes = await applyRewrite(id, result.accepted, { seconds: seconds(), model: result.run.model });
    return { status: "applied", rewriteId: id, changes: changes.length, seconds: seconds() };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await failRewrite(id, error, seconds());
    return { status: "failed", rewriteId: id, error, seconds: seconds() };
  }
}

/** Did a rewrite of this kind already start today (UTC)? */
async function rewroteToday(trigger: RewriteTrigger): Promise<boolean> {
  const since = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z").toISOString();
  const { data } = await supabase().from("hrl_plan_rewrites").select("id").eq("trigger", trigger).neq("status", "failed").gte("created_at", since).limit(1);
  return !!data?.length;
}
