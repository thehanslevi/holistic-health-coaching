import { SESSIONS, SESSION_ORDER, type Exercise, type SessionKey } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { EXERCISE_ARCHIVE, humanizeId } from "@/lib/exercise-archive";
import type { ExerciseRecord, SessionLogData, SetEntry, SessionMode } from "@/lib/types";

// How a logged session reads back — built from the LOG, never from the plan.
//
// The rule this file exists to enforce: a completed workout shows exactly what
// she recorded. Every set in `data.sets` renders, whatever the template says
// today. The plan only ever supplies a name when the log didn't keep one, and
// the order when the log has none of its own. Change a template, cut its set
// count, retire a lift, switch plans — old sessions read the same.
//
// Pure and client-safe: history, the calendar, the coach's text, the CSV export
// and the weekly review all read sessions through here, so they can't disagree.

export type SetView = {
  /** 1-based set number as logged. */
  n: number;
  key: string;
  entry: SetEntry;
  /** "10 reps × 60 lb" — what was done, in words. */
  text: string;
  /** Beyond the planned set count (a repeated set). */
  extra: boolean;
};

export type ExerciseView = {
  id: string;
  name: string;
  /** Where the name came from: the log itself, a plan, the archive of retired
   *  lifts, or (last resort) the id. */
  nameSource: "log" | "plan" | "archive" | "id";
  record: ExerciseRecord | null;
  /** The dose planned that day, if the log recorded it. */
  planned: ExerciseRecord["planned"] | null;
  loadType: NonNullable<ExerciseRecord["loadType"]>;
  /** Working sets — the only ones that count for volume, PRs, comparisons. */
  sets: SetView[];
  /** Warm-up sets, logged separately (keys `${id}_w${n}`). */
  warmups: SetView[];
  skipped: boolean;
  skipReason?: string;
  substitutedFor?: { id: string; name: string };
  /** Added by her; not in the plan that day. */
  added?: boolean;
  /** Which version of the drill, by name, when the exercise offers versions. */
  variantName?: string;
};

export type SessionView = {
  sessionKey: string;
  label: string;
  mode: SessionMode;
  planName: string | null;
  exercises: ExerciseView[];
  /** Every non-empty set in the log, working + warm-up. Must equal the sets
   *  rendered. */
  filledSets: number;
};

const SET_KEY = /^(.*)_s(\d+)$/;
const WARM_KEY = /^(.*)_w(\d+)$/;

/** Does a logged set carry anything at all? */
export function isFilled(e: SetEntry | undefined | null): boolean {
  if (!e) return false;
  return [e.reps, e.weight, e.duration, e.assistWeight, e.holdSec, e.band].some(
    (v) => v != null && String(v).trim() !== "",
  );
}

/** Group a log's WORKING sets by exercise id, in set order. Warm-up sets
 *  (`_w` keys) are excluded — see warmupsByExercise. Malformed keys are kept
 *  (as set 1 of an exercise named by the key) rather than dropped. */
