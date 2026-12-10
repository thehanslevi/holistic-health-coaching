import {
  ROLLING_TARGETS,
  SESSIONS,
  SESSION_ORDER,
  type Exercise,
  type Session,
  type SessionKey,
} from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";

// A plan's RULES, as data. The exercises live in the plan's program snapshot;
// this is everything else that used to be hard-coded in program.ts: which
// workout is the full gym day, the short and home versions, the weekly floor,
// spacing, the next-morning check, and how progression works.
//
// Pure and client-safe. A plan row with no config reads as the Phase 5 restart
// exactly as it shipped (defaultPlanConfig), so nothing changes until she edits.

export type LadderChange =
  | {
      kind: "add_exercise";
      exercise: {
        name: string;
        sets: number;
        reps: string;
        target: string;
        note?: string;
        tier?: "A" | "B" | "C";
        rest?: string;
        weighted?: boolean;
        loadType?: Exercise["loadType"];
      };
      /** Place it after this exercise id (else at the end). */
      afterId?: string;
      /** Regex (case-insensitive) on name or id that means "already added". */
      detect: string;
    }
  | {
      kind: "set_sets";
      /** Regex (case-insensitive) on name or id of the exercise to change. */
      match: string;
      sets: number;
    };

export type LadderStep = {
  key: string;
  /** Total well-tolerated FULL sessions before this step can be offered. */
  after: number;
  /** What she's offered, in plain words. */
  offer: string;
  /** The one change it makes to the full workout. */
  change: LadderChange;
};

/**
 * The athlete's week beyond strength: how many runs, rides and swims, the long
 * ride, rest days and total hours. Strength stays in `schedule.strengthPerWeek`.
 * null = no weekly structure set (every plan before Nov 18, 2026).
 */
export type WeekTargets = {
  runs: number;
  bike: number;
  /** Minutes that make one of the rides the long one. */
  longBikeMin: number;
  swim: [number, number];
  restDays: number;
  /** Total training hours in a full week, [low, high]. */
  hours: [number, number];
  /** Activities that stand in for a session of the week, by name from her
   *  activities (2026-11-18, her answers): a climb or a CrossFit class takes a
   *  strength session's place, dance takes a ride's or a swim's place, and
   *  Tabata is its own session on top of the week. Absent = none. */
  countsAs?: WeekCountsAs;
};

export type WeekCountsAs = {
  /** Takes one of the week's strength sessions. */
  strength: string[];
  /** Takes a ride's or a swim's place. */
  rideOrSwim: string[];
  /** Its own session on top of the week: not counted, not in the hours. */
  onTop: string[];
};

export type PlanConfig = {
  version: 1;
  /** The full gym workout. */
  fullSession: SessionKey;
  /** The short gym version (null = none configured). */
  shortSession: SessionKey | null;
  /** The home fallback (null = none configured). */
  homeSession: SessionKey | null;
  /** Full gym workouts in rotation order. One entry = the same workout every
   *  time (the restart); several = a rotation, next after the last one done. */
  sequence: SessionKey[];
  /** With no separate short workout: the short version is the NEXT workout's
   *  core (Tier A) lifts only. */
  shortCoreOnly: boolean;
  /** Plain-language rules of the plan, shown with it and given to the coach. */
  notes: string[];
  /** The week beyond strength, as she set it. */
  week?: WeekTargets | null;
  schedule: {
    /** Weekly floor: strength sessions per Mon–Sun week. Full, short and home
     *  each count once. */
    strengthPerWeek: number;
    /** Minimum hours from one strength session's start to the next. */
    minHoursBetween: number;
    /** Preferred weekdays, 0 = Mon … 6 = Sun. Empty = whenever spacing allows. */
    preferredDays: number[];
    /** Planned length of a full session in minutes, [low, high]. null = use the
     *  estimate from sets and rests. */
    targetMinutes: [number, number] | null;
  };
  check: {
    enabled: boolean;
    /** Sessions whose next morning gets the check. */
    sessions: SessionKey[];
    question: string;
  };
  progression: {
    /** "ladder" = one confirmed step at a time from a fixed list;
     *  "double" = reach the top of the rep range, then the smallest weight step,
     *  per lift (src/lib/progress.ts); "hold" = no changes offered. */
    mode: "ladder" | "double" | "hold";
    /** double: exposures at the top of the range (with minRir) before a step. */
    exposures: number;
    /** double: reps in reserve that count as "clean" for progressing. */
    minRir: number;
    /** double: reps in reserve that make one exposure enough ("obviously easy"). */
    easyRir: number;
    /** Hold progression while the next-morning check is unanswered. */
    requireCheck: boolean;
    /** Well-tolerated full sessions at the current dose before the next step. */
    atDoseMin: number;
    ladder: LadderStep[];
    /** Said once the ladder is done. */
    afterLadder: string;
  };
};

