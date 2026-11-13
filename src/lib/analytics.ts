import {
  SESSIONS,
  SESSION_ORDER,
  SESSION_SEQUENCE,
  ROLLING_TARGETS,
  nextStrengthSession,
  parseScore,
  type SessionKey,
} from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { EXERCISE_ARCHIVE, humanizeId } from "@/lib/exercise-archive";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow } from "@/lib/types";
import { isWatchOnlyStrength } from "@/lib/format";

// All series are derived client-side from the shared logs cache.

export type Point = { date: string; value: number };
export type WeekPoint = { week: string; value: number };

/** ISO date of the Monday of the week containing d */
function weekOf(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  const idx = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - idx);
  return d.toISOString().slice(0, 10);
}

/**
 * Exercises (across all sessions) that have at least one logged weighted set.
 * `sessions` defaults to the code template; pass the resolved program so
 * coach-added exercises appear in progression charts rather than silently
 * dropping out of her history.
 */
export function loggedExercises(
  logs: LogRow[],
  sessions: ProgramSessions = SESSIONS,
): { id: string; name: string }[] {
  const seen = new Set<string>();
  for (const row of logs) {
    if (!isSessionLog(row)) continue;
    for (const [key, entry] of Object.entries(row.data.sets)) {
      // Working sets only: warm-ups (_w keys) never chart as a lift.
      if (entry.weight && /_s\d+$/.test(key)) seen.add(key.replace(/_s\d+$/, ""));
    }
  }
  const out: { id: string; name: string }[] = [];
  // An exercise id can live in more than one session (the restart reuses the row
  // and leg-curl ids so their history stays attached) — list each lift once.
  const listed = new Set<string>();
  for (const sk of SESSION_ORDER) {
    for (const ex of sessions[sk].exercises) {
      if (seen.has(ex.id) && !listed.has(ex.id)) {
        listed.add(ex.id);
        out.push({ id: ex.id, name: `${ex.name} (${sk})` });
      }
    }
  }
  // Lifts no longer in any template still have history — list them too, by the
  // name they had, rather than letting their charts disappear.
  for (const id of seen) {
    if (listed.has(id)) continue;
    const a = EXERCISE_ARCHIVE[id];
    out.push({ id, name: a ? `${a.name} (${a.session}, retired)` : `${humanizeId(id)} (retired)` });
  }
  return out;
}

