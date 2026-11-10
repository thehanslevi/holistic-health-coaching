import type { Exercise, Session, SessionKey, StairsResponse } from "@/lib/program";
import { defaultPlanConfig, type PlanConfig } from "@/lib/plan";
import { sessionModeOf, setsByExercise } from "@/lib/log-view";
import { compareKey, loadLb } from "@/lib/sets";
import { isSessionLog, type LogRow, type SessionLogData, type SymptomResponse } from "@/lib/types";

// Rep-range ("double") progression, one lift at a time.
//
// A lift earns the smallest practical weight step when its WORKING sets reach
// the top of the rep range with about 2–3 clean reps in reserve, across two
// exposures at the same weight on the same setup (one exposure if it was
// obviously easy, 5+ in reserve), with next-morning symptoms no worse. A
// lower-body lift also needs the latest full session's stairs answer to be
// same or steadier. Fewer than 2 reps in reserve → suggest the smallest step
// down. Anything missing (reps in reserve, the stairs answer) is reported as
// missing and holds that lift — never read as fine.
//
// Pure: it suggests, she confirms. Set counts never change here.

export type Exposure = {
  logId: string;
  date: string;
  sessionKey: string;
  /** Heaviest working weight that session (lb). */
  weightLb: number;
  reps: number[];
  allTop: boolean;
  rir: number | null;
  symptoms: SymptomResponse | null;
  key: string;
};

export type LiftCall = {
  exerciseId: string;
  name: string;
  region: Exercise["region"];
  exposures: Exposure[];
  /** The suggested change, if any. */
  change: { direction: "up" | "down"; fromLb: number; toLb: number; toTarget: string; reason: string } | null;
  /** Why nothing is suggested when something is missing (shown, not hidden). */
  hold: string | null;
  /** Plain status when there's simply nothing to do yet. */
  status: string;
};

const SYM_RANK: Record<SymptomResponse, number> = { none: 0, mild: 1, more: 2 };
const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** Top of a rep prescription: "8–10 reps" → 10, "8 reps" → 8, "6–8 per side" → 8. */
export function repTop(reps: string): number | null {
  const m = reps.match(/(\d+)\s*(?:[–-]\s*(\d+))?/);
  if (!m) return null;
  return Number(m[2] ?? m[1]);
}

/** The new target text in the plan's own unit style. */
export function targetText(lb: number, ex: Exercise): string {
  const n = Number.isInteger(lb) ? String(lb) : lb.toFixed(1);
  if (ex.loadBasis === "per_hand" || /per hand/i.test(ex.target)) return `${n} lb per hand`;
  if (/total/i.test(ex.target)) return `${n} lb total`;
  return `${n} lb`;
}

/** Full sessions of the plan's rotation since `since`, newest first. */
function fullSessions(logs: LogRow[], config: PlanConfig, since: string | null): (LogRow & { data: SessionLogData })[] {
  const keys = new Set<string>(config.sequence.length ? config.sequence : [config.fullSession]);
  return logs
    .filter(
      (r): r is LogRow & { data: SessionLogData } =>
        isSessionLog(r) && keys.has(r.data.sessionKey) && sessionModeOf(r.data) === "full" && (!since || r.logged_at >= since),
    )
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at));
}

