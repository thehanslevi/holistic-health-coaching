import { sessionDuration, type SessionKey } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { STRENGTH_SESSION_KEYS, defaultPlanConfig, type PlanConfig } from "@/lib/plan";
import { sessionModeOf } from "@/lib/log-view";
import { isWatchOnlyStrength } from "@/lib/format";
import { isSessionLog, isXtrainLog, type LogRow, type SessionMode } from "@/lib/types";

// When the next workout is, and how the week is going against its floor.
//
// There is only ever ONE next workout. It's computed — from the last strength
// session, the plan's spacing and preferred days — not stored as a row, so a
// move can't leave a duplicate behind. A move is an append-only note ("next
// workout → Thu") that holds until a strength session is logged after it.
// Moving never adds to the week's target and never carries a make-up into next
// week: the floor is a fixed number per Mon–Sun week, counted from what was
// actually done.
//
// Pure; dates are her local calendar dates (ISO).

export type ScheduleMove = {
  id: string;
  created_at: string;
  plan_id: string | null;
  session_key: string;
  from_date: string | null;
  to_date: string;
};

export type NextWorkout = {
  sessionKey: SessionKey;
  label: string;
  date: string;
  /** Why this date: spacing rule, a preferred day, or she moved it. */
  why: "today" | "spacing" | "preferred" | "moved";
  movedFrom: string | null;
  /** Estimated minutes: the full workout, and the short version if configured. */
  minutes: number;
  shortMinutes: number | null;
  /** Earliest start allowed by spacing (ISO timestamp), when that's what decides. */
  opensAt: string | null;
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (isoDate: string, n: number) => {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
/** 0 = Mon … 6 = Sun. */
export const weekday = (isoDate: string) => (new Date(`${isoDate}T12:00:00`).getDay() + 6) % 7;
export const mondayOf = (isoDate: string) => addDays(isoDate, -weekday(isoDate));

/** Strength sessions only — any phase's gym day, the short version, home. */
export function isStrengthLog(r: LogRow): boolean {
  return isSessionLog(r) && STRENGTH_SESSION_KEYS.includes(r.data.sessionKey as SessionKey);
}

// ─── Wall-clock time in a named zone ─────────────────────────────────────────
// The phone runs this in Hannah's own timezone, where local getters are right.
// The server (Vercel) runs in UTC, so the morning push passes her zone: without
// it, a Tuesday-evening session's 48h window opened on the wrong calendar day.

/** The instant when the wall clock reads hh:00 on dateISO (in `zone`, else locally). */
function wallInstant(dateISO: string, hh: number, zone?: string): Date {
  if (!zone) return new Date(`${dateISO}T${String(hh).padStart(2, "0")}:00:00`);
  const [y, m, d] = dateISO.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return new Date(guess - (shown - guess));
}

/** The calendar date of an instant (in `zone`, else locally). */
function dateOf(d: Date, zone?: string): string {
  if (!zone) return iso(d);
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Roughly when a strength session started: its save time minus its length
 *  (or the evening of its date when it was logged later). Errs late = more rest. */
function startOf(r: LogRow, zone?: string): Date {
  const created = new Date(r.created_at);
  const filed = wallInstant(r.logged_at, 0, zone).getTime();
  if (created.getTime() >= filed - 6 * 3_600_000 && created.getTime() <= filed + 32 * 3_600_000) {
    const mins = Number((r.data as { durationMin?: number }).durationMin) || 45;
    return new Date(created.getTime() - mins * 60_000);
  }
  return wallInstant(r.logged_at, 20, zone);
}

export function nextWorkout(input: {
  logs: LogRow[];
  sessions: ProgramSessions;
  config?: PlanConfig;
  moves?: ScheduleMove[];
  today: string;
  now?: Date;
  /** IANA zone for calendar dates and wall times. Omit on the phone (local is
   *  right there); pass the athlete's zone on the server. */
  zone?: string;
}): NextWorkout {
  const config = input.config ?? defaultPlanConfig();
  const now = input.now ?? wallInstant(input.today, 8, input.zone);
  // Next in the rotation after the last full workout of it she did.
  const seq = config.sequence.length ? config.sequence : [config.fullSession];
  const lastInSeq = [...input.logs]
    .filter((r) => isSessionLog(r) && seq.includes(r.data.sessionKey as SessionKey) && sessionModeOf(r.data) === "full")
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at))[0];
  const i = lastInSeq ? seq.indexOf((lastInSeq.data as { sessionKey: SessionKey }).sessionKey) : -1;
  const key = seq[(i + 1) % seq.length];
  const full = input.sessions[key];
  const short = config.shortSession ? input.sessions[config.shortSession] : null;
  const minutes = sessionDuration(full?.exercises ?? []).normal;
  const shortMinutes = short ? sessionDuration(short.exercises).normal : null;

  const last = [...input.logs]
    .filter(isStrengthLog)
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at) || b.created_at.localeCompare(a.created_at))[0];

  // A move holds until a strength session is logged after it was made.
  const liveMove = (input.moves ?? [])
    .filter((m) => !last || m.created_at > last.created_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  let opensAt: Date | null = null;
  let date = input.today;
  let why: NextWorkout["why"] = "today";
  if (last) {
    opensAt = new Date(startOf(last, input.zone).getTime() + config.schedule.minHoursBetween * 3_600_000);
    const openDay = dateOf(opensAt, input.zone);
    if (openDay > date) {
      date = openDay;
      why = "spacing";
    }
  }
  if (config.schedule.preferredDays.length) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(date, i);
      if (config.schedule.preferredDays.includes(weekday(d))) {
        if (i > 0) why = "preferred";
        date = d;
        break;
      }
    }
  }
  let movedFrom: string | null = null;
  // A move to a day that's already gone (and nothing logged since) no longer
  // binds: the next workout is simply the next one, no catch-up.
  if (liveMove && liveMove.to_date >= input.today) {
    movedFrom = date;
    date = liveMove.to_date;
    why = "moved";
  }

  return {
    sessionKey: key,
    label: full?.label ?? key,
    date,
    why,
    movedFrom: movedFrom && movedFrom !== date ? movedFrom : null,
    minutes,
    shortMinutes,
    opensAt: opensAt && opensAt.getTime() > now.getTime() ? opensAt.toISOString() : null,
  };
}