export const STAIRS_QUESTION = "How did your left knee feel on ordinary stairs this morning?";

/** The restart ladder as data — the same three steps Phase 5 shipped with. */
export const RESTART_LADDER_STEPS: LadderStep[] = [
  {
    key: "sit_to_stand",
    after: 2,
    offer:
      "Add a high-bench sit-to-stand: 1 × 6, bodyweight, both feet, 3 seconds to sit back down. Only if ordinary chair rises already feel steady. Everything else stays where it is that day.",
    change: {
      kind: "add_exercise",
      exercise: {
        name: "High-Bench Sit-to-Stand",
        sets: 1,
        reps: "6 reps",
        target: "Bodyweight",
        tier: "A",
        rest: "90 sec",
        weighted: false,
        loadType: "bodyweight",
        note: "High bench, both feet, stand up, then take 3 seconds to sit back down. Stop if the knee feels less reliable.",
      },
      afterId: "r1_glute_bridge",
      detect: "sit.?to.?stand",
    },
  },
  {
    key: "bridge_set2",
    after: 4,
    offer: "Add a second set of floor glute bridges (2 × 10, bodyweight).",
    change: { kind: "set_sets", match: "glute.?bridge", sets: 2 },
  },
  {
    key: "curl_set2",
    after: 6,
    offer: "Add a second set of leg curls (2 × 10, same weight, 2-second lower).",
    change: { kind: "set_sets", match: "leg.?curl", sets: 2 },
  },
];

export function defaultPlanConfig(): PlanConfig {
  return {
    version: 1,
    fullSession: "R1",
    shortSession: "S1",
    homeSession: "H1",
    sequence: ["R1"],
    shortCoreOnly: false,
    notes: [],
    schedule: {
      strengthPerWeek: ROLLING_TARGETS.strength,
      minHoursBetween: ROLLING_TARGETS.minHoursBetweenStrength,
      preferredDays: [],
      targetMinutes: null,
    },
    check: { enabled: true, sessions: ["R1"], question: STAIRS_QUESTION },
    progression: {
      mode: "ladder",
      requireCheck: true,
      atDoseMin: 2,
      exposures: 2,
      minRir: 2,
      easyRir: 5,
      ladder: RESTART_LADDER_STEPS.map((s) => structuredClone(s)),
      afterLadder:
        "All four main lifts are at two sets. Build toward 12 clean reps per set before adding any weight, then the smallest weight step, one lift at a time, each confirmed first.",
    },
  };
}

const isKey = (v: unknown): v is SessionKey => typeof v === "string" && (SESSION_ORDER as string[]).includes(v);
const num = (v: unknown, d: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;

/**
 * The rules plans ran on before rules were stored (Phases 3–4): the L1 → U1 →
 * L2 → U2 rotation, four strength sessions a week, no minimum spacing, no
 * next-morning check, loads moved by the weekly double-progression proposals
 * (so the decision card holds). Recovered from program.ts history. Used only
 * when an old plan has no stored config; saving it in the editor stores real
 * rules.
 */
export function legacyPlanConfig(): PlanConfig {
  return {
    version: 1,
    fullSession: "L1",
    shortSession: null,
    homeSession: null,
    sequence: ["L1", "U1", "L2", "U2"],
    shortCoreOnly: false,
    notes: [],
    schedule: { strengthPerWeek: 4, minHoursBetween: 0, preferredDays: [], targetMinutes: null },
    check: { enabled: false, sessions: [], question: STAIRS_QUESTION },
    progression: {
      mode: "hold",
      requireCheck: false,
      atDoseMin: 2,
      exposures: 2,
      minRir: 2,
      easyRir: 5,
      ladder: [],
      afterLadder: "Loads move by double progression: the weekly proposals on Today.",
    },
  };
}

/** Read a stored config, filling anything missing from the default. Never
 *  throws: a malformed config must not take Today down. Plans from before
 *  Phase 5 with no stored config read as the rules they actually ran on. */
function pair(v: unknown, lo: number, hi: number): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const a = Math.max(lo, Math.min(...(v as number[])));
  const b = Math.min(hi, Math.max(...(v as number[])));
  return a <= b ? [a, b] : null;
}

