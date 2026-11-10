import { STAIRS_OPTIONS, type Session } from "@/lib/program";
import type { LogRow } from "@/lib/types";
import { defaultPlanConfig, type LadderStep, type PlanConfig } from "@/lib/plan";
import { gymSessions, restartStatus, type RestartSession } from "@/lib/restart";
import { workoutCalls } from "@/lib/progress";
import { sessionModeOf } from "@/lib/log-view";
import { isSessionLog, type SessionLogData } from "@/lib/types";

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
    | { kind: "weight"; exerciseId: string; name: string; direction: "up" | "down"; fromLb: number; toLb: number; toTarget: string }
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
  /** The NEXT workout (rep-range plans judge the lifts in it). */
  next?: Session;
}): Decision {
  const config = input.config ?? defaultPlanConfig();
  if (config.progression.mode === "double") return decideDouble({ ...input, config });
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

// ─── Rep-range plans (Phase 6 A/B) ────────────────────────────────────────────

function decideDouble(input: {
  logs: LogRow[];
  full: Session;
  config: PlanConfig;
  since?: string | null;
  today: string;
  next?: Session;
}): Decision {
  const keys = new Set<string>(input.config.sequence);
  const latest = input.logs
    .filter((r) => isSessionLog(r) && keys.has(r.data.sessionKey) && sessionModeOf(r.data as SessionLogData) === "full" && (!input.since || r.logged_at >= input.since))
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at))[0];
  const lastComparable: RestartSession | null = latest
    ? {
        id: latest.id,
        date: latest.logged_at,
        created_at: latest.created_at,
        stairs: (latest.data as SessionLogData).stairsNextAm ?? null,
        symptoms: (latest.data as SessionLogData).symptomsNextAm ?? null,
      }
    : null;
  if (!latest) {
    return {
      verdict: "repeat",
      reason: "First time through: the weights are trial ranges. Pick each after its warm-up sets — 5+ clean reps left means go up a little, fewer than 2 means go down.",
      lastComparable: null,
      missing: null,
      change: null,
    };
  }
  const session = input.next ?? input.full;
  const calls = workoutCalls({ logs: input.logs, session, config: input.config, since: input.since ?? null, today: input.today });
  const held = calls.filter((c) => c.hold);
  const withChange = calls.find((c) => c.change);
  const missingCheck =
    input.config.check.enabled && !lastComparable?.stairs && latest.logged_at < input.today ? lastComparable : null;
  if (withChange?.change) {
    const c = withChange.change;
    const others = held.length ? ` (${held.length} other lift${held.length === 1 ? "" : "s"} on hold: ${held[0].hold})` : "";
    return {
      verdict: c.direction === "up" ? "progress" : "reduce",
      reason: c.reason + others,
      lastComparable,
      missing: missingCheck,
      change: { kind: "weight", exerciseId: withChange.exerciseId, name: withChange.name, direction: c.direction, fromLb: c.fromLb, toLb: c.toLb, toTarget: c.toTarget },
    };
  }
  if (held.length) {
    return { verdict: "hold", reason: held[0].hold!, lastComparable, missing: missingCheck, change: null };
  }
  const notes = calls.filter((c) => c.exposures.length && c.status).map((c) => c.status);
  return {
    verdict: "repeat",
    reason: notes.length ? `Same weights for ${session.label}. ${notes.slice(0, 2).join(" ")}` : `Same weights for ${session.label}.`,
    lastComparable,
    missing: missingCheck,
    change: null,
  };
}