// ─── Weekly floor ────────────────────────────────────────────────────────────

export type FloorEntry = {
  /** Log id (or workout key for watch-only). One entry per session, ever. */
  id: string;
  date: string;
  mode: SessionMode | "watch";
  label: string;
};

export type WeeklyFloor = {
  weekStart: string;
  target: number;
  /** Sessions that count, each once. */
  counted: FloorEntry[];
  done: number;
  full: number;
  short: number;
  home: number;
  /** Strength on the Watch with no lift log behind it. */
  watchOnly: number;
  met: boolean;
};

/**
 * Strength sessions in one Mon–Sun week against the plan's floor. Every Volt
 * strength session counts exactly once whatever its mode — a short or home
 * session is a session for the habit, labelled as what it was. A watch-only
 * strength workout counts too, unless a Volt strength session was logged the
 * same day (then it's the same workout, not a second one).
 */
export function weeklyFloor(input: {
  logs: LogRow[];
  config?: PlanConfig;
  weekStart: string;
  /** Watch strength workouts not linked to any log (from hrl_workouts). */
  watchStrength?: { key: string; date: string }[];
  labels?: Partial<Record<string, string>>;
}): WeeklyFloor {
  const config = input.config ?? defaultPlanConfig();
  const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(input.weekStart, i)));
  const seen = new Set<string>();
  const counted: FloorEntry[] = [];
  const voltDays = new Set<string>();

  for (const r of input.logs) {
    if (!days.has(r.logged_at) || !isStrengthLog(r) || seen.has(r.id)) continue;
    seen.add(r.id);
    const d = r.data as { sessionKey: string; mode?: SessionMode; sessionLabel?: string };
    const mode = sessionModeOf(d);
    voltDays.add(r.logged_at);
    counted.push({ id: r.id, date: r.logged_at, mode, label: d.sessionLabel ?? input.labels?.[d.sessionKey] ?? d.sessionKey });
  }
  const watch = [
    ...(input.watchStrength ?? []),
    ...input.logs
      .filter((r) => isXtrainLog(r) && isWatchOnlyStrength(r.data))
      .map((r) => ({ key: (r.data as { source_workout?: string }).source_workout ?? r.id, date: r.logged_at, logId: r.id })),
  ];
  // Watch-only strength counts once a day (decisions.md), like the week card.
  const watchDays = new Set<string>();
  for (const w of watch) {
    if (!days.has(w.date) || voltDays.has(w.date) || watchDays.has(w.date) || seen.has(w.key)) continue;
    seen.add(w.key);
    watchDays.add(w.date);
    if ("logId" in w && w.logId) seen.add(w.logId as string);
    counted.push({ id: w.key, date: w.date, mode: "watch", label: "Strength (watch only)" });
  }
  counted.sort((a, b) => a.date.localeCompare(b.date));
  const n = (m: FloorEntry["mode"]) => counted.filter((c) => c.mode === m).length;
  const target = config.schedule.strengthPerWeek;
  return {
    weekStart: input.weekStart,
    target,
    counted,
    done: counted.length,
    full: n("full"),
    short: n("short"),
    home: n("home"),
    watchOnly: n("watch"),
    met: counted.length >= target,
  };
}
