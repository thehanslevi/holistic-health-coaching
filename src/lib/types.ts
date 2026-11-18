import type { StairsResponse } from "@/lib/program";

// ─── Log payloads (shapes preserved from v1 localStorage data) ────────────────

export type SetEntry = {
  reps?: string;
  weight?: string;
  duration?: string;
  /**
   * Assistance load on assisted work (pull-ups, dips) in lbs. NOT weight lifted:
   * more assistance is EASIER, so progress here means this number going down.
   * Kept separate from `weight` so nothing ever reads it as external load.
   */
  assistWeight?: string;
  /** Unit for `weight`/`assistWeight`. Absent = lb (every set logged before
   *  Nov 2026 was in pounds). */
  unit?: "lb" | "kg";
  /** Which side this set was for, on one-sided work. Absent = both / not split. */
  side?: "L" | "R";
  /** Seconds held at the end of each rep (isometric pause), e.g. "2". */
  holdSec?: string;
  /** Band used, in her words ("lightest loop"). Band work carries no lbs. */
  band?: string;
  /** Logged as more than the planned set count — a repeated set. */
  extra?: boolean;
};

/**
 * What she actually did for one exercise in one session, recorded at save time.
 * This is the log's own memory of the exercise: the name, how it was loaded, and
 * the dose that was PLANNED that day. A later edit to the plan (rename, fewer
 * sets, retire the lift) never changes what an old session says.
 */
export type ExerciseRecord = {
  /** Name at the time it was done. */
  name: string;
  /** Order within the session as it was done (0-based). */
  position?: number;
  /** The dose the plan called for that day. Kept apart from what was done. */
  planned?: { sets: number; reps: string; target: string; rest?: string } | null;
  /** How `weight` reads: "per_hand" (dumbbells) or "total" (bar, machine stack). */
  loadBasis?: "total" | "per_hand";
  /** How the lift is loaded (assistance runs backwards; band/bodyweight carry no lbs). */
  loadType?: "external" | "assistance" | "bodyweight" | "band" | "timed";
  /** Machine or equipment identity, in her words ("Y Bed-Stuy row, seat 4"). Sets
   *  on different equipment are never compared or counted as a PR. */
  equipment?: string;
  /** Planned but not done. */
  skipped?: boolean;
  skipReason?: string;
  /** Done in place of a planned exercise. The template is untouched. */
  substitutedFor?: { id: string; name: string };
  /** A lift she added to the session that the plan didn't have. */
  added?: boolean;
  /** Clean reps left in reserve on the last working set (5 = "5+"; -1 = form
   *  broke). Absent = not recorded — never read as a number. */
  rir?: number | null;
};

/** How a strength session relates to the plan's full workout. */
export type SessionMode = "full" | "short" | "home";

/** Next-morning symptoms, kept apart from the stairs answer. */
export type SymptomResponse = "none" | "mild" | "more";

/**
 * What was in the tank before training. Hunger isn't always a reliable
 * signal, so whether she actually ate has to be recorded rather than inferred.
 * Deliberately coarse — this is fuel context for coaching, not food logging.
 */
export type FuelStatus = "protein_carbs" | "protein" | "carbs" | "nothing" | "unsure";
export type FuelTiming = "0-30min" | "30-60min" | "60-120min" | "2h+";
export type PreFuel = { status: FuelStatus | null; timing?: FuelTiming | null };

