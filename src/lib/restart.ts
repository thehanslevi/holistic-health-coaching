import { isTolerated, type Session, type StairsResponse } from "@/lib/program";
import { defaultPlanConfig, ladderApplied, type LadderStep, type PlanConfig } from "@/lib/plan";
import { sessionModeOf } from "@/lib/log-view";
import { isSessionLog, type LogRow, type SymptomResponse } from "@/lib/types";

// Where the strength restart stands, derived from the logs every time it's asked.
//
// The progression is gated on ONE thing: how the left knee handled ordinary
// stairs the morning after each gym session. Weights don't move the ladder. This
// file only counts and reports — it never edits the program. The coach offers the
// step, she confirms, and only then does it get applied (one step at a time).
//
// Pure and client-safe: Today (the stairs card) and the coach's context read the
// same numbers.

export type RestartSession = {
  id: string;
  date: string;
  created_at: string;
  stairs: StairsResponse | null;
  symptoms: SymptomResponse | null;
};

export type RestartStatus = {
  /** Gym sessions since the phase started, oldest first. */
  sessions: RestartSession[];
  /** Every gym session answered "same" or "steadier" since the restart began. */
  toleratedTotal: number;
  /** Well-tolerated sessions since the dose last changed (a ladder step applied or
   *  undone) or since the last "shakier" — whichever is later. */
  toleratedAtDose: number;
  /** Date of the most recent "shakier" answer, if any. */
  lastShakier: string | null;
  /** The latest answered morning was "shakier" and the dose hasn't changed since:
   *  go back to the last dose she tolerated. */
  stepBack: boolean;
  /** Ladder steps already in the live full workout. */
  applied: string[];
  /** Unapplied steps she has earned, in ladder order. Offer only the first. */
  eligible: LadderStep[];
  /** The next unapplied step, earned or not. */
  upcoming: LadderStep | null;
  /** More well-tolerated sessions needed before `upcoming` can be offered. */
  needMore: number;
  /** Every ladder step applied — on to building reps, then weight. */
  ladderDone: boolean;
};

/**
 * The plan's full gym sessions since `since`, oldest first. Only FULL sessions
 * of the plan's full workout count: the short version and the home fallback
 * never move the progression, whatever they're keyed as.
 */
export function gymSessions(logs: LogRow[], since: string | null, config: PlanConfig = defaultPlanConfig()): RestartSession[] {
  return logs
    .filter(
      (r) =>
        isSessionLog(r) &&
        r.data.sessionKey === config.fullSession &&
        sessionModeOf(r.data) === "full" &&
        (!since || r.logged_at >= since),
    )
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at) || a.created_at.localeCompare(b.created_at))
    .map((r) => {
      const d = r.data as { stairsNextAm?: StairsResponse | null; symptomsNextAm?: SymptomResponse | null };
      return {
        id: r.id,
        date: r.logged_at,
        created_at: r.created_at,
        stairs: d.stairsNextAm ?? null,
        symptoms: d.symptomsNextAm ?? null,
      };
    });
}

export function restartStatus(
  logs: LogRow[],
  r1: Session,
  opts: {
    /** Phase start (ISO date). Sessions before it belong to an earlier phase. */
    since?: string | null;
    /** When the R1 dose last changed (ISO timestamp or date): a ladder step
     *  applied, or one undone. Unknown → treated as no change since the start. */
    lastDoseChange?: string | null;
    /** The plan's rules. Defaults to the Phase 5 restart as shipped. */
    config?: PlanConfig;
  } = {},
): RestartStatus {
  const config = opts.config ?? defaultPlanConfig();
  const AT_DOSE_MIN = config.progression.atDoseMin;
  const ladder = config.progression.ladder;
  const sessions = gymSessions(logs, opts.since ?? null, config);
  const doseChangeDay = opts.lastDoseChange ? opts.lastDoseChange.slice(0, 10) : null;

  let toleratedTotal = 0;
  let lastShakier: string | null = null;
  for (const s of sessions) {
    if (isTolerated(s.stairs)) toleratedTotal += 1;
    if (s.stairs === "shakier") lastShakier = s.date;
  }

  // The dose "resets" at the later of: the last change to R1, the last shakier.
  // A session on the same day as a dose change was done at the NEW dose only if
  // the change came first — we can't know, so same-day sessions don't count
  // toward the new dose. Conservative on purpose.
  const resetDay = [doseChangeDay, lastShakier].filter(Boolean).sort().pop() ?? null;
  const toleratedAtDose = sessions.filter(
    (s) => isTolerated(s.stairs) && (!resetDay || s.date > resetDay),
  ).length;

  const answered = sessions.filter((s) => s.stairs && s.stairs !== "no_stairs");
  const latest = answered[answered.length - 1] ?? null;
  const stepBack =
    !!latest && latest.stairs === "shakier" && (!doseChangeDay || doseChangeDay <= latest.date);

  const applied = ladder.filter((st) => ladderApplied(st, r1)).map((st) => st.key);
  const unapplied = ladder.filter((st) => !ladderApplied(st, r1));
  const eligible = stepBack
    ? []
    : unapplied.filter((st) => toleratedTotal >= st.after && toleratedAtDose >= AT_DOSE_MIN);
  const upcoming = unapplied[0] ?? null;
  const needMore = upcoming
    ? Math.max(0, upcoming.after - toleratedTotal, AT_DOSE_MIN - toleratedAtDose)
    : 0;

  return {
    sessions,
    toleratedTotal,
    toleratedAtDose,
    lastShakier,
    stepBack,
    applied,
    eligible,
    upcoming,
    needMore,
    ladderDone: unapplied.length === 0,
  };
}