export function setsByExercise(sets: Record<string, SetEntry> | undefined): Map<string, { n: number; key: string; entry: SetEntry }[]> {
  const out = new Map<string, { n: number; key: string; entry: SetEntry }[]>();
  for (const [key, entry] of Object.entries(sets ?? {})) {
    if (!isFilled(entry) || WARM_KEY.test(key)) continue;
    const m = key.match(SET_KEY);
    const id = m ? m[1] : key;
    const n = m ? Number(m[2]) + 1 : 1;
    const list = out.get(id) ?? [];
    list.push({ n, key, entry });
    out.set(id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.n - b.n);
  return out;
}

function findIn(sessions: ProgramSessions, sessionKey: string, id: string): { ex: Exercise; position: number; own: boolean } | null {
  const own = sessions[sessionKey as SessionKey];
  if (own) {
    const i = own.exercises.findIndex((e) => e.id === id);
    if (i >= 0) return { ex: own.exercises[i], position: i, own: true };
  }
  for (const k of SESSION_ORDER) {
    const s = sessions[k];
    const i = s?.exercises.findIndex((e) => e.id === id) ?? -1;
    if (i >= 0) return { ex: s.exercises[i], position: 100 + i, own: false };
  }
  return null;
}

/** Warm-up sets by exercise id, in order. */
export function warmupsByExercise(sets: Record<string, SetEntry> | undefined): Map<string, { n: number; key: string; entry: SetEntry }[]> {
  const out = new Map<string, { n: number; key: string; entry: SetEntry }[]>();
  for (const [key, entry] of Object.entries(sets ?? {})) {
    const m = key.match(WARM_KEY);
    if (!m || !isFilled(entry)) continue;
    const list = out.get(m[1]) ?? [];
    list.push({ n: Number(m[2]) + 1, key, entry });
    out.set(m[1], list);
  }
  for (const list of out.values()) list.sort((a, b) => a.n - b.n);
  return out;
}

/** The exercise id a set key belongs to, working or warm-up. */
export const exerciseIdOfKey = (key: string) => key.replace(/_[sw]\d+$/, "");

const unitOf = (e: SetEntry) => e.unit ?? "lb";

/** "10 reps × 60 lb", "8 reps × 20 lb/hand", "6 reps · 55 lb assistance",
 *  "L · 10 reps · 2-sec hold · lightest loop band", "45 sec". */
export function setText(
  e: SetEntry,
  loadType: ExerciseView["loadType"] = "external",
  loadBasis: ExerciseRecord["loadBasis"] = "total",
): string {
  const parts: string[] = [];
  if (e.side) parts.push(e.side);
  if (e.reps) parts.push(`${e.reps} reps`);
  if (e.duration) parts.push(e.duration);
  if (e.weight) parts.push(`× ${e.weight} ${unitOf(e)}${loadBasis === "per_hand" ? "/hand" : ""}`);
  if (e.assistWeight) parts.push(`· ${e.assistWeight} ${unitOf(e)} assistance`);
  else if (loadType === "assistance" && e.reps) parts.push("(assistance not logged)");
  if (e.holdSec) parts.push(`· ${e.holdSec}-sec hold`);
  if (e.band) parts.push(`· ${e.band} band`);
  if (!e.weight && !e.assistWeight && !e.band && loadType === "bodyweight" && e.reps) parts.push("(bodyweight)");
  return parts.join(" ").replace(/^(L|R) /, "$1 · ").replace(/\s+·/g, " ·").trim();
}

/**
 * The knee scores, honestly. Logs before schemaVersion 2 had both fields
 * pre-filled with 0, so an old 0 is "never asked", not "no pain" — reading it
 * as zero turned every blank into a green light.
 */
export function kneeScores(d: Pick<SessionLogData, "kneeStart" | "kneeEnd" | "schemaVersion">): {
  start: number | null;
  end: number | null;
  /** True when the values are the legacy default, not answers. */
  legacyDefault: boolean;
} {
  const legacy = d.schemaVersion !== 2;
  const norm = (v: number | null | undefined): number | null =>
    v == null || Number.isNaN(Number(v)) ? null : Number(v);
  let start = norm(d.kneeStart);
  let end = norm(d.kneeEnd);
  const legacyDefault = legacy && (start ?? 0) === 0 && (end ?? 0) === 0;
  if (legacyDefault) {
    start = null;
    end = null;
  }
  return { start, end, legacyDefault };
}

export function sessionModeOf(d: Pick<SessionLogData, "mode" | "sessionKey">): SessionMode {
  if (d.mode) return d.mode;
  if (d.sessionKey === "H1") return "home";
  if (d.sessionKey === "S1") return "short";
  return "full";
}

/**
 * Everything one session log says, in order, from the log's own data.
 * `sessions` (the resolved program) is consulted only for names and ordering of
 * logs that predate per-exercise records.
 */
export function sessionView(data: SessionLogData, sessions: ProgramSessions = SESSIONS): SessionView {
  const grouped = setsByExercise(data.sets);
  const warm = warmupsByExercise(data.sets);
  const records = data.exercises ?? {};
  const ids = new Set<string>([...grouped.keys(), ...warm.keys(), ...Object.keys(records)]);

  const views: (ExerciseView & { sortKey: number })[] = [];
  for (const id of ids) {
    const rec = records[id] ?? null;
    // Names for exercises the log didn't record come from the fixed code
    // template first — an editable plan must never rename an old session's
    // lifts — and from the live plan only for lifts the template never had
    // (coach-added ones).
    const found = findIn(SESSIONS, data.sessionKey, id) ?? findIn(sessions, data.sessionKey, id);
    const archived = EXERCISE_ARCHIVE[id];

    let name: string;
    let nameSource: ExerciseView["nameSource"];
    if (rec?.name) {
      name = rec.name;
      nameSource = "log";
    } else if (found) {
      name = found.ex.name;
      nameSource = "plan";
    } else if (archived) {
      name = archived.name;
      nameSource = "archive";
    } else {
      name = humanizeId(id);
      nameSource = "id";
    }

    const loadType: ExerciseView["loadType"] =
      rec?.loadType ??
      found?.ex.loadType ??
      archived?.loadType ??
      (found?.ex.timed ? "timed" : found?.ex.weighted === false ? "bodyweight" : "external");
    const loadBasis = rec?.loadBasis ?? found?.ex.loadBasis ?? "total";
    const plannedSets = rec?.planned?.sets ?? null;

    const sets: SetView[] = (grouped.get(id) ?? []).map(({ n, key, entry }) => ({
      n,
      key,
      entry,
      text: setText(entry, loadType, loadBasis),
      extra: !!entry.extra || (plannedSets != null && n > plannedSets),
    }));
    const warmups: SetView[] = (warm.get(id) ?? []).map(({ n, key, entry }) => ({
      n,
      key,
      entry,
      text: setText(entry, loadType, loadBasis),
      extra: false,
    }));

    const variantKey = data.variants?.[id];
    const variantName = variantKey
      ? (found?.ex.variants?.find((v) => v.key === variantKey)?.name ?? variantKey)
      : undefined;

    // Order: the log's own position if it kept one; then the plan's order within
    // this session; then the archive's; then anything else, alphabetically.
    const pos = rec?.position;
    const sortKey =
      pos != null
        ? pos
        : found?.own
          ? found.position
          : archived && archived.session === data.sessionKey
            ? archived.position + 0.5
            : 1000 + (found?.position ?? 0);

    views.push({
      id,
      name,
      nameSource,
      record: rec,
      planned: rec?.planned ?? null,
      loadType,
      sets,
      warmups,
      skipped: !!rec?.skipped,
      skipReason: rec?.skipReason,
      substitutedFor: rec?.substitutedFor,
      ...(rec?.added ? { added: true } : {}),
      variantName,
      sortKey,
    });
  }
  views.sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));

  // Old logs didn't record their label; take it from the fixed code template
  // before the live plan, so editing a plan never relabels past sessions.
  const label =
    data.sessionLabel ??
    SESSIONS[data.sessionKey as SessionKey]?.label ??
    sessions[data.sessionKey as SessionKey]?.label ??
    data.sessionKey;

  let filled = 0;
  for (const list of grouped.values()) filled += list.length;
  for (const list of warm.values()) filled += list.length;

  return {
    sessionKey: data.sessionKey,
    label,
    mode: sessionModeOf(data),
    planName: data.planName ?? null,
    exercises: views.map(({ sortKey, ...v }) => {
      void sortKey;
      return v;
    }),
    filledSets: filled,
  };
}

/** "2 × 8–10 @ 20–25 lb per hand" — a planned dose in words. */
export function plannedText(p: ExerciseRecord["planned"] | null | undefined): string | null {
  if (!p) return null;
  return `${p.sets} × ${p.reps}${p.target ? ` @ ${p.target}` : ""}`;
}

export const MODE_LABEL: Record<SessionMode, string> = {
  full: "Full gym session",
  short: "Short gym version",
  home: "Home fallback",
};