export type SessionLogData = {
  date: string;
  /** Set by the phone at save so a repeated save returns the same row
   *  instead of a second log (src/lib/save-log.ts). */
  clientId?: string;
  sessionKey: string;
  /**
   * Knee pain 0–10 at the start/end. null = not answered. CAUTION on old logs:
   * before schemaVersion 2 the logger pre-filled 0, so a legacy 0 means "never
   * asked", not "no pain" — read through kneeScores() in log-view.ts.
   */
  kneeStart: number | null;
  kneeEnd: number | null;
  /** 2 = written by the plan-aware logger (Nov 2026): blanks are null, each
   *  exercise carries its own ExerciseRecord, sets carry units. Absent = legacy. */
  schemaVersion?: 2;
  /** Which plan this was done under, by id and by name at the time. */
  planId?: string | null;
  /** The coached plan's session this did (hrl_plan_sessions), when started
   *  from the plan. */
  planSessionId?: string | null;
  planName?: string | null;
  /** Full gym workout, the short gym version, or the home fallback. */
  mode?: SessionMode;
  /** Session label at the time ("Strength Restart"). */
  sessionLabel?: string;
  /** Per-exercise record of what was done (see ExerciseRecord). */
  exercises?: Record<string, ExerciseRecord>;
  /** Next-morning knee symptoms, separate from stairs. null/absent = not answered. */
  symptomsNextAm?: SymptomResponse | null;
  /** HealthKit / Health Auto Export workout linked to this session (watch data
   *  sits beside the lift log; it never overwrites sets or weights). */
  linkedWorkout?: { key: string; source: string; durationMin?: number; avgHr?: number; kcal?: number } | null;
  bikeMin: number;
  ptDone: boolean;
  exerciseTherapyDone: boolean;
  sets: Record<string, SetEntry>;
  cooldownCount: number;
  cooldownTotal: number;
  notes: string;
  /**
   * How long the session actually took. Auto-filled from Begin→Save in guided
   * mode and editable at save — reps and weights alone can't tell an abbreviated
   * session from a full one.
   */
  durationMin?: number;
  /**
   * Whole-session effort, 1–10 (6–7 productive, 8 hard, 9–10 very hard/max).
   * Load says what she moved; this says what it cost.
   */
  sessionRPE?: number | null;
  /**
   * Reps left in reserve on the last hard set. 0 = nothing left;
   * -1 = failed or form broke. Gates whether a lift should progress.
   */
  lastSetRIR?: number | null;
  /** What she ate before this session. */
  preFuel?: PreFuel;
  /**
   * How the left knee felt on ordinary stairs the MORNING AFTER this session.
   * Asked on Today the next day; it, not the weights, decides whether the
   * restart progression moves. null/absent = not answered yet.
   */
  stairsNextAm?: StairsResponse | null;
  /** Which version of a drill she actually did, keyed by exercise id
   *  (e.g. { r1_tke: "quad_set" }). Only for exercises that offer variants. */
  variants?: Record<string, string>;
};

export type RunLogData = {
  type: "run";
  date: string;
  /** Set by the phone at save so a repeated save returns the same row
   *  instead of a second log (src/lib/save-log.ts). */
  clientId?: string;
  run_date: string;
  run_dist: string;
  run_time: string;
  run_knee_end: string;
  run_ankle: string;
  run_am_knee: string;
  run_am_ankle: string;
  run_notes: string;
  /** Continuous, walk-run, intervals — a 2-mile walk-run isn't a 2-mile run. */
  run_type?: "continuous" | "walk-run" | "intervals" | "easy jog" | null;
  /**
   * How the ankle behaved the next morning beyond a 0–10 score. A 2/10 that
   * clears in minutes and a 2/10 that lingers are different decisions.
   */
  run_am_stiffness?: "none" | "clears quickly" | "lingers" | "limp" | null;
  /** Did her gait change mid-run? The earliest sign to stop adding distance. */
  run_gait_change?: boolean | null;
  /** Calf stretches / ice afterwards — the habit protecting the tendon. */
  run_protocol_done?: boolean | null;
  run_surface?: "treadmill" | "road" | "track" | "trail" | "mixed" | null;
  run_terrain?: "flat" | "rolling" | "hilly" | null;
  /** What she ate before the run. */
  preFuel?: PreFuel;
  /** Workout identity this came from, when created from Watch data. */
  source_workout?: string;
  source?: string;
};