export type PendingStairs = { id: string; date: string; sessionKey: string };

/**
 * Gym sessions from the last few days still waiting on the next-morning stairs
 * answer. Only asked from the next day on — the morning after is the point.
 * `today` is the athlete's local calendar date (ISO).
 */
export function pendingStairChecks(
  logs: LogRow[],
  today: string,
  lookbackDays = 4,
  config: PlanConfig = defaultPlanConfig(),
): PendingStairs[] {
  if (!config.check.enabled) return [];
  const cut = new Date(`${today}T12:00:00Z`);
  cut.setUTCDate(cut.getUTCDate() - lookbackDays);
  const cutIso = cut.toISOString().slice(0, 10);
  return logs
    .filter(
      (r) =>
        isSessionLog(r) &&
        config.check.sessions.includes(r.data.sessionKey as never) &&
        r.logged_at < today &&
        r.logged_at >= cutIso &&
        !(r.data as { stairsNextAm?: StairsResponse | null }).stairsNextAm,
    )
    .map((r) => ({ id: r.id, date: r.logged_at, sessionKey: (r.data as { sessionKey: string }).sessionKey }));
}

const STAIRS_WORD: Record<StairsResponse, string> = {
  steadier: "steadier",
  same: "same",
  shakier: "SHAKIER",
  no_stairs: "didn't use stairs",
};

/**
 * The coach-facing summary. Facts plus the rule that applies to them — the coach
 * still talks to her, but it must not invent its own thresholds.
 */
export function restartStatusText(st: RestartStatus): string {
  const lines: string[] = ["RESTART PROGRESSION (computed from her logs — the ladder's source of truth):"];
  if (!st.sessions.length) {
    lines.push("- No R1 gym sessions logged in this phase yet. Base dose stands; nothing to offer.");
  } else {
    lines.push(
      `- R1 sessions this phase, with next-morning stairs: ${st.sessions
        .map((s) => `${s.date} ${s.stairs ? STAIRS_WORD[s.stairs] : "(not answered yet)"}`)
        .join(" · ")}`,
    );
    lines.push(
      `- Well-tolerated (stairs same or steadier): ${st.toleratedTotal} total; ${st.toleratedAtDose} at the current dose.`,
    );
  }
  lines.push(
    `- Ladder steps already in R1: ${st.applied.length ? st.applied.join(", ") : "none (base dose)"}.`,
  );
  if (st.stepBack) {
    lines.push(
      `- ⚠ STEP BACK: stairs were shakier the morning after ${st.lastShakier}. Return to the last dose she tolerated — undo the most recent ladder step (the program change history has the undo). If nothing has been added yet, hold the base workout. Offer no progression until stairs are back to same or steadier.`,
    );
  } else if (st.eligible.length) {
    lines.push(
      `- EARNED — offer this ONE step and wait for her yes before applying it: ${st.eligible[0].offer}${
        st.eligible.length > 1
          ? ` (If she declines it — e.g. chair rises aren't steady yet — record that, and the next earned step is: ${st.eligible[1].offer})`
          : ""
      }`,
    );
  } else if (st.ladderDone) {
    lines.push(
      "- Ladder complete. Build toward 12 clean reps per set before adding any weight, then the smallest weight step — one lift at a time, each confirmed by her first.",
    );
  } else if (st.upcoming) {
    lines.push(
      `- Nothing earned yet. Next step (${st.upcoming.key}) needs ${st.needMore} more well-tolerated gym session${st.needMore === 1 ? "" : "s"}. Don't offer it early.`,
    );
  }
  lines.push(
    "- Rules: the stairs answer gates every step — never progress on weights alone. One step at a time, applied only after she confirms. Unanswered or \"didn't use stairs\" mornings don't count. H1 home sessions never advance this ladder.",
  );
  return lines.join("\n");
}
