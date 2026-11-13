import type { Exercise, SessionKey, Tier } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { planSessions, type PlanConfig } from "@/lib/plan";
import { sessionModeOf } from "@/lib/log-view";
import { daysAfterISO } from "@/lib/day";
import { guardBrief, type Violation } from "@/lib/brief-guard";
import { isSessionLog, type LogRow } from "@/lib/types";

// The program design review, the pure half: what the coach is shown about the
// live plan, the prompt, the guard, and the cache check. The route does the
// reads and the run (src/app/api/program/review/route.ts).
//
// The plan's rules, next workout, lift calls and decision already reach the
// coach through buildCoachCore; this adds the plan itself, every exercise as
// she trains it now, so the review judges the plan and not the code template.

const TIER_WORD: Record<Tier, string> = { A: "core", B: "useful", C: "optional" };
// The UI treats an untiered lift as essential, so the review does too.
const tierWord = (t?: Tier) => TIER_WORD[t ?? "A"];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The full gym workouts in rotation order (the restart had one). */
function rotationOf(config: PlanConfig): SessionKey[] {
  return config.sequence.length ? config.sequence : [config.fullSession];
}

/** What a workout is for in this plan, in the plan's own terms. */
export function sessionRole(key: SessionKey, config: PlanConfig): string {
  const rotation = rotationOf(config);
  const weekly = config.schedule.strengthPerWeek;
  const countsOnce = `Counts once toward the weekly ${weekly} and never advances progression.`;
  if (rotation.includes(key)) {
    return rotation.length > 1
      ? `full gym workout in the ${rotation.join(" → ")} rotation.`
      : "the full gym workout, done every gym day.";
  }
  if (key === config.fullSession) return "the full gym workout.";
  if (key === config.homeSession) return `the home fallback. ${countsOnce}`;
  if (key === config.shortSession) return `the short gym version. ${countsOnce}`;
  return "part of the plan.";
}

/** One exercise as the coach reads it: everything the plan says, note in full. */
export function exerciseLine(e: Exercise): string {
  const bits = [`${e.sets}×${e.reps} @ ${e.target}`, tierWord(e.tier)];
  if (e.rest && e.rest.trim() !== "—") bits.push(`rest ${e.rest}`);
  if (e.warmupSets) bits.push(plural(e.warmupSets, "warm-up set"));
  if (e.trial) bits.push("trial range");
  if (e.increment) bits.push(`step ${e.increment} lb${e.loadBasis === "per_hand" ? " per hand" : ""}`);
  const lines = [`- ${e.name} [${e.id}]: ${bits.join(" · ")}`];
  if (e.alternatives?.length) {
    lines.push(`  Swap: ${e.alternatives.map((a) => (a.note ? `${a.name} (${a.note})` : a.name)).join("; ")}`);
  }
  if (e.variants?.length) {
    lines.push(`  Versions: ${e.variants.map((v) => `${v.name} (${v.reps})`).join("; ")}`);
  }
  if (e.note) lines.push(`  Note: ${e.note}`);
  return lines.join("\n");
}

/** Full sessions of the rotation since the plan started. Same rule as
 *  progress.ts: the rotation's keys, full mode only (short and home never
 *  count toward progression). */
export function countRotationSessions(logs: LogRow[], config: PlanConfig, since: string): number {
  const keys = new Set<string>(rotationOf(config));
  return logs.filter(
    (r) => isSessionLog(r) && keys.has(r.data.sessionKey) && sessionModeOf(r.data) === "full" && r.logged_at >= since,
  ).length;
}

/** The live plan, as extraContext for the review run. */
export function formatPlanForReview(input: {
  name: string;
  focus: string | null;
  startedOn: string;
  sessions: ProgramSessions;
  config: PlanConfig;
  rotationLogged: number;
}): string {
  const { config, sessions } = input;
  const rotation = rotationOf(config);
  const weekly = config.schedule.strengthPerWeek;
  const minutes = config.schedule.targetMinutes;
  const lines: string[] = [
    `THE PLAN UNDER REVIEW: "${input.name}", live, as she trains it now (her working targets included). Exercise ids in brackets work with get_exercise_progression.`,
    `Focus: ${input.focus?.trim() || "none written"}`,
    `Plan started ${input.startedOn}; ${plural(input.rotationLogged, `${rotation.join("/")} session`)} logged since.`,
    `Schedule: ${plural(weekly, "strength session")} a week${
      config.schedule.minHoursBetween ? `, at least ${config.schedule.minHoursBetween}h apart (start to start)` : ""
    }${minutes ? `, full workouts ${minutes[0]}–${minutes[1]} min` : ""}.`,
  ];
  if (!config.shortSession && config.shortCoreOnly) {
    lines.push(`Short version: the next workout's core lifts only. Counts once toward the weekly ${weekly} and never advances progression.`);
  }
  for (const key of planSessions(config)) {
    const s = sessions[key];
    if (!s) continue;
    lines.push("", `WORKOUT ${key}: ${s.label}${s.subtitle ? ` (${s.subtitle})` : ""}`, `Role: ${sessionRole(key, config)}`);
    lines.push(...s.exercises.map(exerciseLine));
    if (s.cooldown.length) lines.push(`Cool-down: ${s.cooldown.join("; ")}`);
  }
  return lines.join("\n");
}

/** "45–60 minutes", or null when the plan sets no length. */
export function minutesText(config: PlanConfig): string | null {
  const m = config.schedule.targetMinutes;
  return m ? `${m[0]}–${m[1]} minutes` : null;
}

