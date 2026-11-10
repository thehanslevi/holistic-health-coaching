import { STAIRS_OPTIONS, type Session } from "@/lib/program";
import { defaultPlanConfig, type LadderStep, type PlanConfig } from "@/lib/plan";
import { gymSessions, restartStatus, type RestartSession } from "@/lib/restart";
import type { LogRow } from "@/lib/types";

// What to do at the next full gym session: repeat, reduce, progress — or hold
// because the feedback that decides it is missing.
//
// Rules, in order (the plan's rules; nothing invented here):
//   1. No full session yet at this dose          → repeat (base dose)
//   2. Latest full session's check unanswered     → HOLD. Say which one. Never
//      progress past a blank, even if earlier sessions earned a step.
//   3. Latest answer "shakier"                    → reduce: undo the most recent
//      ladder step (or hold the base workout if nothing was added)
//   4. Latest answer "didn't use stairs"          → repeat (no evidence)
//   5. Next-morning symptoms "more than mild"     → repeat
//   6. A ladder step earned                       → progress, that ONE step
//   7. Otherwise                                  → repeat, with what's left
//
// Pure. It suggests; she confirms. Nothing here edits the plan.

export type Verdict = "progress" | "repeat" | "reduce" | "hold";

export type Decision = {
  verdict: Verdict;
  /** One line, plain words. */
  reason: string;
  /** The last comparable session (full workout, full mode) and its answer. */
  lastComparable: RestartSession | null;
  /** The session whose required check is missing, when that's what's holding. */
  missing: RestartSession | null;
  /** The single change to confirm, if any. */
  change:
    | { kind: "ladder"; step: LadderStep }
    | { kind: "undo"; changeId: string; summary: string }
    | null;
};

const word = (s: RestartSession["stairs"]) => STAIRS_OPTIONS.find((o) => o.value === s)?.label.toLowerCase() ?? "unanswered";

function shortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function decideNext(input: {
  logs: LogRow[];
  /** The plan's full workout as it stands now. */
  full: Session;
  config?: PlanConfig;
  /** Plan start / activation (ISO date). Earlier sessions belong to another plan. */
  since?: string | null;
  /** When the full workout's dose last changed (a step applied or undone). */
  lastDoseChange?: string | null;
  /** The most recent live (un-undone) ladder change, for "reduce". */
  lastLadderChange?: { id: string; summary: string } | null;
  /** Her local date (ISO). */
  today: string;
}): Decision {
  const config = input.config ?? defaultPlanConfig();
  const sessions = gymSessions(input.logs, input.since ?? null, config);
  const last = sessions[sessions.length - 1] ?? null;
  const base = { lastComparable: last, missing: null, change: null } as const;

  if (config.progression.mode === "hold") {
    return { ...base, verdict: "repeat", reason: "This plan is set to hold: same workout, no changes offered." };
  }
  if (!last) {
    return { ...base, verdict: "repeat", reason: "No full gym session in this plan yet. Start at the base dose." };
  }

  const checkRequired = config.check.enabled && config.check.sessions.includes(config.fullSession) && config.progression.requireCheck;
  if (checkRequired && !last.stairs) {
    if (last.date >= input.today) {
      return {
        ...base,
        verdict: "hold",
        missing: last,
        reason: "Today's session is logged. Its stairs check comes tomorrow morning; nothing changes until then.",
      };
    }
    return {
      ...base,
      verdict: "hold",
      missing: last,
      reason: `The stairs check after ${shortDate(last.date)} is missing. Answer it first; holding progression until then.`,
    };
  }

  if (last.stairs === "shakier") {
    if (input.lastLadderChange) {
      return {
        ...base,
        verdict: "reduce",
        reason: `Stairs felt shakier after ${shortDate(last.date)}. Go back to the last dose you tolerated.`,
        change: { kind: "undo", changeId: input.lastLadderChange.id, summary: input.lastLadderChange.summary },
      };
    }
    return {
      ...base,
      verdict: "reduce",
      reason: `Stairs felt shakier after ${shortDate(last.date)}. You're on the base workout: repeat it, leave the leg curl out if the knee isn't comfortable, add nothing.`,
    };
  }
  if (last.stairs === "no_stairs") {
    return {
      ...base,
      verdict: "repeat",
      reason: `You didn't use stairs the morning after ${shortDate(last.date)}, so there's no read on the knee. Repeat.`,
    };
  }
  if (last.symptoms === "more") {
    return {
      ...base,
      verdict: "repeat",
      reason: `Stairs ${word(last.stairs)}, but knee symptoms were more than mild after ${shortDate(last.date)}. Repeat; add nothing.`,
    };
  }

  const st = restartStatus(input.logs, input.full, {
    since: input.since ?? null,
    lastDoseChange: input.lastDoseChange ?? null,
    config,
  });
  if (st.eligible.length) {
    const step = st.eligible[0];
    return {
      ...base,
      verdict: "progress",
      reason: `Stairs ${word(last.stairs)} after ${shortDate(last.date)}, ${st.toleratedAtDose} good sessions at this dose. One step: ${step.offer}`,
      change: { kind: "ladder", step },
    };
  }
  if (st.ladderDone) {
    return { ...base, verdict: "progress", reason: config.progression.afterLadder };
  }
  const more = st.needMore;
  return {
    ...base,
    verdict: "repeat",
    reason: `Stairs ${word(last.stairs)} after ${shortDate(last.date)}. ${
      st.upcoming
        ? `${more} more good session${more === 1 ? "" : "s"} at this dose before the next step.`
        : "Same workout."
    }`,
  };
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  progress: "Progress",
  repeat: "Repeat",
  reduce: "Reduce",
  hold: "Hold",
};