/** Heaviest logged set per day for one exercise */
export function progression(logs: LogRow[], exerciseId: string): Point[] {
  const byDate = new Map<string, number>();
  for (const row of logs) {
    if (!isSessionLog(row)) continue;
    for (const [key, entry] of Object.entries(row.data.sets)) {
      if (!key.startsWith(exerciseId + "_s")) continue;
      const w = Number(entry.weight);
      if (!w) continue;
      byDate.set(row.logged_at, Math.max(byDate.get(row.logged_at) ?? 0, w));
    }
  }
  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Total volume (reps × lbs) per week across all strength sessions */
export function weeklyVolume(logs: LogRow[]): WeekPoint[] {
  const byWeek = new Map<string, number>();
  for (const row of logs) {
    if (!isSessionLog(row)) continue;
    let vol = 0;
    for (const [key, entry] of Object.entries(row.data.sets)) {
      if (!/_s\d+$/.test(key)) continue; // warm-ups aren't training volume
      const reps = Number(entry.reps);
      const weight = Number(entry.weight);
      if (reps && weight) vol += reps * weight;
    }
    if (!vol) continue;
    const wk = weekOf(row.logged_at);
    byWeek.set(wk, (byWeek.get(wk) ?? 0) + vol);
  }
  return [...byWeek.entries()]
    .map(([week, value]) => ({ week, value }))
    .sort((a, b) => a.week.localeCompare(b.week));
}

export type RunPoint = {
  date: string;
  amKnee: number | null;
  amAnkle: number | null;
  dist: number;
};

/** Next-AM pain scores and distance per run, oldest first */
export function runSeries(logs: LogRow[]): RunPoint[] {
  return logs
    .filter(isRunLog)
    .map((row) => ({
      date: row.logged_at,
      // Blank stays null: an unanswered morning is not a 0/10 morning.
      amKnee: parseScore(row.data.run_am_knee),
      amAnkle: parseScore(row.data.run_am_ankle),
      dist: Number(row.data.run_dist) || 0,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Cross-training minutes per week */
export function xtrainMinutes(logs: LogRow[]): WeekPoint[] {
  const byWeek = new Map<string, number>();
  for (const row of logs) {
    if (!isXtrainLog(row)) continue;
    const min = Number(row.data.duration);
    if (!min) continue;
    const wk = weekOf(row.logged_at);
    byWeek.set(wk, (byWeek.get(wk) ?? 0) + min);
  }
  return [...byWeek.entries()]
    .map(([week, value]) => ({ week, value }))
    .sort((a, b) => a.week.localeCompare(b.week));
}

// ─── Guided mode + Today helpers ──────────────────────────────────────────────

import type { SessionLogData } from "@/lib/types";

/** Most recent session log for a given session key */
export function lastSessionLog(
  logs: LogRow[],
  sessionKey: string,
): (LogRow & { data: SessionLogData }) | null {
  for (const row of logs) {
    if (isSessionLog(row) && row.data.sessionKey === sessionKey) return row;
  }
  return null;
}

/** Heaviest weight ever logged for an exercise (for PR detection) */
export function exerciseMax(
  logs: LogRow[],
  exerciseId: string,
  excludeLogId?: string,
): number {
  let max = 0;
  for (const row of logs) {
    if (!isSessionLog(row) || row.id === excludeLogId) continue;
    for (const [key, entry] of Object.entries(row.data.sets)) {
      if (!key.startsWith(exerciseId + "_s")) continue;
      max = Math.max(max, Number(entry.weight) || 0);
    }
  }
  return max;
}

/** Total volume (reps × lbs) of one session payload */
export function sessionVolume(data: SessionLogData): number {
  let vol = 0;
  for (const [key, entry] of Object.entries(data.sets)) {
    if (!/_s\d+$/.test(key)) continue; // warm-ups aren't training volume
    const reps = Number(entry.reps);
    const weight = Number(entry.weight);
    if (reps && weight) vol += reps * weight;
  }
  return vol;
}

export type FeaturedLift = {
  id: string;
  shortName: string;
  current: number;
  delta: number;
  spanWeeks: number;
};

/** The lift with the strongest recent progression — Today's headline number */
export function featuredLift(logs: LogRow[]): FeaturedLift | null {
  const windowStart = new Date();
  windowStart.setDate(windowStart.getDate() - 28);
  const since = windowStart.toISOString().slice(0, 10);

  let best: FeaturedLift | null = null;
  for (const ex of loggedExercises(logs)) {
    const points = progression(logs, ex.id).filter((p) => p.date >= since);
    if (points.length < 2) continue;
    const first = points[0];
    const last = points[points.length - 1];
    const delta = last.value - first.value;
    if (delta <= 0) continue;
    const spanWeeks = Math.max(
      1,
      Math.round(
        (new Date(last.date).getTime() - new Date(first.date).getTime()) /
          (7 * 24 * 3600 * 1000),
      ),
    );
    if (!best || delta > best.delta) {
      best = {
        id: ex.id,
        shortName: ex.name.replace(/\s*\(.+\)$/, ""),
        current: last.value,
        delta,
        spanWeeks,
      };
    }
  }
  return best;
}

/** Which weekdays (MON=0…SUN=6) of the current week have any log */
export function weekDayHits(logs: LogRow[]): boolean[] {
  const now = new Date();
  const dayIdx = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayIdx);
  monday.setHours(0, 0, 0, 0);
  const hits = [false, false, false, false, false, false, false];
  for (const row of logs) {
    const d = new Date(row.logged_at + "T12:00:00");
    if (d < monday) continue;
    const idx = (d.getDay() + 6) % 7;
    hits[idx] = true;
  }
  return hits;
}

// ─── Proactive signals + pending captures ─────────────────────────────────────

import type { CycleState } from "@/lib/cycle";
import type { HealthRow, Readiness } from "@/lib/types";

export type PendingRun = { id: string; date: string; dist: string };

/** Runs logged in the last few days still missing their next-AM scores */
export function pendingRuns(logs: LogRow[]): PendingRun[] {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 5);
  const cut = cutoff.toISOString().slice(0, 10);
  return logs
    .filter(
      (r) =>
        isRunLog(r) &&
        r.logged_at >= cut &&
        !String(r.data.run_am_knee).trim() &&
        !String(r.data.run_am_ankle).trim(),
    )
    .map((r) => ({ id: r.id, date: r.logged_at, dist: (r as LogRow & { data: { run_dist: string } }).data.run_dist }));
}

export type Signal = { tone: "stop" | "hold" | "accent"; text: string };

// The Today "signals" strip used to be a set of hardcoded rule-based alerts
// (ankle/knee trend, volume spike, PT compliance, low sleep). Those drew stale,
// over-generalized conclusions that couldn't tell her training had evolved (a
// dead PT circuit still getting nagged, arbitrary volume thresholds, generic
// sleep scolding). All interpretive/judgment calls now live with the LLM coach
// — the morning brief and coach chat reason from buildCoachAnalysis + full live
// context (including the run traffic light and orthopedic status), so they can
// raise a real concern in-voice instead of firing a fixed rule that doesn't
// know she's moved on. The only remaining Today signal is cycleSignal (a gentle
// bleeding-day note grounded in current fact). See coach-context.ts /
// coach-analysis.ts for the model path.

// ─── Data-informed readiness (proposes G/Y/R; the athlete keeps the final call) ─

export type ReadinessSuggestion = { level: Readiness; reasons: string[] };

/**
 * Propose a readiness from overnight signals — HRV vs the recent baseline, last
 * night's sleep, and cycle phase. This is a SUGGESTION only; the UI still lets
 * her confirm or overrule. Returns null when there isn't enough data to weigh in.
 */
export function suggestReadiness(
  health: HealthRow[],
  today = new Date().toISOString().slice(0, 10),
): ReadinessSuggestion | null {
  const reasons: string[] = [];
  let score = 0; // 0 = green; negative = more caution

  // Never reason from today's row: Apple Health re-syncs the current day for
  // hours, so a morning read is routinely a partial (or, if the watch hasn't
  // synced at all, stale). Quoting it produced "you slept 4.75h" off an
  // unsynced number. Judge from settled readings + her own check-in instead.
  const settled = health.filter((h) => h.date !== today);

  // The most recent settled night that has any sleep record. An untracked
  // night (under 2h recorded, lib/sleep.ts) stops the search: it isn't a short
  // night, and reaching past it would quote an older night as if it were last.
  const sleepRow = settled.find((h) => h.sleep_hours != null || h.sleep_untracked);
  if (sleepRow?.sleep_hours != null) {
    const s = sleepRow.sleep_hours;
    if (s < 5) { score -= 2; reasons.push(`sleep ${s}h`); }
    else if (s < 6) { score -= 1; reasons.push(`sleep ${s}h`); }
  }

  // HRV vs the trailing baseline (a meaningful drop = under-recovery).
  const hrvs = settled.filter((h) => h.hrv != null).map((h) => h.hrv as number);
  if (hrvs.length >= 4) {
    const todayHrv = hrvs[0];
    const baseArr = hrvs.slice(1, 8);
    const baseline = baseArr.reduce((a, b) => a + b, 0) / baseArr.length;
    if (todayHrv < baseline * 0.75) {
      score -= 2;
      reasons.push(`HRV ${Math.round(todayHrv)} (down from ~${Math.round(baseline)} avg)`);
    } else if (todayHrv < baseline * 0.85) {
      score -= 1;
      reasons.push(`HRV ${Math.round(todayHrv)} slightly down`);
    }
  }

  // Readiness is driven by objective recovery (sleep, HRV) and her own check-in,
  // not by cycle phase — phase periodization has small effects and her cycle is
  // irregular. A tough bleeding day shows up in sleep/HRV or in how she rates it.

  if (reasons.length === 0) return null; // nothing notable to say
  const level: Readiness = score <= -3 ? "red" : score <= -1 ? "yellow" : "green";
  return { level, reasons };
}

/**
 * How to adjust today's session for readiness. Rule-based (no model call) so the
 * guided logger can show it instantly. Green returns null — full session.
 */
export function sessionAdjustment(
  readiness: Readiness | null | undefined,
): { tone: "hold" | "stop"; title: string; note: string } | null {
  if (readiness === "yellow")
    return {
      tone: "hold",
      title: "Yellow day — trim it",
      note: "Keep the main lifts, cut one set off each, and stop about two reps short. Skip the isolation work at the end. No PRs today.",
    };
  if (readiness === "red")
    return {
      tone: "stop",
      title: "Red day — skip the loading",
      note: "Don't grind through this. Bike, pool, or walk, do your PT and mobility, and come back to it tomorrow.",
    };
  return null;
}

// ─── Cycle-aware Today signal ──────────────────────────────────────────────────

/**
 * A gentle bleeding-day note for Today. Cycle-phase periodization has small
 * effects (2025 evidence) and her cycle is irregular, so we don't prescribe by
 * phase — only a light, no-pressure note while she's actually menstruating.
 */
export function cycleSignal(cycle: CycleState | null): Signal | null {
  if (!cycle?.bleedingToday) return null;
  const day = cycle.cycleDay ? ` (day ${cycle.cycleDay})` : "";
  return {
    tone: "accent",
    text: `Period${day}. If you're crampy or wiped, go lighter today, no guilt. If you feel fine, train as normal. Iron-rich food is a plus.`,
  };
}

// ─── Consistency (showing up made visible; ES-safe — momentum, never guilt) ─────

export type Consistency = {
  streak: number; // consecutive "kept" days ending today/yesterday
  bestStreak: number;
  thisWeek: number; // days shown up this week
  active: boolean; // is the streak currently live
};

/**
 * A guilt-free consistency read. A day "counts" if anything was logged; a
 * planned Shabbat rest day (Sunday) never breaks the streak. A gap simply ends
 * the current streak quietly — there is no penalty, no scolding.
 */
export function computeConsistency(
  logs: LogRow[],
  today = new Date(),
): Consistency {
  const daysWithLog = new Set(logs.map((r) => r.logged_at));
  // Local date, NOT toISOString(): logs store local calendar dates, and in the
  // evening UTC is already tomorrow — using toISOString() shifted the whole
  // streak walk by a day and jumped over unlogged gaps (e.g. read "5 days
  // strong" at 10pm when only 2 days were logged). Format from local parts.
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const kept = (d: Date) => daysWithLog.has(iso(d)) || d.getDay() === 0; // Sunday = rest

  // Current streak: walk back from today (today not-yet-logged doesn't break it).
  let streak = 0;
  const cur = new Date(today);
  if (!kept(cur)) cur.setDate(cur.getDate() - 1); // grace for today
  while (kept(cur)) {
    if (daysWithLog.has(iso(cur))) streak += 1; // rest days extend but don't add
    cur.setDate(cur.getDate() - 1);
  }

  // Best streak over the last ~180 days.
  let best = 0;
  let run = 0;
  const start = new Date(today);
  start.setDate(start.getDate() - 180);
  for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    if (kept(d)) {
      if (daysWithLog.has(iso(d))) run += 1;
    } else {
      best = Math.max(best, run);
      run = 0;
    }
  }
  best = Math.max(best, run, streak);

  const hits = weekDayHits(logs);
  const thisWeek = hits.filter(Boolean).length;

  return { streak, bestStreak: best, thisWeek, active: streak > 0 };
}

// ─── Rolling cycle ───────────────────────────────────────────────────────────
//
// Phase 4 measures training as a rolling ~7–10 day dose, not a fixed calendar
// week. This reads the shared logs cache and answers two things: how the current
// cycle is filling in against its targets, and which strength session is next in
// the rotation (from the last one actually completed — never from the weekday).

export type TrainingCycle = {
  windowDays: number;
  strengthDone: number;
  strengthTarget: number;
  /** Easy aerobic cross-training (Zone 2 bike/swim/etc.), NOT counting runs. */
  zone2Done: number;
  zone2Min: number;
  zone2Max: number;
  runsDone: number;
  runTarget: number;
  /** Total aerobic sessions = Zone 2 cross-training + runs (a run is aerobic too). */
  aerobicDone: number;
  /** Days in the window with nothing logged — a proxy for complete recovery days. */
  recoveryDays: number;
  /** Most recent strength session she actually logged (any of L1/U1/L2/U2/G1). */
  lastStrength: SessionKey | null;
  lastStrengthDate: string | null;
  /** Next session in the L1→U1→L2→U2 rotation after the last one completed. */
  nextStrength: SessionKey;
  /** Was the most recent strength session a lower day? (Feeds "don't stack lowers".) */
  lastWasLower: boolean;
  /** Best estimate of when the last strength session STARTED (ISO timestamp). */
  lastStrengthAt: string | null;
  /** Earliest the next strength session should start (last start + the minimum
   *  gap). null when there's no prior session. */
  nextStrengthAt: string | null;
  /** Is the minimum gap since the last strength session already satisfied? */
  strengthSpacingOk: boolean;
};

const STRENGTH_KEYS = new Set<SessionKey>(["A", "B", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "G1"]);

/**
 * When a strength session started. The saved row's created_at is roughly when
 * she finished, so back off the logged duration. If it was saved well after the
 * day it's filed under (logged later), the clock time means nothing — fall back
 * to the evening of the filed date. Assuming a LATE start errs toward more rest,
 * never less. The window check is timezone-tolerant on purpose: this runs on her
 * phone (Eastern) and on the server (UTC).
 */
function sessionStart(row: LogRow): Date {
  const created = new Date(row.created_at);
  const filedStart = new Date(`${row.logged_at}T00:00:00`).getTime();
  const t = created.getTime();
  if (t >= filedStart - 6 * 3_600_000 && t <= filedStart + 32 * 3_600_000) {
    const mins = Number((row.data as { durationMin?: number }).durationMin) || 45;
    return new Date(t - mins * 60_000);
  }
  return new Date(`${row.logged_at}T20:00:00`);
}
const LOWER_KEYS = new Set<SessionKey>(["L1", "L2"]);
const AEROBIC_RE = /zone\s*2|bike|swim|walk|dance|row|ellip|jog|cardio|cycl/i;

const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function computeCycle(logs: LogRow[], now: Date = new Date()): TrainingCycle {
  const win = ROLLING_TARGETS.windowDays;
  const windowSet = new Set<string>();
  for (let i = 0; i < win; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    windowSet.add(isoLocal(d));
  }

  const inWin = logs.filter((l) => windowSet.has(l.logged_at));
  const activeDays = new Set(inWin.map((l) => l.logged_at));

  let strengthDone = 0;
  let zone2Done = 0;
  let runsDone = 0;
  for (const row of inWin) {
    if (isSessionLog(row)) {
      if (STRENGTH_KEYS.has(row.data.sessionKey as SessionKey)) strengthDone += 1;
    } else if (isRunLog(row)) {
      runsDone += 1;
    } else if (isXtrainLog(row) && AEROBIC_RE.test(row.data.modality)) {
      zone2Done += 1;
    }
  }

  // Rotation continuity comes from the last strength session she actually did,
  // across all of history — not just this window — so a quiet stretch doesn't
  // reset her place in the sequence.
  let lastStrength: SessionKey | null = null;
  let lastStrengthDate: string | null = null;
  // Deterministic order: newest calendar day first, and for two logs on the same
  // day the one recorded later wins. Without the created_at tiebreak, two sessions
  // logged the same day resolve in arbitrary order and the "next in rotation" can
  // flip between reloads.
  const sorted = [...logs].sort(
    (a, b) =>
      b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at),
  );
  let lastStrengthAt: Date | null = null;
  for (const row of sorted) {
    if (isSessionLog(row) && STRENGTH_KEYS.has(row.data.sessionKey as SessionKey)) {
      lastStrength = row.data.sessionKey as SessionKey;
      lastStrengthDate = row.logged_at;
      lastStrengthAt = sessionStart(row);
      break;
    }
  }
  const rotationLast = lastStrength && SESSION_SEQUENCE.includes(lastStrength) ? lastStrength : null;
  const nextStrengthAt = lastStrengthAt
    ? new Date(lastStrengthAt.getTime() + ROLLING_TARGETS.minHoursBetweenStrength * 3_600_000)
    : null;

  return {
    windowDays: win,
    strengthDone,
    strengthTarget: ROLLING_TARGETS.strength,
    zone2Done,
    zone2Min: ROLLING_TARGETS.zone2Min,
    zone2Max: ROLLING_TARGETS.zone2Max,
    runsDone,
    runTarget: ROLLING_TARGETS.run,
    aerobicDone: zone2Done + runsDone,
    recoveryDays: win - activeDays.size,
    lastStrength,
    lastStrengthDate,
    nextStrength: nextStrengthSession(rotationLast),
    lastWasLower: !!lastStrength && LOWER_KEYS.has(lastStrength),
    lastStrengthAt: lastStrengthAt ? lastStrengthAt.toISOString() : null,
    nextStrengthAt: nextStrengthAt ? nextStrengthAt.toISOString() : null,
    strengthSpacingOk: !nextStrengthAt || now.getTime() >= nextStrengthAt.getTime(),
  };
}

/** "Wed at 6:40 PM" — when the next strength session opens, in local time.
 *  Exact to the minute: rounding down would hand back hours of the 48. */
export function formatOpensAt(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const sameDay = isoLocal(d) === isoLocal(now);
  const day = sameDay ? "today" : d.toLocaleDateString("en-US", { weekday: "short" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day} at ${time}`;
}

// ─── Calendar-week views (for the week pager + history overlay) ────────────────
//
// The dose card and history page by Monday–Sunday calendar weeks, so a week's
// mix reads the same whether it's "this week" or scrolled back to months ago
// (the rolling-7 window above stays behind the NEXT nudge, which is forward-
// looking and only shown for the current week).

export type WeekMix = {
  weekStart: string; // Monday ISO
  label: string; // "This week" | "Jul 20–26"
  isCurrent: boolean;
  strengthDone: number;
  zone2Done: number;
  runsDone: number;
  aerobicDone: number;
  restDays: number;
  hits: boolean[]; // Mon…Sun, true where anything was logged
  activeDays: number;
};

/** Monday (ISO) of the week `offset` weeks from the week containing `now`. */
export function weekMonday(offset = 0, now: Date = new Date()): string {
  const d = new Date(now);
  const idx = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - idx + offset * 7);
  return isoLocal(d);
}

const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jul 20–26" / "Jul 27–Aug 2"; the current week reads "This week". */
export function weekLabel(weekStart: string, now: Date = new Date()): string {
  if (weekStart === weekMonday(0, now)) return "This week";
  return weekRange(weekStart);
}

/** "Nov 9–15", or "Oct 27–Nov 2" across a month. */
export function weekRange(weekStart: string): string {
  const start = new Date(weekStart + "T12:00:00");
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const left = `${MONTH_ABBR[start.getMonth()]} ${start.getDate()}`;
  const right =
    start.getMonth() === end.getMonth()
      ? `${end.getDate()}`
      : `${MONTH_ABBR[end.getMonth()]} ${end.getDate()}`;
  return `${left}–${right}`;
}

/** A Watch workout with no Volt log behind it (from /api/workouts). */
export type WatchWorkout = {
  key: string;
  date: string;
  type: string;
  minutes?: number;
  distanceMi?: number | null;
  /** The Watch's own name for it ("Yoga", "Core training"), when the app sent one. */
  activity?: string | null;
  startedAt?: string;
};

const COARSE_LABEL: Record<string, string> = {
  running: "Run",
  walking: "Walk",
  cycling: "Ride",
  swimming: "Swim",
  strength: "Strength",
  cardio: "Cardio",
};

/** The Watch's name for a stored workout: the iPhone app sends it as
 *  `activity`; a Health Auto Export import keeps the original name in
 *  raw.type (native rows' raw.type is only the coarse kind). */
export function storedActivity(row: { activity?: string | null; source?: string | null; raw_type?: string | null }): string | null {
  return row.activity || (row.source === "hae_csv" ? row.raw_type || null : null);
}

/** What to call a Watch workout on screen. */
export function watchLabel(w: Pick<WatchWorkout, "type" | "activity">): string {
  return w.activity || COARSE_LABEL[w.type] || "Workout";
}

/** Watch strength: counts once a day unless a Volt lift log exists that day.
 *  Same words as a Watch-only strength import (format.isWatchOnlyStrength). */
export const WATCH_STRENGTH_RE = /strength|functional|core|cross ?training/i;
const WATCH_RUN_RE = /run/i;
const WATCH_AEROBIC_RE = /walk|cycl|bik|swim|row|ellip|hik|stair|cardio|dance/i;

export type WatchKind = "strength" | "run" | "aerobic" | "other";

/** What kind of workout the Watch recorded, read from the coarse type and the
 *  Watch's own name: a lift recorded as "Core training" is filed "other" but
 *  is still a lift. */
export function watchKind(w: { type: string; activity?: string | null }): WatchKind {
  const t = `${w.type} ${w.activity ?? ""}`;
  return WATCH_STRENGTH_RE.test(t) ? "strength" : WATCH_RUN_RE.test(t) ? "run" : WATCH_AEROBIC_RE.test(t) ? "aerobic" : "other";
}

const NAME_STOPWORDS = new Set(["and", "the", "training", "workout", "other"]);

/** A named Watch class (Yoga, Pilates, Dance) and a same-day cross-training
 *  log whose modality shares a word with it are the same session. */
function sameNamedClass(activity: string | null | undefined, modalities: string[]): boolean {
  if (!activity || !modalities.length) return false;
  const words = activity.toLowerCase().split(/[^a-z]+/).filter((x) => x.length >= 3 && !NAME_STOPWORDS.has(x));
  return words.some((x) => modalities.some((m) => m.toLowerCase().includes(x)));
}

/**
 * Watch workouts that aren't already a Volt log of the same kind that day.
 * Native ingest saves Watch lifts, walks and rides unlinked even when she logged
 * the same workout in Volt, so "no log_id" doesn't mean "no Volt log": strength
 * on a day with a Volt lift log (or an imported Watch-only strength log), a run
 * on a day with a run log, a walk/ride/swim on a day with an aerobic
 * cross-training log, and a named class (Yoga) on a day with a cross-training
 * log of that name are the same workout. Anything else passes through.
 */
export function watchNotLogged<T extends { date: string; type: string; activity?: string | null }>(logs: LogRow[], watch: T[]): T[] {
  const liftDays = new Set(
    logs
      .filter(
        (r) =>
          (isSessionLog(r) && STRENGTH_KEYS.has(r.data.sessionKey as SessionKey)) ||
          (isXtrainLog(r) && isWatchOnlyStrength(r.data)),
      )
      .map((r) => r.logged_at),
  );
  const runDays = new Set(logs.filter(isRunLog).map((r) => r.logged_at));
  const aerobicDays = new Set(logs.filter((r) => isXtrainLog(r) && AEROBIC_RE.test(r.data.modality)).map((r) => r.logged_at));
  const modalitiesByDay = new Map<string, string[]>();
  for (const r of logs) {
    if (!isXtrainLog(r) || !r.data.modality) continue;
    modalitiesByDay.set(r.logged_at, [...(modalitiesByDay.get(r.logged_at) ?? []), r.data.modality]);
  }
  return watch.filter((w) => {
    const kind = watchKind(w);
    if (kind === "strength") return !liftDays.has(w.date);
    if (kind === "run") return !runDays.has(w.date);
    if (kind === "aerobic") return !aerobicDays.has(w.date);
    return !sameNamedClass(w.activity, modalitiesByDay.get(w.date) ?? []);
  });
}

/** Strength/aerobic/rest mix for one Monday–Sunday week. Watch workouts with no
 *  Volt log count too: a week the Watch recorded is not an empty week. */
export function weekMix(
  logs: LogRow[],
  weekStart: string,
  now: Date = new Date(),
  watch: WatchWorkout[] = [],
): WeekMix {
  const days: string[] = [];
  const start = new Date(weekStart + "T12:00:00");
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    days.push(isoLocal(d));
  }
  const todayIso = isoLocal(now);
  const inWeek = logs.filter((l) => days.includes(l.logged_at));

  let strengthDone = 0;
  let zone2Done = 0;
  let runsDone = 0;
  for (const row of inWeek) {
    if (isSessionLog(row)) {
      if (STRENGTH_KEYS.has(row.data.sessionKey as SessionKey)) strengthDone += 1;
    } else if (isRunLog(row)) {
      runsDone += 1;
    } else if (isXtrainLog(row) && AEROBIC_RE.test(row.data.modality)) {
      zone2Done += 1;
    }
  }

  // Watch-only work. Strength follows the weekly-floor rule: once per day, and
  // not at all on a day that already has a Volt lift log (same workout).
  const watchInWeek = watch.filter((w) => days.includes(w.date));
  const liftDays = new Set(
    inWeek.filter((r) => isSessionLog(r) && STRENGTH_KEYS.has(r.data.sessionKey as SessionKey)).map((r) => r.logged_at),
  );
  // Watch strength from both paths: unlinked Watch workouts, and the
  // "Watch-only strength" logs a Health import writes (the weekly floor counts
  // those too). Once per day, never on a day with a Volt lift log.
  const watchLiftDays = new Set(
    [
      ...watchInWeek.filter((w) => watchKind(w) === "strength").map((w) => w.date),
      ...inWeek.filter((r) => isXtrainLog(r) && isWatchOnlyStrength(r.data)).map((r) => r.logged_at),
    ].filter((d) => !liftDays.has(d)),
  );
  strengthDone += watchLiftDays.size;
  // A Watch run or ride on a day she also logged one in Volt is that same
  // workout: don't count it twice.
  const runDays = new Set(inWeek.filter(isRunLog).map((r) => r.logged_at));
  const aerobicDays = new Set(
    inWeek.filter((r) => isXtrainLog(r) && AEROBIC_RE.test(r.data.modality)).map((r) => r.logged_at),
  );
  for (const w of watchInWeek) {
    const kind = watchKind(w);
    if (kind === "run") {
      if (!runDays.has(w.date)) runsDone += 1;
    } else if (kind === "aerobic") {
      if (!aerobicDays.has(w.date)) zone2Done += 1;
    }
  }

  const active = new Set([...inWeek.map((l) => l.logged_at), ...watchInWeek.map((w) => w.date)]);
  const hits = days.map((d) => active.has(d));
  // Rest = days already finished this week with nothing logged. Today is still in
  // progress, so it doesn't count as a rest day yet (a past week counts all 7).
  let restDays = 0;
  for (const d of days) {
    if (d >= todayIso) break;
    if (!active.has(d)) restDays += 1;
  }

  return {
    weekStart,
    label: weekLabel(weekStart, now),
    isCurrent: weekStart === weekMonday(0, now),
    strengthDone,
    zone2Done,
    runsDone,
    aerobicDone: zone2Done + runsDone,
    restDays,
    hits,
    activeDays: active.size,
  };
}

export type DayItem = {
  label: string;
  minutes: number | null;
  /** Which row it fills: strength, aerobic (runs included), or neither. */
  kind: "strength" | "aerobic" | "other";
};

export type WeekDay = {
  date: string;
  /** "Mon" … "Sun" */
  dow: string;
  items: DayItem[];
  isToday: boolean;
  isFuture: boolean;
};

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * What each day of one Monday–Sunday week was, for the day strip on the week
 * card. Built by the same rules as weekMix: Watch workouts that are a same-day
 * Volt log of the same kind are left out, and an item's kind is the row it
 * fills (a yoga class fills none, but the day still moved).
 */
export function weekDays(
  logs: LogRow[],
  weekStart: string,
  now: Date = new Date(),
  watch: WatchWorkout[] = [],
  labels: Partial<Record<string, string>> = {},
): WeekDay[] {
  const todayIso = isoLocal(now);
  const start = new Date(weekStart + "T12:00:00");
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return isoLocal(d);
  });
  const inWeek = new Set(dates);
  const byDay = new Map<string, DayItem[]>(dates.map((d) => [d, []]));
  const ordered = logs
    .filter((l) => inWeek.has(l.logged_at))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of ordered) {
    const items = byDay.get(r.logged_at)!;
    if (isSessionLog(r)) {
      const key = r.data.sessionKey as SessionKey;
      items.push({
        // Same order as the log view: a past session keeps the name it had.
        label: r.data.sessionLabel || SESSIONS[key]?.label || labels[key] || key,
        minutes: r.data.durationMin ?? null,
        kind: STRENGTH_KEYS.has(key) ? "strength" : "other",
      });
    } else if (isRunLog(r)) {
      const mi = Number(r.data.run_dist);
      items.push({ label: Number.isFinite(mi) && mi > 0 ? `Run ${mi} mi` : "Run", minutes: null, kind: "aerobic" });
    } else if (isXtrainLog(r)) {
      const minutes = Number(r.data.duration);
      items.push({
        label: isWatchOnlyStrength(r.data) ? "Strength" : r.data.modality || "Cross-training",
        minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
        kind: isWatchOnlyStrength(r.data) ? "strength" : AEROBIC_RE.test(r.data.modality) ? "aerobic" : "other",
      });
    }
  }
  const watchInWeek = watchNotLogged(logs, watch.filter((w) => inWeek.has(w.date))).sort((a, b) =>
    (a.startedAt ?? "").localeCompare(b.startedAt ?? ""),
  );
  for (const w of watchInWeek) {
    const kind = watchKind(w);
    byDay.get(w.date)!.push({
      label: watchLabel(w),
      minutes: w.minutes ? Math.round(w.minutes) : null,
      kind: kind === "run" ? "aerobic" : kind,
    });
  }
  return dates.map((date, i) => ({
    date,
    dow: DOW[i],
    items: byDay.get(date)!,
    isToday: date === todayIso,
    isFuture: date > todayIso,
  }));
}

/** The mark in a day's box: S if it held a lift, A if aerobic work, both
 *  ("S A") on a day with both, else the first letter of what it was (Y for
 *  yoga, Sa for sauna) in outline. Null on a day with nothing. The rows count sessions, so
 *  two walks in a day add 2 to Aerobic and still show one A. */
export function dayGlyph(day: WeekDay): { letter: string; counted: boolean } | null {
  if (!day.items.length) return null;
  const marks = [
    day.items.some((i) => i.kind === "strength") ? "S" : null,
    day.items.some((i) => i.kind === "aerobic") ? "A" : null,
  ].filter(Boolean);
  if (marks.length) return { letter: marks.join(" "), counted: true };
  // A name starting with S or A (Sauna) gets two letters, so it can't read
  // as Strength or Aerobic.
  const name = day.items[0].label.trim();
  const first = (name[0] ?? "•").toUpperCase();
  return { letter: first === "S" || first === "A" ? first + (name[1] ?? "").toLowerCase() : first, counted: false };
}

/** "Yoga 20m + 35m", "Full Body A 52m · Yoga 20m": same names grouped. */
export function dayLine(day: WeekDay): string {
  const groups = new Map<string, (number | null)[]>();
  for (const i of day.items) groups.set(i.label, [...(groups.get(i.label) ?? []), i.minutes]);
  return [...groups.entries()]
    .map(([label, mins]) => {
      const known = mins.filter((m): m is number => m != null);
      const extra = mins.length - known.length;
      const times = known.map((m) => `${m}m`).join(" + ");
      const count = !known.length && mins.length > 1 ? ` ×${mins.length}` : extra && known.length ? ` +${extra}` : "";
      return `${label}${times ? ` ${times}` : ""}${count}`;
    })
    .join(" · ");
}

/** Every week from the earliest log to now, newest first — for the history list. */
export function listWeekSummaries(logs: LogRow[], now: Date = new Date(), watch: WatchWorkout[] = []): WeekMix[] {
  const current = weekMonday(0, now);
  const dates = [...logs.map((l) => l.logged_at), ...watch.map((w) => w.date)];
  if (dates.length === 0) return [weekMix(logs, current, now, watch)];
  const earliest = dates.reduce((m, d) => (d < m ? d : m), dates[0]);
  const earliestMon = weekOf(earliest);
  const out: WeekMix[] = [];
  let cursor = current;
  // Guard against a bad date sending this unbounded.
  for (let i = 0; i < 520 && cursor >= earliestMon; i++) {
    out.push(weekMix(logs, cursor, now, watch));
    const d = new Date(cursor + "T12:00:00");
    d.setDate(d.getDate() - 7);
    cursor = isoLocal(d);
  }
  return out;
}

/**
 * Distinct days with any log in the last `days` days, inclusive of today. A
 * guilt-free momentum stat — a rolling count that reflects how much she's been
 * moving without any streak to "break." Local dates, matching logged_at.
 */
export function activeDaysInWindow(
  logs: LogRow[],
  days: number,
  now: Date = new Date(),
  /** Other days with activity on record (Watch workouts with no log). */
  extraDates: string[] = [],
): number {
  const start = new Date(now);
  start.setDate(start.getDate() - (days - 1));
  const startIso = isoLocal(start);
  const todayIso = isoLocal(now);
  const seen = new Set<string>();
  for (const d of [...logs.map((r) => r.logged_at), ...extraDates]) {
    if (d >= startIso && d <= todayIso) seen.add(d);
  }
  return seen.size;
}

// The single highest-leverage move toward her goals, given this week's mix.
// Framed as opportunity, never obligation — and NOT ankle-gated (that gate was
// removed by her choice; the run judgment is hers). Plain language, no calorie
// or restriction framing. Returns null when the week is already well-shaped.
export type NextMove = { tag: string; text: string } | null;

export function nextMove(
  c: TrainingCycle,
  now: Date = new Date(),
  /** The plan's next workout and home fallback, by name. */
  next?: { label: string; home?: string | null },
  /** Hours required between strength sessions. */
  minHours = 48,
): NextMove {
  // Only nudge a run when the phase actually programs one. In the strength
  // restart runs are paused, so the app must not suggest one.
  if (c.runTarget > 0 && c.runsDone === 0) {
    return {
      tag: "run",
      text: "No run yet this week. An easy 2 is the one thing that grows your aerobic base and run durability.",
    };
  }
  // Ask only for what the spacing rule can still fit before Sunday ends: a
  // Saturday nudge for two sessions 48h apart can't be met. The spacing is the
  // plan's, measured from the last session's start.
  const weekEnd = new Date(now);
  weekEnd.setDate(weekEnd.getDate() + ((7 - weekEnd.getDay()) % 7));
  weekEnd.setHours(23, 59, 59, 999);
  const opensAt = c.lastStrengthAt && minHours > 0 ? new Date(Date.parse(c.lastStrengthAt) + minHours * 3_600_000) : null;
  const spacingOk = !opensAt || opensAt.getTime() <= now.getTime();
  const from = spacingOk ? now : opensAt!;
  const fits =
    minHours <= 0
      ? c.strengthTarget
      : from.getTime() > weekEnd.getTime()
        ? 0
        : 1 + Math.floor((weekEnd.getTime() - from.getTime()) / (minHours * 3_600_000));
  // Nothing more fits this week: skip the lift nudge, but an easy aerobic day
  // may still be what the week is missing.
  if (c.strengthDone < c.strengthTarget && fits > 0) {
    const want = c.strengthTarget - c.strengthDone;
    const gap = Math.min(want, fits);
    const count = `${gap} more strength session${gap === 1 ? "" : "s"}`;
    const fitWord = gap < want ? ` still ${gap === 1 ? "fits" : "fit"}` : "";
    if (!spacingOk && opensAt) {
      return {
        tag: "lift",
        text: `${count}${fitWord} this week. The next one opens ${formatOpensAt(opensAt.toISOString(), now)}, ${minHours} hours after the last.`,
      };
    }
    const where = next
      ? `${next.label} at the gym${next.home ? `, or the ${next.home.toLowerCase()} if you can't get there` : ""}`
      : `${c.nextStrength} is next in the rotation`;
    return {
      tag: "lift",
      text: gap < want ? `${count}${fitWord} this week: ${where}.` : `${count} ${gap === 1 ? "rounds" : "round"} out your week: ${where}.`,
    };
  }
  if (c.aerobicDone < c.zone2Min) {
    return {
      tag: "easy",
      text: `Room for ${c.aerobicDone === 0 ? "an" : "one more"} easy aerobic day: bike, swim, or a walk.`,
    };
  }
  return null; // week's in good shape; say nothing rather than manufacture a nudge
}