const monthDay = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/**
 * The plan's own rule: working-set counts stay as written for the first two
 * weeks. Held until two weeks have passed AND two full rotation sessions are
 * logged, so a slow start doesn't open set changes on the calendar alone.
 */
export function firstWeeksLine(input: { today: string; startedOn: string; rotationLogged: number; config: PlanConfig }): string {
  const until = daysAfterISO(14, input.startedOn);
  // The plan's rule freezes working-set counts, not the exercise list.
  const watch =
    "set counts on the current exercises stay as written: no added or removed sets and no cut-backs. Swapping or adding an exercise is fine; also tell me what to watch for in the first sessions.";
  if (input.today < until) return `The plan is in its first two weeks (until ${monthDay(until)}): ${watch}`;
  if (input.rotationLogged < 2) {
    return `Fewer than two full ${rotationOf(input.config).join("/")} sessions are logged on this plan so far: ${watch}`;
  }
  return "Set counts can change now, one change at a time; I confirm each one.";
}

/** "A, B or the home fallback": the workouts a recommendation can land in. */
export function workoutChoices(config: PlanConfig): string {
  const names: string[] = [...rotationOf(config)];
  if (config.shortSession && !names.includes(config.shortSession)) names.push("the short version");
  if (config.homeSession && !names.includes(config.homeSession)) names.push("the home fallback");
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0];
}

export function buildReviewPrompt(config: PlanConfig, firstWeeks: string): string {
  const minutes = minutesText(config);
  const lookups = [
    "what I've logged since the plan started",
    "how the lifts are tracking",
    ...(config.check.enabled ? ["my next-morning answers"] : []),
  ];
  return `Review the design of my current plan. The plan, its rules and my recent training are in your context. This is about structure, not weights: don't tell me to add load to anything.
Judge it two ways, with equal weight: against what this phase is for (the active plan's name and focus), and against my long-term goals: my first strict pull-up, a lean, muscular, athletic build, the hybrid strength-and-endurance rebuild, and protecting muscle while I'm on the medication.
Look up what you need first: ${lookups.join(", ")}, and anything else the plan raises.
Then give me up to 3 recommendations, most important first. For each: the structural change (an exercise to add, swap, drop or cut back), which workout it goes in (${workoutChoices(config)}) and whether it's core or optional, and one line on which goal it serves.
- Everything you suggest must fit the plan's rules in your context${minutes ? ` and keep a workout within ${minutes}` : " and keep a workout about as long as it is now"}.
- ${firstWeeks}
- Name workouts, never weekdays.
- If part of the plan is already well built for a goal, say so instead of inventing a change.
Plain and specific.`;
}

// ─── Guard ───────────────────────────────────────────────────────────────────
//
// The brief's guard, filtered to what applies to a structural review. The rest
// is lock-screen specific (length, filler, time hedges, skips, loads checked
// against the next session, same-day health numbers) and would reject a sound
// review. No rule here names an exercise or a joint.

// Weekday names only. The reps-left rule is for load calls, and the review is
// told not to make any; on structural advice ("add a set at 5+ reps") it misfires.
export const REVIEW_RULES = new Set(["weekday"]);

const RULE_WORDS: Record<string, string> = {
  weekday: "named a weekday; name workouts, never weekdays",
  "reps-left-dropped": "stated a reps threshold as reps done; say reps left in the tank, never reps done",
};

export function guardReview(text: string): Violation[] {
  // No readiness and no session context: the rules kept here read the text only.
  return guardBrief(text, "", null).filter((v) => REVIEW_RULES.has(v.rule));
}

/** The violations in words the coach can act on in a retry. */
export function reviewViolationsText(v: Violation[]): string {
  return v.map((x) => `${RULE_WORDS[x.rule] ?? x.rule} (${x.detail})`).join("; ");
}

export function retryPrompt(prompt: string, draft: string, v: Violation[]): string {
  return `${prompt}

YOUR PREVIOUS DRAFT WAS REJECTED. It read: "${draft}"
It ${reviewViolationsText(v)}.
Write it again without those errors. Same review, same constraints, corrected.`;
}

/** Of two guarded drafts, the one to keep: never an empty one, then the fewer
 *  violations, and the retry on a tie (it was written knowing the errors). */
export function pickBetter<T extends { text: string; violations: Violation[] }>(first: T, retry: T): T {
  if (!retry.text.trim()) return first;
  if (!first.text.trim()) return retry;
  return retry.violations.length <= first.violations.length ? retry : first;
}

// ─── Cache ───────────────────────────────────────────────────────────────────

export type ProgramReviewInputs = {
  generated_at: string;
  model: string;
  /** The active plan the review was written against. */
  phase_id: string | null;
  /** Newest live hrl_program_changes row for that plan: any edit or undo moves it. */
  change_id: string | null;
  /** Name, focus and start date: edited on the Program screen without a change row. */
  plan_meta?: string;
  context: string;
  lookups: { name: string; input: unknown; result?: string }[];
  guard: { first_draft_violations: Violation[]; retried: boolean; final_violations: Violation[] };
};

/** A cached review is only good for the plan as it stood when it was written. */
export function cacheMatches(inputs: unknown, phaseId: string | null, changeId: string | null, planMeta = ""): boolean {
  if (!inputs || typeof inputs !== "object") return false;
  const i = inputs as Partial<ProgramReviewInputs>;
  return "phase_id" in i && "change_id" in i && i.phase_id === phaseId && i.change_id === changeId && (i.plan_meta ?? "") === planMeta;
}
