// The coached plan as the app reads it (2026-11-18, direction A, "the sheet").
//
// What's stored (hrl_blocks, hrl_plan_sessions, hrl_plan_rewrites), how a week
// reads on the sheet with the coach's changes marked in red pen, how a rewrite
// is compared with what the plan had, and how a planned strength session
// becomes a workout in the logger. Pure, so the phone and the server share it
// and the tests can run it.

import type { Exercise, Session, SessionKey } from "@/lib/program";
import { addDaysISO, daysBetween, mondayOfISO, substanceOf, type BlockDraft, type PlannedDay, type PlannedLift } from "@/lib/week-plan";

export type PlanSessionStatus = "planned" | "done" | "partial" | "missed" | "replaced";

/** One planned session, as stored. */
export type PlanSession = PlannedDay & {
  id: string;
  /** Its place in the day: 1 first, 2 second. */
  slot: number;
  status: PlanSessionStatus;
  logId: string | null;
  /** The write that put it here (the first week, or a rewrite). */
  rewriteId: string | null;
  replacedBy: string | null;
};

export type PlanBlock = BlockDraft & { id: string; status: "active" | "done" | "replaced" };

/** One change a rewrite made: a session swapped, added or taken out. */
export type PlanChange = {
  before: string | null;
  after: string | null;
  date: string;
  why: string;
  /** She put it back. */
  undone?: boolean;
};

export type RewriteTrigger = "first" | "logged" | "missed" | "her_change" | "weekly";

export type PlanRewrite = {
  id: string;
  createdAt: string;
  trigger: RewriteTrigger;
  triggerRef: string | null;
  status: "running" | "applied" | "failed";
  from: string;
  to: string;
  note: string | null;
  changes: PlanChange[];
  error: string | null;
  finishedAt: string | null;
};

/** What the app loads: the block, the live sessions in view, the sessions they
 *  replaced (for the red pen), and recent rewrites. */
export type PlanState = {
  block: PlanBlock | null;
  sessions: PlanSession[];
  replaced: PlanSession[];
  rewrites: PlanRewrite[];
  /** The four rotating workouts as they'd be today, so she can do any of
   *  them whatever the plan has on the day (2026-11-23). */
  workouts?: { key: string; title: string; minutes: number | null; lifts: PlannedLift[] }[];
};

export const EMPTY_PLAN: PlanState = { block: null, sessions: [], replaced: [], rewrites: [] };

// ─── Reading a week ───────────────────────────────────────────────────────────

/** A red-pen mark on the sheet: what the plan had, what it says now, and why. */
export type RedPen = {
  kind: "changed" | "added" | "removed";
  date: string;
  before: PlanSession | null;
  after: PlanSession | null;
  why: string;
  rewriteId: string;
  /** Index of the change in its rewrite, for "put it back". */
  index: number;
  /** When the rewrite ran and what set it off. */
  at: string;
  trigger: RewriteTrigger;
};

export type SheetDay = { date: string; sessions: PlanSession[]; marks: RedPen[] };

const bySlot = (a: PlanSession, b: PlanSession) => a.date.localeCompare(b.date) || a.slot - b.slot;

/** Every change still standing, newest rewrite first. The first week's write
 *  and each new week's aren't changes: they are the plan. */
export function redPen(state: PlanState): RedPen[] {
  const live = new Map(state.sessions.map((s) => [s.id, s]));
  const old = new Map(state.replaced.map((s) => [s.id, s]));
  const out: RedPen[] = [];
  const rewrites = [...state.rewrites].filter((r) => r.status === "applied" && r.trigger !== "first" && r.trigger !== "weekly").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const r of rewrites) {
    r.changes.forEach((c, index) => {
      if (c.undone) return;
      const after = c.after ? (live.get(c.after) ?? null) : null;
      const before = c.before ? (old.get(c.before) ?? live.get(c.before) ?? null) : null;
      // A later change already replaced this one's result: the later mark tells it.
      if (c.after && !after) return;
      const kind = c.before && c.after ? "changed" : c.after ? "added" : "removed";
      if (kind === "removed" && !before) return;
      out.push({ kind, date: c.date, before, after, why: c.why, rewriteId: r.id, index, at: r.createdAt, trigger: r.trigger });
    });
  }
  return out;
}