export type XtrainLogData = {
  type: "xtrain";
  date: string;
  /** Set by the phone at save so a repeated save returns the same row
   *  instead of a second log (src/lib/save-log.ts). */
  clientId?: string;
  modality: string;
  duration: string;
  intensity: string;
  notes: string;
  /** What she ate beforehand. */
  preFuel?: PreFuel;
  /** Workout identity this came from (HealthKit UUID or Health Auto Export key)
   *  when it was created from Watch data rather than typed in. */
  source_workout?: string;
  /** "healthkit" | "hae_csv" when created from Watch data. */
  source?: string;
};

export type LogKind = "session" | "run" | "xtrain";

export type LogData = SessionLogData | RunLogData | XtrainLogData;

export type LogRow = {
  id: string;
  logged_at: string;
  kind: LogKind;
  session_key: string | null;
  data: LogData;
  created_at: string;
};

export function isSessionLog(row: LogRow): row is LogRow & { data: SessionLogData } {
  return row.kind === "session";
}

export function isRunLog(row: LogRow): row is LogRow & { data: RunLogData } {
  return row.kind === "run";
}

export function isXtrainLog(row: LogRow): row is LogRow & { data: XtrainLogData } {
  return row.kind === "xtrain";
}

// ─── Check-ins ────────────────────────────────────────────────────────────────

export type Readiness = "green" | "yellow" | "red";

export type Checkin = {
  date: string;
  readiness: Readiness;
  note: string | null;
};

// ─── Coach ────────────────────────────────────────────────────────────────────

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

// ─── Apple Health (via Shortcuts) ─────────────────────────────────────────────

export type HealthRow = {
  date: string;
  sleep_hours: number | null;
  steps: number | null;
  resting_hr: number | null;
  hrv: number | null;
  active_energy: number | null;
  source: string;
  updated_at: string;
  /** Set when Health recorded under 2h of sleep for the night: read as "not
   *  tracked" (sleep_hours is then null). See lib/sleep.ts. */
  sleep_untracked?: boolean;
};

// ─── Recovery + program overrides (Wave 2) ────────────────────────────────────

export type Recovery = {
  date: string;
  fueled: boolean | null;
  post_run_protocol: boolean | null;
  vipassana: number | null;
  sleep_quality: number | null;
  /** What she ate after training — appetite is often suppressed when the
   *  recovery demand is highest, so this is worth recording rather than guessing. */
  post_training_fuel: FuelStatus | null;
  /** Did yesterday clear the protein floor? Coarse on purpose: a recovery
   *  context flag, never calorie or macro tracking. */
  protein_floor: "yes" | "close" | "no" | "unknown" | null;
  note: string | null;
};

export type ProgramOverride = {
  exercise_id: string;
  target: string | null;
  note: string | null;
  updated_at: string;
};

export type ProgramProposal = {
  exercise_id: string;
  exercise_name: string;
  current_target: string;
  proposed_target: string;
  rationale: string;
};

export type CoachContextSummary = {
  sessionCount: number;
  runStatus: Readiness | null;
  sinceDays: number;
  lastLogDate: string | null;
};

// ─── Program phases (Wave 3 — program-as-data) ────────────────────────────────

export type Phase = {
  id: string;
  phase_number: number;
  name: string;
  focus: string | null;
  started_on: string;
  ended_on: string | null;
  status: "active" | "archived";
  created_at: string;
  /**
   * The phase's full program (Record<SessionKey, Session>) once anything has
   * been edited. Null/absent = unedited; fall back to program.ts SESSIONS.
   * Typed loose here so the client-safe resolver owns validation.
   */
  program_snapshot?: unknown;
  /** The plan's rules (PlanConfig). Null/absent = Phase 5 restart defaults. */
  config?: unknown;
  /** Most recent activation date (a plan can be reactivated). */
  activated_on?: string | null;
};

// ─── Living profile — user-maintained current status (overrides stale context) ─

export type ProfileKind = "priority" | "constraint" | "note";

export type ProfileEntry = {
  id: string;
  kind: ProfileKind;
  text: string;
  status: "active" | "resolved";
  created_at: string;
  updated_at: string;
};