export function weekTargetsOf(raw: unknown): WeekTargets | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Partial<WeekTargets>;
  const swim = pair(w.swim, 0, 7);
  const hours = pair(w.hours, 0, 40);
  if (!swim || !hours) return null;
  const countsAs = countsAsOf(w.countsAs);
  return {
    runs: num(w.runs, 0, 0, 7),
    bike: num(w.bike, 0, 0, 7),
    longBikeMin: num(w.longBikeMin, 90, 0, 600),
    swim,
    restDays: num(w.restDays, 1, 0, 7),
    hours,
    ...(countsAs ? { countsAs } : {}),
  };
}

function countsAsOf(raw: unknown): WeekCountsAs | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof WeekCountsAs, unknown>>;
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is string => typeof n === "string" && !!n.trim()).map((n) => n.trim()) : []);
  const out = { strength: names(r.strength), rideOrSwim: names(r.rideOrSwim), onTop: names(r.onTop) };
  return out.strength.length || out.rideOrSwim.length || out.onTop.length ? out : null;
}

/** Her week in a line, for a diff or a label. */
export function weekTargetsLine(w: WeekTargets | null | undefined): string {
  if (!w) return "not set";
  const swim = w.swim[0] === w.swim[1] ? `${w.swim[0]}` : `${w.swim[0]}–${w.swim[1]}`;
  const rides = `${w.bike} ride${w.bike === 1 ? "" : "s"}${w.bike && w.longBikeMin > 0 ? ` (${w.bike === 1 ? "" : "one "}${w.longBikeMin}+ min)` : ""}`;
  return `${w.runs} run${w.runs === 1 ? "" : "s"}, ${rides}, ${swim} swims, ${w.restDays} rest, ${w.hours[0]}–${w.hours[1]} h`;
}

function weekDiff(b: WeekTargets | null | undefined, a: WeekTargets | null | undefined): string[] {
  const out: string[] = [];
  if (weekTargetsLine(b) !== weekTargetsLine(a)) out.push(`Week: ${weekTargetsLine(b)} → ${weekTargetsLine(a)}`);
  const list = (v: string[] | undefined) => (v?.length ? v.join(", ") : "none");
  const labels: [keyof WeekCountsAs, string][] = [
    ["strength", "Counts as a strength session"],
    ["rideOrSwim", "Counts as a ride or a swim"],
    ["onTop", "On top of the week"],
  ];
  for (const [k, label] of labels) {
    const x = list(b?.countsAs?.[k]);
    const y = list(a?.countsAs?.[k]);
    if (x !== y) out.push(`${label}: ${x} → ${y}`);
  }
  return out;
}