/** Monday to Sunday of the week holding `iso`, each date with its sessions in
 *  order and its red-pen marks. */
export function sheetWeek(state: PlanState, iso: string): SheetDay[] {
  const monday = mondayOfISO(iso);
  const marks = redPen(state);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDaysISO(monday, i);
    return {
      date,
      sessions: state.sessions.filter((s) => s.date === date && s.status !== "replaced").sort(bySlot),
      marks: marks.filter((m) => m.date === date),
    };
  });
}

/** Week of the block a date falls in, 1-based; null outside the block. */
export function blockWeekOf(block: Pick<BlockDraft, "startsOn" | "weeks"> | null, iso: string): number | null {
  if (!block) return null;
  const w = Math.floor(daysBetween(block.startsOn, iso) / 7) + 1;
  return w >= 1 && w <= block.weeks ? w : null;
}

/** Planned minutes in a week, rest left out. */
export function sheetMinutes(days: SheetDay[]): number {
  return days.reduce((m, d) => m + d.sessions.reduce((n, s) => n + (s.discipline === "rest" ? 0 : (s.minutes ?? 0)), 0), 0);
}

export function hoursText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** "Run 25 · 5/10", "Full body B", "Zone 2 bike 95": a session on one line. */
export function sessionLine(s: Pick<PlannedDay, "discipline" | "title" | "minutes" | "activity">): string {
  if (s.discipline === "rest") return "Rest";
  if (s.discipline === "strength") return s.title;
  const name = s.discipline === "run" ? "Run" : s.title || s.activity || "Activity";
  return s.minutes ? `${name} ${s.minutes}` : name;
}

/** The effort out of 10 a session names, as "5/10"; null when it names none. */
export function effortOf(s: Pick<PlannedDay, "detail" | "title">): string | null {
  const t = `${s.title ?? ""} ${s.detail ?? ""}`;
  const m = t.match(/(\d+(?:\s*[–-]\s*\d+)?)\s*(?:\/|out of)\s*10\b/i) ?? t.match(/\beffort (?:of )?(\d+(?:\s*[–-]\s*\d+)?)/i);
  return m ? `${m[1].replace(/\s+/g, "")}/10` : null;
}

// ─── Rewrites ─────────────────────────────────────────────────────────────────

export type RewritePlan = {
  keep: PlanSession[];
  replace: { before: PlanSession; after: PlannedDay; slot: number; why: string }[];
  add: { after: PlannedDay; slot: number; why: string }[];
  remove: { before: PlanSession; why: string }[];
};

/**
 * Compare the coach's rewrite of [from, to] with what the plan has there now.
 * Only sessions still planned can change: done, partial and missed ones are
 * her record. A session that asks the same of her keeps its row; one that
 * differs is replaced, with the coach's reason.
 */
export function planRewrite(current: PlanSession[], draft: PlannedDay[], from: string, to: string): RewritePlan {
  const out: RewritePlan = { keep: [], replace: [], add: [], remove: [] };
  const dates = [...new Set([...current.map((s) => s.date), ...draft.map((d) => d.date)])].filter((d) => d >= from && d <= to).sort();
  for (const date of dates) {
    const onDate = current.filter((s) => s.date === date && s.status !== "replaced").sort(bySlot);
    const olds = onDate.filter((s) => s.status === "planned");
    const news = draft.filter((d) => d.date === date);
    const dayWhy = news.map((n) => n.changeWhy?.trim()).find(Boolean) ?? "";
    let nextSlot = Math.max(0, ...onDate.map((s) => s.slot)) + 1;
    const n = Math.max(olds.length, news.length);
    for (let i = 0; i < n; i++) {
      const before = olds[i];
      const after = news[i];
      if (before && after) {
        if (substanceOf(before) === substanceOf(after)) out.keep.push(before);
        else out.replace.push({ before, after, slot: before.slot, why: after.changeWhy?.trim() || dayWhy });
      } else if (after) {
        out.add.push({ after, slot: Math.min(3, nextSlot++), why: after.changeWhy?.trim() || dayWhy });
      } else if (before) {
        out.remove.push({ before, why: dayWhy });
      }
    }
  }
  return out;
}