export function liftCall(input: {
  logs: LogRow[];
  exercise: Exercise;
  config?: PlanConfig;
  since?: string | null;
  today: string;
}): LiftCall {
  const config = input.config ?? defaultPlanConfig();
  const ex = input.exercise;
  const base: LiftCall = { exerciseId: ex.id, name: ex.name, region: ex.region, exposures: [], change: null, hold: null, status: "" };
  const external = (ex.loadType ?? (ex.weighted === false ? "bodyweight" : "external")) === "external" && !ex.timed;
  if (!external) return { ...base, status: "Not a weighted lift — no weight steps." };

  const top = repTop(ex.reps);
  const sessions = fullSessions(input.logs, config, input.since ?? null);

  // Exposures: sessions where this lift has working sets, on the latest setup.
  const all: Exposure[] = [];
  for (const r of sessions) {
    const sets = setsByExercise(r.data.sets).get(ex.id);
    if (!sets?.length) continue;
    const rec = r.data.exercises?.[ex.id];
    if (rec?.skipped) continue;
    const reps = sets.map((s) => Number(s.entry.reps) || 0);
    all.push({
      logId: r.id,
      date: r.logged_at,
      sessionKey: r.data.sessionKey,
      weightLb: Math.max(0, ...sets.map((s) => loadLb(s.entry))),
      reps,
      allTop: top != null && reps.length >= ex.sets && reps.every((n) => n >= top),
      rir: typeof rec?.rir === "number" ? rec.rir : null,
      symptoms: r.data.symptomsNextAm ?? null,
      key: compareKey({ exerciseId: ex.id, equipment: rec?.equipment ?? null, loadBasis: rec?.loadBasis ?? null, side: null, variant: null }),
    });
  }
  if (!all.length) return { ...base, status: "No full session with this lift yet — use the trial range and adjust after warming up." };
  const exposures = all.filter((e) => e.key === all[0].key).slice(0, Math.max(config.progression.exposures, 2));
  const last = exposures[0];
  const prev = exposures[1] ?? null;
  const out: LiftCall = { ...base, exposures };

  if (last.rir == null) {
    return { ...out, hold: `Reps in reserve weren't recorded for ${ex.name} on ${fmt(last.date)}. Holding the weight.` };
  }
  const inc = ex.increment ?? 5;
  if (last.rir <= 1 && last.weightLb > inc) {
    const to = last.weightLb - inc;
    return {
      ...out,
      change: {
        direction: "down",
        fromLb: last.weightLb,
        toLb: to,
        toTarget: targetText(to, ex),
        reason: `${ex.name}: ${last.rir < 0 ? "form broke" : `only ${last.rir} clean rep${last.rir === 1 ? "" : "s"} left`} at ${last.weightLb} lb on ${fmt(last.date)}. One step down.`,
      },
    };
  }

  const symptomsWorse =
    last.symptoms === "more" || (prev?.symptoms && last.symptoms && SYM_RANK[last.symptoms] > SYM_RANK[prev.symptoms]);
  const easy = last.allTop && last.rir >= config.progression.easyRir;
  const twice =
    last.allTop &&
    last.rir >= config.progression.minRir &&
    !!prev &&
    prev.allTop &&
    prev.rir != null &&
    prev.rir >= config.progression.minRir &&
    prev.weightLb >= last.weightLb;
  if (!easy && !twice) {
    const need = !last.allTop
      ? `not at the top of ${ex.reps} yet`
      : last.rir < config.progression.minRir
        ? `top reps, but with ${last.rir} in reserve`
        : prev?.rir == null && prev
          ? `reps in reserve missing for ${fmt(prev.date)}`
          : "one more exposure at the top of the range";
    return { ...out, status: `${ex.name}: same weight (${need}).` };
  }
  if (symptomsWorse) {
    return { ...out, hold: `${ex.name} earned a step, but knee symptoms were worse the morning after ${fmt(last.date)}. Holding.` };
  }
  if (ex.region === "lower" && config.check.enabled) {
    // The stairs answer after the most recent full session gates every lower-body step.
    const latest = sessions[0];
    const stairs = (latest?.data.stairsNextAm ?? null) as StairsResponse | null;
    if (!stairs) {
      return {
        ...out,
        hold:
          latest.logged_at >= input.today
            ? `${ex.name} earned a step; it waits for tomorrow morning's stairs check.`
            : `${ex.name} earned a step, but the stairs check after ${fmt(latest.logged_at)} is missing. Holding lower-body weights.`,
      };
    }
    if (stairs === "no_stairs") {
      return { ...out, hold: `${ex.name} earned a step, but there's no stairs read after ${fmt(latest.logged_at)}. Holding lower-body weights.` };
    }
    if (stairs === "shakier") {
      return { ...out, hold: `Stairs felt shakier after ${fmt(latest.logged_at)}. Lower-body weights hold.` };
    }
  }
  const to = last.weightLb + inc;
  return {
    ...out,
    change: {
      direction: "up",
      fromLb: last.weightLb,
      toLb: to,
      toTarget: targetText(to, ex),
      reason: easy && !twice
        ? `${ex.name}: all sets at the top of ${ex.reps} with ${last.rir}+ in reserve on ${fmt(last.date)} — clearly easy. Smallest step: ${last.weightLb} → ${to} lb.`
        : `${ex.name}: top of ${ex.reps} with ${last.rir}+ in reserve on ${fmt(prev!.date)} and ${fmt(last.date)}. Smallest step: ${last.weightLb} → ${to} lb.`,
    },
  };
}

/** Calls for every lift in a workout, in workout order. */
export function workoutCalls(input: {
  logs: LogRow[];
  session: Session;
  config?: PlanConfig;
  since?: string | null;
  today: string;
}): LiftCall[] {
  return input.session.exercises.map((exercise) => liftCall({ ...input, exercise }));
}

export type { SessionKey };