export function planConfigOf(raw: unknown, phaseNumber?: number | null): PlanConfig {
  const d = !raw && phaseNumber != null && phaseNumber < 5 ? legacyPlanConfig() : defaultPlanConfig();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<PlanConfig>;
  const sch = (r.schedule ?? {}) as Partial<PlanConfig["schedule"]>;
  const chk = (r.check ?? {}) as Partial<PlanConfig["check"]>;
  const pro = (r.progression ?? {}) as Partial<PlanConfig["progression"]>;
  return {
    version: 1,
    fullSession: isKey(r.fullSession) ? r.fullSession : d.fullSession,
    shortSession: r.shortSession === null ? null : isKey(r.shortSession) ? r.shortSession : d.shortSession,
    homeSession: r.homeSession === null ? null : isKey(r.homeSession) ? r.homeSession : d.homeSession,
    sequence: Array.isArray(r.sequence) && r.sequence.filter(isKey).length ? r.sequence.filter(isKey) : isKey(r.fullSession) ? [r.fullSession] : d.sequence,
    shortCoreOnly: typeof r.shortCoreOnly === "boolean" ? r.shortCoreOnly : d.shortCoreOnly,
    notes: Array.isArray(r.notes) ? r.notes.filter((n): n is string => typeof n === "string" && !!n.trim()) : d.notes,
    ...(weekTargetsOf(r.week) ? { week: weekTargetsOf(r.week) } : {}),
    schedule: {
      strengthPerWeek: num(sch.strengthPerWeek, d.schedule.strengthPerWeek, 0, 7),
      minHoursBetween: num(sch.minHoursBetween, d.schedule.minHoursBetween, 0, 168),
      preferredDays: Array.isArray(sch.preferredDays)
        ? [...new Set(sch.preferredDays.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort()
        : d.schedule.preferredDays,
      targetMinutes:
        Array.isArray(sch.targetMinutes) && sch.targetMinutes.length === 2 && sch.targetMinutes.every((n) => typeof n === "number" && n > 0)
          ? [Math.min(...sch.targetMinutes), Math.max(...sch.targetMinutes)]
          : sch.targetMinutes === null
            ? null
            : d.schedule.targetMinutes,
    },
    check: {
      enabled: typeof chk.enabled === "boolean" ? chk.enabled : d.check.enabled,
      sessions: Array.isArray(chk.sessions) ? chk.sessions.filter(isKey) : d.check.sessions,
      question: typeof chk.question === "string" && chk.question.trim() ? chk.question : d.check.question,
    },
    progression: {
      mode: pro.mode === "hold" || pro.mode === "ladder" || pro.mode === "double" ? pro.mode : d.progression.mode,
      requireCheck: typeof pro.requireCheck === "boolean" ? pro.requireCheck : d.progression.requireCheck,
      atDoseMin: num(pro.atDoseMin, d.progression.atDoseMin, 0, 20),
      exposures: num(pro.exposures, d.progression.exposures, 1, 6),
      minRir: num(pro.minRir, d.progression.minRir, 0, 6),
      easyRir: num(pro.easyRir, d.progression.easyRir, 1, 10),
      ladder: Array.isArray(pro.ladder) ? pro.ladder.filter(isLadderStep) : d.progression.ladder,
      afterLadder: typeof pro.afterLadder === "string" ? pro.afterLadder : d.progression.afterLadder,
    },
  };
}

function isLadderStep(v: unknown): v is LadderStep {
  const s = v as LadderStep;
  return (
    !!s &&
    typeof s.key === "string" &&
    typeof s.after === "number" &&
    typeof s.offer === "string" &&
    !!s.change &&
    (s.change.kind === "add_exercise" || s.change.kind === "set_sets")
  );
}

/** The sessions a plan actually trains, in order: the rotation, short, home. */
export function planSessions(c: PlanConfig): SessionKey[] {
  return [...new Set([c.fullSession, ...c.sequence, c.shortSession, c.homeSession].filter((k): k is SessionKey => !!k))];
}

/** Every key that counts as a strength session for the weekly floor. Earlier
 *  phases' gym days still count as full strength sessions. */
export const STRENGTH_SESSION_KEYS: SessionKey[] = ["A", "B", "P1", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "G1"];

/**
 * Phase 6 — full-body A/B (Nov 10, 2026). Alternate A → B, two a week, 48h+
 * apart, 45–60 min. Short version = the next workout's core four lifts. Each
 * lift progresses on its own: top of the range at ~2–3 reps in reserve across
 * two exposures (one if it was obviously easy), smallest practical weight step,
 * confirmed by her; lower-body steps also need a same/steadier stairs answer.
 */
export function phase6Config(notes: string[] = []): PlanConfig {
  return {
    version: 1,
    fullSession: "A",
    shortSession: null,
    homeSession: "H1",
    sequence: ["A", "B"],
    shortCoreOnly: true,
    notes,
    schedule: { strengthPerWeek: 2, minHoursBetween: 48, preferredDays: [], targetMinutes: [45, 60] },
    check: { enabled: true, sessions: ["A", "B"], question: STAIRS_QUESTION },
    progression: {
      mode: "double",
      requireCheck: true,
      atDoseMin: 2,
      exposures: 2,
      minRir: 2,
      easyRir: 5,
      ladder: [],
      afterLadder: "",
    },
  };
}

const rx = (s: string) => {
  try {
    return new RegExp(s, "i");
  } catch {
    return /$^/;
  }
};
const findEx = (s: Session, pattern: string) => s.exercises.find((e) => rx(pattern).test(e.name) || rx(pattern).test(e.id));

/** Is this ladder step already part of the full workout? */
export function ladderApplied(step: LadderStep, full: Session): boolean {
  if (step.change.kind === "add_exercise") return !!findEx(full, step.change.detect);
  const ex = findEx(full, step.change.match);
  return (ex?.sets ?? 0) >= step.change.sets;
}

/** The workout with this one step applied. Returns null when it can't apply
 *  (the exercise it changes isn't in the workout). Never mutates. */
export function applyLadderStep(step: LadderStep, full: Session, newId: string): Session | null {
  const next: Session = { ...full, exercises: full.exercises.map((e) => ({ ...e })) };
  if (step.change.kind === "add_exercise") {
    if (findEx(next, step.change.detect)) return next;
    const change = step.change;
    const ex: Exercise = { id: newId, ...change.exercise };
    const at = change.afterId ? next.exercises.findIndex((e) => e.id === change.afterId) : -1;
    next.exercises.splice(at >= 0 ? at + 1 : next.exercises.length, 0, ex);
    return next;
  }
  const target = findEx(next, step.change.match);
  if (!target) return null;
  target.sets = step.change.sets;
  return next;
}

// ─── Preview: what an edit will change, in words ─────────────────────────────

export type PlanDraft = {
  name: string;
  focus: string | null;
  sessions: ProgramSessions;
  config: PlanConfig;
};

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function exLine(e: Exercise): string {
  return `${e.sets} × ${e.reps} @ ${e.target}${e.rest ? `, rest ${e.rest}` : ""}`;
}

/** Plain-language list of every difference between two versions of a plan.
 *  This is the preview she reads before anything is saved. */
export function diffPlan(before: PlanDraft, after: PlanDraft): string[] {
  const out: string[] = [];
  if (before.name !== after.name) out.push(`Name: "${before.name}" → "${after.name}"`);
  if ((before.focus ?? "") !== (after.focus ?? "")) out.push(`Focus: "${before.focus ?? ""}" → "${after.focus ?? ""}"`);

  const b = before.config;
  const a = after.config;
  const lbl = (k: SessionKey | null, s: ProgramSessions) => (k ? `${s[k]?.label ?? k} (${k})` : "none");
  if (b.fullSession !== a.fullSession) out.push(`Full gym workout: ${lbl(b.fullSession, before.sessions)} → ${lbl(a.fullSession, after.sessions)}`);
  if (b.shortSession !== a.shortSession) out.push(`Short version: ${lbl(b.shortSession, before.sessions)} → ${lbl(a.shortSession, after.sessions)}`);
  if (b.homeSession !== a.homeSession) out.push(`Home fallback: ${lbl(b.homeSession, before.sessions)} → ${lbl(a.homeSession, after.sessions)}`);
  if (b.sequence.join() !== a.sequence.join()) out.push(`Rotation: ${b.sequence.join(" → ")} → ${a.sequence.join(" → ")}`);
  if (b.schedule.strengthPerWeek !== a.schedule.strengthPerWeek)
    out.push(`Weekly floor: ${b.schedule.strengthPerWeek} → ${a.schedule.strengthPerWeek} strength sessions`);
  if (b.schedule.minHoursBetween !== a.schedule.minHoursBetween)
    out.push(`Spacing: at least ${b.schedule.minHoursBetween}h → ${a.schedule.minHoursBetween}h between strength sessions`);
  if (b.schedule.preferredDays.join() !== a.schedule.preferredDays.join()) {
    const f = (d: number[]) => (d.length ? d.map((i) => DAY[i]).join(", ") : "any day");
    out.push(`Preferred days: ${f(b.schedule.preferredDays)} → ${f(a.schedule.preferredDays)}`);
  }
  if (b.check.enabled !== a.check.enabled) out.push(`Next-morning check: ${b.check.enabled ? "on" : "off"} → ${a.check.enabled ? "on" : "off"}`);
  if (b.check.sessions.join() !== a.check.sessions.join())
    out.push(`Check after: ${b.check.sessions.join(", ") || "none"} → ${a.check.sessions.join(", ") || "none"}`);
  if (b.progression.mode !== a.progression.mode) out.push(`Progression: ${b.progression.mode} → ${a.progression.mode}`);
  if (b.shortCoreOnly !== a.shortCoreOnly) out.push(`Short version = next workout's core lifts: ${b.shortCoreOnly ? "yes" : "no"} → ${a.shortCoreOnly ? "yes" : "no"}`);
  if ((b.schedule.targetMinutes ?? []).join() !== (a.schedule.targetMinutes ?? []).join())
    out.push(`Session length: ${b.schedule.targetMinutes?.join("–") ?? "estimate"} → ${a.schedule.targetMinutes?.join("–") ?? "estimate"} min`);
  if (b.progression.exposures !== a.progression.exposures) out.push(`Exposures at the top of the range before a step: ${b.progression.exposures} → ${a.progression.exposures}`);
  if (b.notes.join("\n") !== a.notes.join("\n")) out.push("Plan notes changed");
  out.push(...weekDiff(b.week, a.week));
  if (b.progression.requireCheck !== a.progression.requireCheck)
    out.push(`Hold progression without the check: ${b.progression.requireCheck ? "yes" : "no"} → ${a.progression.requireCheck ? "yes" : "no"}`);
  if (b.progression.atDoseMin !== a.progression.atDoseMin)
    out.push(`Sessions at a dose before the next step: ${b.progression.atDoseMin} → ${a.progression.atDoseMin}`);
  const bSteps = new Map(b.progression.ladder.map((s) => [s.key, s]));
  const aSteps = new Map(a.progression.ladder.map((s) => [s.key, s]));
  for (const [k, s] of bSteps) if (!aSteps.has(k)) out.push(`Ladder: removed "${s.offer}"`);
  for (const [k, s] of aSteps) {
    const old = bSteps.get(k);
    if (!old) out.push(`Ladder: added after ${s.after} sessions — "${s.offer}"`);
    else {
      if (old.after !== s.after) out.push(`Ladder "${k}": offered after ${old.after} → ${s.after} sessions`);
      if (old.offer !== s.offer) out.push(`Ladder "${k}": wording changed`);
    }
  }

  for (const key of SESSION_ORDER) {
    const s0 = before.sessions[key];
    const s1 = after.sessions[key];
    if (!s0 || !s1) continue;
    if (s0.label !== s1.label) out.push(`${key}: renamed "${s0.label}" → "${s1.label}"`);
    const m0 = new Map(s0.exercises.map((e) => [e.id, e]));
    const m1 = new Map(s1.exercises.map((e) => [e.id, e]));
    for (const [id, e] of m0) if (!m1.has(id)) out.push(`${key}: removed ${e.name} (its logged history stays)`);
    for (const [id, e] of m1) {
      const o = m0.get(id);
      if (!o) {
        out.push(`${key}: added ${e.name} — ${exLine(e)}`);
        continue;
      }
      const ch: string[] = [];
      if (o.name !== e.name) ch.push(`name "${o.name}" → "${e.name}"`);
      if (o.sets !== e.sets) ch.push(`sets ${o.sets} → ${e.sets}`);
      if (o.reps !== e.reps) ch.push(`reps ${o.reps} → ${e.reps}`);
      if (o.target !== e.target) ch.push(`weight ${o.target} → ${e.target}`);
      if ((o.rest ?? "") !== (e.rest ?? "")) ch.push(`rest ${o.rest ?? "—"} → ${e.rest ?? "—"}`);
      if ((o.tier ?? "A") !== (e.tier ?? "A")) ch.push(`tier ${o.tier ?? "A"} → ${e.tier ?? "A"}`);
      if ((o.note ?? "") !== (e.note ?? "")) ch.push("note");
      if (ch.length) out.push(`${key}: ${o.name} — ${ch.join(", ")}`);
    }
    const order0 = s0.exercises.map((e) => e.id).filter((id) => m1.has(id));
    const order1 = s1.exercises.map((e) => e.id).filter((id) => m0.has(id));
    if (order0.join() !== order1.join()) out.push(`${key}: exercise order changed`);
  }
  return out;
}

/** Base template, structure only — what a brand-new plan starts from. */
export function baseSessions(): ProgramSessions {
  const out = {} as ProgramSessions;
  for (const k of SESSION_ORDER) {
    const s = SESSIONS[k];
    out[k] = { ...s, exercises: s.exercises.map((e) => ({ ...e })), cooldown: [...s.cooldown] };
  }
  return out;
}