// ─── Adjusting without the model (2026-11-23) ─────────────────────────────────
// The plan used to change only when the coach rewrote it, and when the API was
// cut off it froze: a B done Friday left the plan showing B on Monday. These
// rules need no model.

/** The rotation workout a strength session is ("Full Body B" → "B"). */
export function workoutKeyOf(title: string | undefined): string | null {
  const last = (title ?? "").trim().split(/\s+/).pop() ?? "";
  return /^[A-Z]$/.test(last) ? last : null;
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekdayOf = (iso: string) => WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/**
 * The next strength session is the workout after the last one she did, in
 * `keys` order (A → B → C → D → A). Planned strength sessions from `from` on
 * that break the order take the right workout's content: from `make` when
 * given (the four rotating workouts), else copied from the plan's own session
 * of that workout. Returns only the sessions that change.
 */
export function resequence(
  sessions: PlanSession[],
  last: { key: string; date: string } | null,
  from: string,
  keys: string[] = ["A", "B"],
  /** Sessions she put back after a reorder: they stay as they are. */
  kept: Set<string> = new Set(),
  /** Builds workout `key` for the session on `date`. */
  make?: (key: string, date: string) => Pick<PlannedDay, "title" | "minutes" | "lifts" | "care"> | null,
): { before: PlanSession; after: PlannedDay }[] {
  if (!last || !keys.includes(last.key) || keys.length < 2) return [];
  const other = (k: string) => keys[(keys.indexOf(k) + 1) % keys.length];
  const live = sessions.filter((s) => s.status !== "replaced");
  const upcoming = live
    .filter((s) => s.discipline === "strength" && s.status === "planned" && s.date >= from && keys.includes(workoutKeyOf(s.title) ?? ""))
    .sort(bySlot);
  // Content for each workout: the nearest planned session of it, else any.
  const template = (key: string, date: string): Pick<PlannedDay, "title" | "minutes" | "lifts" | "care"> | undefined => {
    const made = make?.(key, date);
    if (made) return made;
    const pool = live.filter((s) => s.discipline === "strength" && workoutKeyOf(s.title) === key);
    const byDistance = (a: PlanSession, b: PlanSession) => Math.abs(daysBetween(date, a.date)) - Math.abs(daysBetween(date, b.date));
    return pool.filter((s) => s.status === "planned").sort(byDistance)[0] ?? pool.sort(byDistance)[0];
  };
  const out: { before: PlanSession; after: PlannedDay }[] = [];
  let prev = last.key;
  upcoming.forEach((s, i) => {
    if (kept.has(s.id)) {
      prev = workoutKeyOf(s.title) ?? prev;
      return;
    }
    const want = other(prev);
    if (workoutKeyOf(s.title) !== want) {
      const t = template(want, s.date);
      if (t) {
        const why = i === 0 ? `You did ${last.key} on ${weekdayOf(last.date)}, so ${want} comes next.` : `${want} follows ${prev} in the rotation.`;
        out.push({
          before: s,
          after: {
            date: s.date,
            discipline: "strength",
            title: t.title,
            key: s.key,
            minutes: t.minutes ?? s.minutes,
            purpose: why,
            ...(t.lifts ? { lifts: t.lifts } : {}),
            ...((t.care ?? s.care) ? { care: t.care ?? s.care } : {}),
            changeWhy: why,
          },
        });
      }
    }
    prev = want;
  });
  return out;
}

/** What a logged or Watch workout matches in the plan: same kind, same
 *  Monday–Sunday week, the closest date first, still planned or marked missed.
 *  Strength done on another day must be the same workout (A for A). */
export function matchSession(
  sessions: PlanSession[],
  done: { date: string; kind: string; workoutKey?: string | null; anyDay?: boolean },
  fits: (s: PlanSession) => boolean,
  taken: Set<string> = new Set(),
): PlanSession | null {
  const monday = mondayOfISO(done.date);
  const sunday = addDaysISO(monday, 6);
  const open = sessions.filter(
    (s) => (s.status === "planned" || s.status === "missed") && !taken.has(s.id) && s.date >= monday && s.date <= sunday && fits(s),
  );
  const sameDay = open.filter((s) => s.date === done.date).sort(bySlot);
  if (sameDay.length) return sameDay[0];
  if (done.anyDay === false) return null;
  const other = open
    .filter((s) => (done.kind === "strength" ? !!done.workoutKey && workoutKeyOf(s.title) === done.workoutKey : true))
    .sort((a, b) => Math.abs(daysBetween(done.date, a.date)) - Math.abs(daysBetween(done.date, b.date)) || a.date.localeCompare(b.date));
  return other[0] ?? null;
}

/** Days a rewrite covers: from the day it was set off (when something on that
 *  day is still to do) through Sunday. Null when nothing is left this week. */
export function rewriteRange(sessions: PlanSession[], date: string): { from: string; to: string } | null {
  const sunday = addDaysISO(mondayOfISO(date), 6);
  const leftToday = sessions.some((s) => s.date === date && s.status === "planned");
  const from = leftToday ? date : addDaysISO(date, 1);
  return from <= sunday ? { from, to: sunday } : null;
}

// ─── The logger ───────────────────────────────────────────────────────────────

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** The rotation workout a planned strength session logs under ("Full Body B" →
 *  B), so the record and the old progression read it the same way. */
export function sessionKeyFor(title: string, sequence: SessionKey[], fallback: SessionKey): SessionKey {
  const last = title.trim().split(/\s+/).pop()?.toUpperCase();
  return (sequence as string[]).includes(last ?? "") ? (last as SessionKey) : fallback;
}

/**
 * A planned strength session as a workout for the logger: the lifts in the
 * coach's order, with its sets, reps and targets. A lift the program knows
 * keeps everything the program knows about it (how it's loaded, its step, its
 * variants); the plan's numbers and reason win.
 */
export function plannedWorkout(ps: Pick<PlanSession, "title" | "purpose" | "lifts" | "care">, program: Partial<Record<SessionKey, Session>>): Session {
  const known = new Map<string, Exercise>();
  for (const s of Object.values(program)) for (const e of s?.exercises ?? []) if (!known.has(e.id)) known.set(e.id, e);
  const exercises: Exercise[] = (ps.lifts ?? []).map((l) => {
    const base = l.exerciseId ? known.get(l.exerciseId) : undefined;
    const t = l.target ?? "";
    const loadType: Exercise["loadType"] = base?.loadType ?? (/assist/i.test(t) ? "assistance" : /bodyweight/i.test(t) ? "bodyweight" : /\bband\b/i.test(t) ? "band" : undefined);
    return {
      ...base,
      id: l.exerciseId ?? `x_${slug(l.name)}`,
      name: l.name,
      sets: l.sets,
      reps: l.reps,
      target: l.target,
      note: l.why ?? base?.note,
      tier: l.core ? "A" : "C",
      trial: false,
      weighted: base?.weighted ?? !(loadType === "bodyweight" || loadType === "band"),
      ...(loadType ? { loadType } : {}),
      ...(!base?.loadBasis && /per hand|\/\s*hand/i.test(t) ? { loadBasis: "per_hand" as const } : {}),
      ...(l.standIn ? { alternatives: [{ id: l.standIn.exerciseId ?? `x_${slug(l.standIn.name)}`, name: l.standIn.name, ...(l.standIn.target ? { note: l.standIn.target } : {}) }] } : {}),
    };
  });
  return {
    label: ps.title,
    // The logger prints this in capitals beside the time; the reason lives on Today.
    subtitle: "From your plan",
    exercises,
    cooldown: (ps.care ?? []).filter((c) => c.when === "after").map((c) => (c.dose ? `${c.name} (${c.dose})` : c.name)),
  };
}
