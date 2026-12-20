// Program content ported verbatim from the v1 WorkoutTracker (deleted; see git
// history). This file is the single source of truth for the athlete's program.
// Coach-prescribed content — edit deliberately.

import type { Light } from "@/components/ui";

export const PHASE = "Phase 6: Full-Body A/B Strength";
export const PHASE_DATES = "November 10, 2026 onward";

/**
 * Exercise priority within a session (Phase 4 revision, 2026-08-24):
 *   A — Essential: defines a successfully completed session. Tier A alone is a
 *       valid ("minimum effective") session on a limited day.
 *   B — Useful: complete when readiness and time allow.
 *   C — Optional: accessories, mobility, extra trunk/durability work. Never
 *       required for the workout to count as complete.
 * Undefined tier (C1/G1 optional sessions) is treated as essential by the UI.
 */
export type Tier = "A" | "B" | "C";

export type Exercise = {
  id: string;
  name: string;
  sets: number;
  reps: string;
  target: string;
  note?: string;
  /** false → no lbs field */
  weighted?: boolean;
  /** true → duration text field per set instead of reps */
  timed?: boolean;
  /** Priority within the session — governs completion semantics and the UI. */
  tier?: Tier;
  /** Prescribed rest between hard sets, e.g. "2.5–3 min", "60–90 sec". Feeds the
   *  pre-session duration estimate; do not shorten compound rest to save time. */
  rest?: string;
  /**
   * How this lift is loaded. "assistance" is the one that matters: the machine
   * takes weight OFF her, so a lower number is harder and progress runs
   * downward. Logging it as `weight` would make the coach read progress
   * backwards. Defaults to external/bodyweight per `weighted`.
   */
  loadType?: "external" | "assistance" | "bodyweight" | "band" | "timed";
  /** How a logged weight reads: "per_hand" for dumbbells, "total" for a bar or
   *  machine stack. Defaults to "total". */
  loadBasis?: "total" | "per_hand";
  /** One-sided work: the side it's done on ("L"), or "each" when both sides are
   *  done and logged separately. Absent = both together. */
  side?: "L" | "R" | "each";
  /** Default isometric hold per rep, in seconds (e.g. "2"). */
  holdSec?: string;
  /** Default band for band work, in plain words. */
  band?: string;
  /** The target is a FIRST-SESSION TRIAL RANGE: pick the load after warming
   *  up. Not a fixed limit, and not an estimate of lost strength. */
  trial?: boolean;
  /** Suggested progressively heavier warm-up sets before the working sets,
   *  logged separately (never counted as working sets, volume or PRs). */
  warmupSets?: number;
  /** Planned alternatives she can do instead, one tap (e.g. a seated row when
   *  the pulldown's overhead reach hurts). Logged as a substitution. */
  alternatives?: { id: string; name: string; note?: string }[];
  /** Reasons offered when she skips it, beyond the general ones. */
  skipReasons?: string[];
  /** Body region — lower-body increases wait for the next-morning stairs check. */
  region?: "lower" | "upper" | "core";
  /** Smallest practical weight step, in lb (per hand for dumbbells). */
  increment?: number;
  /**
   * Interchangeable versions of the same drill (e.g. a standing band TKE, or a
   * quad set on the floor when standing feels unsteady). The logger asks which
   * one she did and stores the choice on the log, so the record says what was
   * actually done rather than assuming the first option.
   */
  variants?: ExerciseVariant[];
};

export type ExerciseVariant = {
  /** Stable key stored on the log (data.variants[exerciseId]). */
  key: string;
  name: string;
  /** The dose for this version, if it differs from the exercise's own reps. */
  reps: string;
  note?: string;
};

export type SessionKey = "A" | "B" | "P1" | "R1" | "S1" | "H1" | "L1" | "U1" | "L2" | "U2" | "C1" | "G1";

export type Session = {
  label: string;
  subtitle: string;
  exercises: Exercise[];
  cooldown: string[];
};

// ─── Her PT plan (pasted 2026-12-10) ──────────────────────────────────────────
// Start rehab now, without waiting for the right-ankle assessment in January
// 2027. Three priorities: rebuild the left quad; steady the right foot without
// aggravating the swollen ankle; strengthen the shoulders below the painful
// overhead range. A posterior tibial tendon problem is not confirmed, and the
// ankle (recurring fluid-like swelling, tenderness right over the bone) is
// loaded cautiously until it is examined. Doses and cues as she gave them.

export type PtArea = "knee" | "foot" | "shoulder";
export type PtItem = {
  /** Stable key for her daily ticks (hrl_recovery.care). Never reuse one. */
  key: string;
  name: string;
  area: PtArea;
  dose: string;
  cue: string;
};

/** Her plan's headings for each part of the daily routine. */
export const PT_AREA_LABEL: Record<PtArea, string> = {
  knee: "Left knee — quadriceps activation",
  foot: "Right foot — low-load stability",
  shoulder: "Both shoulders — comfortable range and control",
};

/** The daily routine: 10–15 min of mobility, activation and gentle foot
 *  control, as a short warm-up or on its own. Her plan's words. */
export const PT_DAILY: PtItem[] = [
  { key: "quad_set_l", name: "Quad sets", area: "knee", dose: "8 × 5–10-second holds",
    cue: "Sit with the left leg straight and supported. Tighten the thigh firmly as though pulling the kneecap upward. Relax fully between holds." },
  { key: "tke_l", name: "Banded terminal knee extensions", area: "knee", dose: "2 × 12",
    cue: "With a light band behind your left knee, straighten from a slight bend. Pause for 2 seconds, then bend slowly without letting the knee snap back." },
  { key: "short_foot_r", name: "Seated short-foot exercise", area: "foot", dose: "2 × 8, hold 5 seconds",
    cue: "Keep heel, big-toe base and little-toe base touching the floor. Gently shorten the foot to create slight arch tension, without curling the toes or forcing the arch high." },
  { key: "toe_yoga_r", name: "Toe yoga", area: "foot", dose: "1 × 10 each pattern",
    cue: "Raise the big toe while the four smaller toes remain down; reverse. Avoid gripping or twisting the ankle." },
  { key: "ankle_pumps_r", name: "Unloaded ankle pumps", area: "foot", dose: "15 slow repetitions",
    cue: "While seated, gently point and flex your right foot within a comfortable range. Don't push into the swollen area or a painful endpoint." },
  { key: "table_slides", name: "Table slides", area: "shoulder", dose: "1–2 × 10",
    cue: "Rest your forearms on a table and slide them forward to raise your arms. Stop before the familiar pain at the very top of the shoulders." },
  { key: "er_iso", name: "External rotation isometrics", area: "shoulder", dose: "5 × 10-second holds each side",
    cue: "Elbows tucked against your ribs and bent 90°. Press gently outward against a band or immovable resistance without moving the arms." },
  { key: "thoracic_ext", name: "Seated thoracic extensions", area: "shoulder", dose: "8 slow repetitions",
    cue: "With your arms crossed in front of your chest, gently extend your upper back over a chair backrest. Keep the movement comfortable." },
];

export const PT_DAILY_NOTE = "Keep movements comfortable rather than forcing range or resistance.";

/** The right ankle until it is assessed, in her plan's stages and words. */
export const PT_ANKLE_STAGES = {
  rule: "Do not use exercise to push through pain directly over the ankle bone.",
  startNow: "Seated arch activation, toe yoga, gentle ankle movement, supportive shoes, and orthotics. These should not increase swelling or tenderness.",
  ifSettled: {
    key: "inward_press_r",
    name: "Seated inward-press isometrics",
    dose: "5 × 10 seconds",
    cue: "Press the inside of your forefoot against light resistance, without moving the ankle. Begin at very low effort and skip it if the bony spot hurts or swelling increases.",
  },
  later: "Later, once walking is comfortable and seated loading causes no pain or next-day flare, you could trial 1–2 sets of 8 unweighted seated heel raises.",
  hold: "Single-leg standing calf raises, heavy seated calf raises, jumping, running, stair-stepper workouts, and aggressive resisted ankle inversion. These are not appropriate starting exercises with unexplained focal bony pain.",
} as const;

/** The gym additions, 2–3 nonconsecutive days a week, 20–30 minutes, in her
 *  plan's order. Lifts she has a record on keep their ids; the new ones are
 *  p1_ (a single-leg press or extension is not the two-leg lift, so it gets its
 *  own history). */
export const PT_GYM: Exercise[] = [
  { id: "p1_knee_ext_l", name: "Left Single-Leg Knee Extension", sets: 3, reps: "8–12 reps", target: "Light; pick after a warm-up set", tier: "A", rest: "60–90 sec", side: "L", region: "lower", increment: 5, warmupSets: 1,
    note: "Rebuild quadriceps size and strength. Prioritize this one: bilateral exercises can allow your stronger leg to do more work. Start with manageable resistance, lower slowly for about three seconds, and progress when you can complete the top end of the repetition range with good control. You don't need to isolate the VMO." },
  { id: "p1_leg_press_l", name: "Left Single-Leg Leg Press", sets: 2, reps: "8–10 reps", target: "Light; pick after a warm-up set", tier: "A", rest: "90 sec", side: "L", region: "lower", increment: 5, warmupSets: 1,
    note: "Improve left-leg loading without relying on the right leg. Starting dose 2–3 × 8–10." },
  { id: "l1_leg_curl", name: "Leg Curl", sets: 2, reps: "10–12 reps", target: "55–60 lb", tier: "A", rest: "90 sec", region: "lower", increment: 5,
    note: "Seated hamstring curl. Support overall knee strength." },
  { id: "c1_hip_abd", name: "Hip Abduction (machine)", sets: 2, reps: "12–15 reps", target: "Moderate load", tier: "A", rest: "60 sec", region: "lower", increment: 5,
    note: "Seated hip-abduction machine. Improve hip and pelvic stability." },
  { id: "u1_row", name: "Seated Machine Row", sets: 2, reps: "12 reps", target: "75–85 lb", tier: "A", rest: "60–90 sec", region: "upper", increment: 5,
    note: "Seated cable/band row. Build shoulder-blade and upper-back strength." },
  { id: "p1_side_er", name: "Side-Lying Shoulder External Rotation", sets: 2, reps: "12 per side", target: "Light", tier: "A", rest: "45 sec", side: "each", region: "upper", increment: 1,
    note: "Build rotator cuff strength without overhead movement." },
  { id: "p1_serratus", name: "Supine Serratus Punches", sets: 2, reps: "12 reps", target: "No weight", tier: "A", rest: "45 sec", weighted: false, loadType: "bodyweight", region: "upper",
    note: "Strengthen shoulder-blade control. Lie on your back with both arms pointing toward the ceiling, holding no weight initially. Reach upward a few inches by moving your shoulder blades, then slowly lower." },
];

/** Her Spear exercises. 2026-12-20, her change: the heel raises go down on the
 *  right; the right-side band exercise and side-lying hip lifts are added;
 *  everything else as it was. Names of the new ones are Claude's; doses, how
 *  often and how are hers. */
export type SpearItem = {
  /** Stable key for her ticks (hrl_recovery.care). Never reuse one. */
  key: string;
  name: string;
  sets: number;
  reps: string;
  /** How often, where Spear said. */
  often?: string;
  note?: string;
};

export const PT_CIRCUIT: SpearItem[] = [
  { key: "spear_ham_sweep", name: "Dynamic Hamstring Sweep", sets: 2, reps: "2 reps", note: "10 ft. Back & forth = 1 rep." },
  { key: "spear_clam_l", name: "Resisted Clamshell — Left", sets: 3, reps: "12 reps", note: "5-sec hold at top." },
  { key: "spear_clam_r", name: "Resisted Clamshell — Right", sets: 3, reps: "12 reps", note: "5-sec hold at top." },
  { key: "spear_heel_raise", name: "Heel Raises — Down on the Right", sets: 3, reps: "12 reps", note: "Up on both feet, down on the right over 3 to 5 seconds, on flat floor." },
  { key: "spear_tke_l", name: "Resisted TKE — Left", sets: 3, reps: "12 reps", note: "Full extension, VMO squeeze." },
  { key: "spear_turn_in_r", name: "Banded Foot Turn-In — Right", sets: 3, reps: "15 reps", often: "once or twice a day", note: "Foot turned in, then let out slowly over 5 seconds." },
  { key: "spear_hip_lift", name: "Side-Lying Hip Lifts", sets: 3, reps: "10 each side", often: "three days a week", note: "Both sides." },
];

/** "3 × 15, once or twice a day" */
export const spearDose = (e: SpearItem) => `${e.sets} × ${e.reps}${e.often ? `, ${e.often}` : ""}`;

export const EXERCISE_THERAPY = [
  { name: "Ankle CARs — Right", duration: "60 sec", note: "Slow full circles, max ROM, both directions." },
  { name: "Ankle CARs — Left", duration: "60 sec", note: "Slow full circles, max ROM, both directions." },
  { name: "Short-Foot Exercise — Right", duration: "45 sec", note: "Keep heel, big-toe base and little-toe base touching the floor. Gently shorten the foot to create slight arch tension, without curling the toes or forcing the arch high." },
  { name: "Banded Ankle Distraction — Right", duration: "60 sec", note: "Band at lower shin, step into dorsiflexion. Reduces morning stiffness." },
  { name: "Kickstand RDL", duration: "3 min 30 sec", note: "Left emphasis." },
  { name: "Standing Groin Stretch", duration: "1 min 15 sec" },
  { name: "Forward Step Up", duration: "1 min 45 sec" },
  { name: "Toe Raises (Tibialis Anterior)", duration: "60 sec", note: "Lift forefoot, hold 2 sec. Supports medial arch." },
];

export const RUN_WARMUP = {
  steps: [
    { step: 1, name: "Brisk Walk", dose: "2–3 min", note: "Raise tissue temperature. Check gait symmetry — does anything feel off before you start?" },
    { step: 2, name: "Short-Foot Exercise", dose: "2 × 20–30 sec", note: "Keep heel, big-toe base and little-toe base touching the floor. Gently shorten the foot to create slight arch tension, without curling the toes or forcing the arch high. Right foot first." },
    { step: 3, name: "Tibialis Raises", dose: "2 × 10–15 reps", note: "Lift forefoot, 2-sec hold. Prep shin/ankle control and reduce pronation collapse." },
    { step: 4, name: "Ankle CARs", dose: "5 each direction/side", note: "Slow full circles, max ROM. Controlled ankle mobility and joint awareness." },
    { step: 5, name: "Single-Leg Calf Raise", dose: "1 × 10/side", note: "Right side first. Activate calf and posterior tibial system before loading." },
    { step: 6, name: "Standing March", dose: "20–30 yd", note: "Tall posture, hip flexion, foot placement. Sets rhythm before running." },
    { step: 7, name: "Low-Intensity A-Skip", dose: "1–2 short passes", note: "Running rhythm and elastic coordination. Keep it easy." },
    { step: 8, name: "Walk-to-Jog Build-Up", dose: "2 rounds: 20 sec walk + 20 sec jog", note: "Final ankle/knee/gait check before the run. If anything feels wrong here, flag it." },
  ],
  ifStiff: [
    { name: "Straight-Knee Calf Stretch", dose: "30 sec/side", note: "Only if ankle feels stiff before the run. Light and preparatory — not a long hold." },
    { name: "Bent-Knee Soleus Stretch", dose: "30 sec/side", note: "Only if ankle feels stiff. Soleus sits deep — bend the knee slightly to target it." },
  ],
};

export const RUN_COOLDOWN_STEPS = [
  { step: 1, name: "Easy Walk", dose: "3–5 min", note: "Normalize breathing, heart rate, and gait before stretching." },
  { step: 2, name: "Straight-Knee Calf Stretch", dose: "45–60 sec/side", note: "Gastrocnemius recovery. Right side gets extra attention." },
  { step: 3, name: "Bent-Knee Soleus Stretch", dose: "45–60 sec/side", note: "Soleus and posterior ankle recovery. Bend knee slightly." },
  { step: 4, name: "Plantar Fascia Stretch", dose: "30 sec/side", note: "Reduce arch irritation. Toe extension against floor or hand." },
  { step: 5, name: "Half-Kneeling Hip Flexor Stretch", dose: "30–45 sec/side", note: "Restore hip extension after running. Tall posture, no arch." },
  { step: 6, name: "Figure-4 Glute Stretch", dose: "30–45 sec/side", note: "Glute and piriformis reset. Tighter side first." },
];

export const RUN_DURABILITY = [
  { name: "Seated Calf Raise", dose: "3 × 10–15", note: "Soleus and calf capacity for running durability. Slow eccentric." },
  { name: "Tibialis Raise", dose: "2–3 × 15–20", note: "Shin strength and ankle control. 2-sec hold at top." },
];

// ─── Phase 6: full-body A/B (Nov 10, 2026) ────────────────────────────────────
// Alternate A → B, two a week, 48h+ apart. The first four lifts are the core
// session; the last two are optional. Straight sets. Start ~3 clean reps in
// reserve; every weight is a FIRST-SESSION TRIAL RANGE. Lifts keep the ids they
// already had, so logged history, comparisons and bests stay attached.

const AB_WARMUP: Exercise = {
  id: "r1_warmup", name: "Warm-Up — Easy Bike or Flat Treadmill Walk", sets: 1, reps: "5 min", target: "Easy", tier: "A", rest: "—", weighted: false, timed: true,
  note: "Five easy minutes on the bike or a flat treadmill walk. Check how the left knee feels before anything loads it.",
};
const AB_TKE: Exercise = {
  id: "r1_tke", name: "Left Band Terminal Knee Extension", sets: 1, reps: "10 reps, left only", target: "Light band", tier: "A", rest: "—", weighted: false,
  loadType: "band", side: "L", holdSec: "2", band: "Light", region: "lower",
  note: "Band behind the left knee, both feet planted, hand on the rack. Straighten, hold 2 seconds, return slowly. If standing feels unsteady, do the quad set instead — only if it's comfortable — and log which one you did.",
  variants: [
    { key: "band_tke", name: "Standing band TKE", reps: "1 × 10, left only, 2-sec hold", note: "Both feet planted, rack for support." },
    { key: "quad_set", name: "Left quad set (towel)", reps: "6 × 5-sec holds", note: "Only if comfortable. Towel under the left knee, press down, hold 5 seconds." },
  ],
};
const SHOULDER_SKIP = "Shoulder: not comfortable even after grip and range changes";
const TRIAL_HOW = "Trial range for the first session, not a limit. Pick it after the warm-up sets: 5+ clean reps left and comfortable → go up a little; fewer than 2 left → go down.";

export const AB_SESSIONS: Record<"A" | "B", Session> = {
  A: {
    label: "Full Body A",
    subtitle: "Leg press · bench · RDL · row · optional calf raise + dead bug",
    exercises: [
      AB_WARMUP,
      AB_TKE,
      { id: "l1_leg_press", name: "Bilateral Leg Press", sets: 2, reps: "8–10 reps", target: "155–175 lb", tier: "A", rest: "2–3 min", trial: true, warmupSets: 2, region: "lower", increment: 10,
        skipReasons: ["Even a light warm-up felt unreliable"],
        note: `On the machine where you recently logged 175. ${TRIAL_HOW} If even a light warm-up set feels unreliable, skip it and say why.` },
      { id: "u1_bench", name: "Barbell Bench Press", sets: 2, reps: "6–8 reps", target: "65–70 lb total", tier: "A", rest: "2–3 min", trial: true, warmupSets: 2, region: "upper", increment: 5, loadBasis: "total",
        skipReasons: [SHOULDER_SKIP],
        note: `Total bar weight. Press in a range that's comfortable for the shoulder; adjust grip width or depth first. ${TRIAL_HOW}` },
      { id: "l2_rdl", name: "Barbell Romanian Deadlift", sets: 2, reps: "8 reps", target: "95–105 lb total", tier: "A", rest: "2–3 min", trial: true, warmupSets: 1, region: "lower", increment: 5, loadBasis: "total",
        note: `Total bar weight. Hinge, flat back, bar close. ${TRIAL_HOW}` },
      { id: "u1_row", name: "Seated Machine Row", sets: 2, reps: "10–12 reps", target: "75–85 lb", tier: "A", rest: "90–120 sec", trial: true, warmupSets: 1, region: "upper", increment: 5,
        note: `Same machine as your previous logs. ${TRIAL_HOW}` },
      { id: "l1_calf_raise", name: "Calf Raise", sets: 2, reps: "10–15 reps", target: "90–100 lb", tier: "C", rest: "60–90 sec", trial: true, region: "lower", increment: 10,
        note: "Optional. Only on the machine where you previously used 120 lb — on any other machine, choose by effort and note the machine." },
      { id: "l2_dead_bug", name: "Dead Bug", sets: 1, reps: "6–8 per side", target: "Bodyweight", tier: "C", rest: "60–90 sec", weighted: false, loadType: "bodyweight", side: "each", region: "core",
        note: "Optional. Lower back stays on the floor; exhale as the arm and leg reach." },
    ],
    cooldown: [],
  },
  B: {
    label: "Full Body B",
    subtitle: "Leg press · DB press · pulldown · leg curl · optional hip thrust + Pallof",
    exercises: [
      AB_WARMUP,
      AB_TKE,
      { id: "l1_leg_press", name: "Bilateral Leg Press", sets: 2, reps: "8–10 reps", target: "Repeat the load tolerated in A", tier: "A", rest: "2–3 min", warmupSets: 2, region: "lower", increment: 10,
        skipReasons: ["Even a light warm-up felt unreliable"],
        note: "Same machine as A. Start from the load you tolerated in A. If even a light warm-up set feels unreliable, skip it and say why." },
      { id: "r1_db_bench", name: "Neutral-Grip Dumbbell Bench Press", sets: 2, reps: "8–12 reps", target: "25 lb per hand", tier: "A", rest: "90–120 sec", trial: true, warmupSets: 1, region: "upper", increment: 5, loadBasis: "per_hand",
        skipReasons: [SHOULDER_SKIP],
        note: `Weight is per hand. Palms facing each other, lower only as far as the shoulders are comfortable. ${TRIAL_HOW}` },
      { id: "u2_lat_pull", name: "Neutral-Grip Lat Pulldown", sets: 2, reps: "8–12 reps", target: "70–80 lb", tier: "A", rest: "90–120 sec", trial: true, warmupSets: 1, region: "upper", increment: 5,
        alternatives: [{ id: "u1_row", name: "Seated Machine Row", note: "If the overhead reach hurts" }],
        note: `Calibrate to the machine — a different machine is a different number. If reaching overhead hurts, do the seated row instead. ${TRIAL_HOW}` },
      { id: "l1_leg_curl", name: "Leg Curl", sets: 2, reps: "10–12 reps", target: "55–60 lb", tier: "A", rest: "90–120 sec", trial: true, warmupSets: 1, region: "lower", increment: 5,
        note: `Same machine as your previous logs. Slow on the way down. ${TRIAL_HOW}` },
      { id: "l2_hip_thrust", name: "Hip Thrust", sets: 2, reps: "8–12 reps", target: "60 lb", tier: "C", rest: "90–120 sec", trial: true, region: "lower", increment: 5,
        note: "Optional. Same setup as in October. Ribs down, squeeze at the top, lower with control." },
      { id: "l1_pallof", name: "Pallof Press", sets: 1, reps: "10 per side", target: "Light cable", tier: "C", rest: "60–90 sec", side: "each", region: "core",
        note: "Optional. Light enough that your trunk stays completely still." },
    ],
    cooldown: [],
  },
};

export const SESSIONS: Record<SessionKey, Session> = {
  A: AB_SESSIONS.A,
  B: AB_SESSIONS.B,
  // Her PT plan's gym block (2026-12-10), as a session she can start on its
  // own; the four rotating workouts lead with the same lifts.
  P1: {
    label: "PT Strength",
    subtitle: "Left knee extension · left leg press · hamstrings · hips · row · shoulders",
    exercises: [AB_WARMUP, ...PT_GYM],
    cooldown: [],
  },
  // ─── Phase 5: strength restart (archived Nov 10, 2026) ──────────────────────
  // One workout, done on both gym days. The row and leg curl deliberately reuse
  // their Phase 4 ids (u1_row, l1_leg_curl): same machines, so the logged history
  // and all-time bests stay attached — a restart at 60 lb must read as a restart
  // against the 85 lb she has already lifted, not as a brand-new "PR".
  R1: {
    label: "Strength Restart",
    subtitle: "Full body + left quad PT · same workout both gym days",
    exercises: [
      { id: "r1_warmup", name: "Warm-Up — Flat Treadmill Walk", sets: 1, reps: "5 min", target: "Easy, flat", tier: "A", rest: "—", weighted: false, timed: true, note: "Easy pace, no incline. Just getting warm and checking how the left knee feels before anything loads it." },
      {
        id: "r1_tke", name: "Left Band Terminal Knee Extension", sets: 1, reps: "10 reps, left only", target: "Lightest loop band", tier: "A", rest: "90 sec", weighted: false,
        loadType: "band", side: "L", holdSec: "2", band: "Lightest loop",
        note: "Anchor the band at knee height and face the anchor, band behind the left leg just above the knee. Hold the rack for balance, both feet planted. Start with a slight bend, straighten gently, hold 2 sec, return slowly. If standing feels unsteady, do the quad set instead — and log which one you did.",
        variants: [
          { key: "band_tke", name: "Standing band TKE", reps: "1 × 10, left only", note: "Slight bend → straighten gently → 2-sec hold → slow return." },
          { key: "quad_set", name: "Left quad set (towel)", reps: "6 × 5-sec holds", note: "Rolled towel under the left knee; gently press the knee down into it and hold 5 sec." },
        ],
      },
      { id: "r1_db_bench", name: "Dumbbell Bench Press (neutral grip)", sets: 2, reps: "8–10 reps", target: "20–25 lb per hand", tier: "A", rest: "90 sec", loadBasis: "per_hand", note: "Start at 20 per hand. Palms facing each other, and only lower as far as the shoulders are comfortable. End every set with about 3–4 clean reps left." },
      { id: "u1_row", name: "Seated Machine Row", sets: 2, reps: "8–10 reps", target: "60–70 lbs", tier: "A", rest: "90 sec", note: "Same row machine you logged before. Start at 60 and end every set with about 3–4 clean reps left. If you're on a different machine, pick the weight by how the set feels, not the number on the stack." },
      { id: "r1_glute_bridge", name: "Floor Glute Bridge", sets: 1, reps: "10 reps", target: "Bodyweight", tier: "A", rest: "90 sec", weighted: false, loadType: "bodyweight", note: "Feet flat, drive through the heels, squeeze at the top, lower with control." },
      { id: "l1_leg_curl", name: "Leg Curl (seated or lying)", sets: 1, reps: "10 reps", target: "40–45 lbs", tier: "B", rest: "90 sec", note: "Only if the knee feels comfortable today — skip it otherwise, the session still counts. Same machine as before. Start at 40, take about 2 sec to lower, end with 3–4 clean reps left. On a different machine, go by feel, not the stack number." },
    ],
    cooldown: ["Easy walking — 2–3 min"],
  },
  // Phase 5's short gym version (archived with R1): R1's essentials at the same
  // dose, nothing else. The lifts keep R1's ids so every set compares against
  // the same lift's history. It counted once toward the weekly floor and never
  // advanced the gym progression.
  S1: {
    label: "Short Gym Version",
    subtitle: "R1 essentials only · counts toward the week, doesn't move the progression",
    exercises: [],
    cooldown: [],
  },
  // Home fallback: counts toward the two weekly strength sessions, but it never
  // advances the gym progression (see PROGRESSION_SESSIONS).
  H1: {
    label: "Home Fallback",
    subtitle: "Counts as a strength day · doesn't move the gym progression",
    exercises: [
      { id: "h1_wall_pushup", name: "Wall Push-Up", sets: 1, reps: "8 reps", target: "Bodyweight", tier: "A", rest: "—", weighted: false, loadType: "bodyweight", note: "One round. Body in a straight line, lower with control." },
      { id: "h1_backpack_row", name: "Supported Backpack Row", sets: 1, reps: "10 each side", target: "~5 lbs", tier: "A", rest: "—", side: "each", note: "Free hand on a counter or chair for support. Pull the backpack toward the hip, slow on the way down." },
      { id: "h1_glute_bridge", name: "Floor Glute Bridge", sets: 1, reps: "10 reps", target: "Bodyweight", tier: "A", rest: "—", weighted: false, loadType: "bodyweight", note: "Drive through the heels, squeeze at the top, lower with control." },
    ],
    cooldown: [],
  },
  L1: {
    label: "Lower Strength",
    subtitle: "Knee + Ankle Priority",
    exercises: [
      // Tier A — essential
      { id: "l1_rdl", name: "Romanian Deadlift (BB)", sets: 4, reps: "5–7 reps", target: "150 lbs", tier: "A", rest: "2.5–3 min", note: "Primary strength lift. Hold ~150 for 4×5–7; progress the load only after you own the top of the range clean at ~2 RIR — no grinders, no testing a max. Hip hinge, flat back, bar close; drive the hips forward and finish with the glutes, not the low back. If the back rounds or you feel it in the low back, the load's too high for that day. Stop a rep short if the last set isn't there." },
      { id: "l1_leg_press", name: "Leg Press", sets: 3, reps: "8–10 reps", target: "255 lbs", tier: "A", rest: "2–3 min", note: "Strength range now — 3×8–10 (was 4×12). Pick a load for ~1–2 RIR. Feet high, stop at 90°, knee tracks straight and stays quiet throughout. Progress only when all three sets reach the top of the range clean." },
      { id: "l1_leg_curl", name: "Leg Curl", sets: 3, reps: "8–12 reps", target: "70 lbs", tier: "A", rest: "75–90 sec", note: "Keep the 3-sec eccentric — the slow lower is the knee's protective factor, so quality governs the load. Hamstring resilience for running." },
      // Tier B — useful
      { id: "l1_leg_ext", name: "Leg Extension (top 30° only)", sets: 2, reps: "10–15 reps", target: "120 lbs", tier: "B", rest: "60–90 sec", note: "Down to 2 sets — the leg press already supplies plenty of quad volume. Protected-ROM protocol stays: top-30° range only, non-negotiable, controlled throughout." },
      { id: "l1_calf_raise", name: "Calf Raise", sets: 3, reps: "10–15 reps", target: "Loaded", tier: "B", rest: "60–90 sec", note: "Kept because calf/ankle capacity is high-value for running durability. Full range, 3-sec lowering. Posterior tibial tendon resilience.", weighted: true },
      // Tier C — optional durability (never let these turn L1 into a 70+ min session)
      { id: "l1_pt_band", name: "Banded Foot Adduction / Inversion", sets: 3, reps: "15 each foot", target: "Light band", tier: "C", rest: "45–60 sec", note: "Optional posterior-tibial tendon loading (Kulig protocol) — run-readiness insurance when the ankle wants attention. Band around forefoot, pull inward and down, 3-sec slow return. Right foot first, supportive shoes.", weighted: false },
      { id: "l1_cars", name: "Ankle CARs", sets: 2, reps: "5 each direction/side", target: "Bodyweight", tier: "C", rest: "—", note: "Optional. Controlled ankle circles, full range, slow. Mobility + joint awareness. Right ankle first.", weighted: false },
      { id: "l1_balance", name: "Single-Leg Balance — Board", sets: 3, reps: "45 sec each leg", target: "Eyes closed", tier: "C", rest: "—", note: "Optional. Right foot first, eyes closed when stable. Ankle proprioception.", weighted: false, timed: true },
    ],
    cooldown: [
      "Standing Quad Stretch — 45 sec each leg",
      "Seated Hamstring Stretch — 45 sec each leg",
      "Calf Stretch — 60 sec each leg (straight + bent knee)",
    ],
  },
  U1: {
    label: "Upper Strength",
    subtitle: "Pull-Up Priority",
    exercises: [
      // Tier A — essential (pull-up ALWAYS first)
      { id: "u1_pullup", name: "Assisted Pull-Up", sets: 4, reps: "4–6 reps", target: "44 lb assist", tier: "A", rest: "2–3 min", note: "Always first — the biggest upper-body opportunity. LOG THE ASSISTANCE every set: '4×6' means nothing without it, and it's the number that has to come down. When you hit 4×6 clean at the current assist with ~1–2 RIR, drop the assistance by the smallest machine increment and rebuild within 4–6. Don't drop it if reps fall below 4 or the last set turns into a grinder. Full hang, chin over bar. Chipping toward a first strict pull-up.", weighted: false, loadType: "assistance" },
      { id: "u1_bench", name: "Barbell Bench Press", sets: 3, reps: "6–8 reps", target: "70 lbs", tier: "A", rest: "2–3 min", note: "3 sets now (was 4). Hold 70 for 6–8 until every set is clean at ~2 RIR, then take 75 (double progression). No testing, no grinders." },
      { id: "u1_ohp", name: "Barbell Overhead Press", sets: 3, reps: "6–8 reps", target: "50 lbs", tier: "A", rest: "2–3 min", note: "Working weight 50. Do NOT force 55 on a low-readiness day. Ribs down, squeeze glutes, don't lean back into the low back. ~2 RIR." },
      // Tier B — useful
      { id: "u1_row", name: "Machine Row", sets: 3, reps: "8–12 reps", target: "85 lbs", tier: "B", rest: "75–90 sec", note: "Fixed ROM removes the elbow tug of DB rows. Squeeze the shoulder blades, controlled return." },
      { id: "u1_face_pull", name: "Face Pull", sets: 2, reps: "15–20 reps", target: "Light cable/band", tier: "B", rest: "45–75 sec", note: "Shoulder/scapular health — rotator cuff, lower traps, rear delts, posture. Rope or band at eye height, pull to the forehead, elbows high, external-rotate at the end. Light and strict.", weighted: false },
      // Tier C — optional trunk
      { id: "u1_llr", name: "Lying Leg Raise", sets: 2, reps: "10–15 reps", target: "Bodyweight", tier: "C", rest: "45–75 sec", note: "Optional trunk work. Lower back pinned to the floor throughout — if it arches, bend the knees. Lower slowly, no momentum.", weighted: false },
    ],
    cooldown: [
      "Doorway Chest Stretch — 40 sec each side",
      "Cross-Body Shoulder Stretch — 40 sec each side",
      "Child's Pose + Lat Reach — 45 sec each side",
    ],
  },
  L2: {
    label: "Lower Hypertrophy",
    subtitle: "Unilateral + Posterior Chain",
    exercises: [
      // Tier A — essential
      { id: "l2_rdl", name: "Romanian Deadlift (BB)", sets: 3, reps: "10–12 reps", target: "95 lbs", tier: "A", rest: "90–120 sec", note: "Hypertrophy RDL — lighter than L1, higher reps, controlled tempo. This is NOT the L1 150-lb strength load; keep it around 95. Feel the hamstring stretch under load, then drive the hips forward and finish with the glutes, not the low back." },
      { id: "l2_rev_lunge", name: "Reverse Lunge", sets: 3, reps: "8–12 each leg", target: "Bodyweight → DBs", tier: "A", rest: "90–120 sec", note: "Unilateral anchor — attacks the left/right asymmetry. Step BACK, not forward, to keep weight over the front heel and minimize knee shear (knee-rehab friendly). Control depth, don't chase range; hold a rack lightly if balance needs it. Add DBs conservatively once 3×10 each leg is steady." },
      { id: "l2_hip_thrust", name: "Barbell / Machine Hip Thrust", sets: 3, reps: "8–12 reps", target: "Loaded", tier: "A", rest: "90–120 sec", note: "The week's hip-thrust home now — not on both lower days. Glute engine for running economy, pelvic stability, injury resilience; hip-dominant and knee-friendly. Ribs down, full hip extension, hard top squeeze, 2–3 sec lower; drive with the glutes, never the low back. Machine if available, else loaded bridge with a padded plate/DB across the hips.", weighted: true },
      // Tier B — useful
      { id: "l2_leg_curl", name: "Leg Curl", sets: 2, reps: "10–15 reps", target: "70 lbs", tier: "B", rest: "60–90 sec", note: "2 sets is enough here — hamstrings are already worked from the RDL. Add a 3rd only if they're fresh. Keep the 3-sec eccentric." },
      { id: "l2_hip_abd", name: "Hip Abduction / Adduction", sets: 2, reps: "12–20 reps", target: "75 lbs", tier: "B", rest: "45–75 sec", note: "Low-cost finisher. Both directions, 2-sec hold at peak, slow return. Glute medius + adductor. Lean torso slightly forward on abduction to bias glute over TFL." },
    ],
    cooldown: [
      "Pigeon / Figure-4 — 60 sec tighter side, 30 sec other",
      "Standing Quad Stretch — 45 sec each leg",
      "Seated Hamstring Stretch — 45 sec each leg",
    ],
  },
  U2: {
    label: "Upper Hypertrophy",
    subtitle: "Volume + Supersets",
    exercises: [
      // Tier A — essential
      { id: "u2_lat_pull", name: "Lat Pulldown", sets: 3, reps: "8–12 reps", target: "75–85 lbs", tier: "A", rest: "75–90 sec", note: "Lock in full ROM at the top of the range before nudging up. Rep quality over load. Next milestone 100." },
      { id: "u2_chest", name: "Chest Press", sets: 3, reps: "10–15 reps", target: "25 lbs", tier: "A", rest: "superset w/ row", note: "Superset with the row (non-competing — saves time). Hypertrophy focus, controlled tempo. Move up when the last 2 reps of each set stay clean." },
      { id: "u2_row", name: "Machine / Cable Row", sets: 3, reps: "10–15 reps", target: "Lighter than U1", tier: "A", rest: "superset w/ chest press", note: "Superset with chest press. Fixed ROM, hypertrophy focus — lighter than the U1 strength row, higher reps, controlled. Squeeze the shoulder blades." },
      // Tier B — useful
      { id: "u2_lat_raise", name: "Lateral Raise (DB)", sets: 3, reps: "12–20 reps", target: "10 lbs", tier: "B", rest: "superset w/ curls", note: "Superset with the biceps curl. Light, strict, no swing — lead with the elbows." },
      { id: "u2_bicep", name: "Bicep Curl (DB, supinated)", sets: 3, reps: "10–15 reps", target: "17.5 lbs", tier: "B", rest: "superset w/ lateral raise", note: "Superset with lateral raises. Full ROM, no swing. Move up when all sets are clean." },
      // Tier C — optional
      { id: "u2_tricep", name: "Triceps (machine/cable)", sets: 2, reps: "10–15 reps", target: "55 lbs", tier: "C", rest: "45–75 sec", note: "Optional — add when time and readiness allow. Machine or cable to protect the prior elbow tweak; flag if elbow pull returns." },
    ],
    cooldown: [
      "Doorway Chest Stretch — 40 sec each side",
      "Child's Pose + Lat Reach — 45 sec each side",
      "Seated Spinal Twist — 45 sec each side",
    ],
  },
  C1: {
    label: "Core + Stability",
    subtitle: "Zone 2 Day Core",
    exercises: [
      { id: "c1_dead_bug", name: "Dead Bugs", sets: 3, reps: "10 each side", target: "Bodyweight", note: "Anti-extension. Exhale fully, lower back pressed to floor throughout. Slow and controlled.", weighted: false },
      { id: "c1_pallof", name: "Pallof Press", sets: 3, reps: "10 each side", target: "Light cable/band", note: "Anti-rotation. Press out, hold 2 sec, resist the pull. Hips and shoulders square.", weighted: false },
      { id: "c1_side_plank", name: "Side Plank", sets: 3, reps: "30–45 sec each side", target: "Bodyweight", note: "Anti-lateral-flexion. Stack hips, straight line head to heel. Hip dips when 45 sec is easy.", weighted: false, timed: true },
      { id: "c1_bird_dog", name: "Bird Dog", sets: 3, reps: "8 each side", target: "Bodyweight", note: "Anti-rotation + stability. Opposite arm and leg, no hip rotation, pause 2 sec at extension.", weighted: false },
      { id: "c1_rev_crunch", name: "Reverse Crunch", sets: 3, reps: "12–15 reps", target: "Bodyweight", note: "Lower-ab flexion, controlled. Posterior pelvic tilt, no momentum. Lower slowly.", weighted: false },
      { id: "c1_glute_brdg", name: "Glute Bridge / Hip Thrust", sets: 3, reps: "10–12 reps", target: "Bodyweight → loaded", note: "Same 3-rung progression as L2 but kept MODERATE here — this is the Zone 2 day, so glute volume not max load. RUNG 1 bodyweight floor bridge, RUNG 2 plate/DB across hips (padded), RUNG 3 hip thrust machine (form session first, ribs down, squeeze with glutes not low back). Drive through heels, full hip extension, hard top squeeze, controlled lower. VARIATION: single-leg bodyweight, 12 each leg, for the left-right asymmetry.", weighted: true },
      { id: "c1_hip_abd", name: "Hip Abduction (machine)", sets: 3, reps: "12–15 reps", target: "Moderate load", note: "Glute medius — the shaping/rounding piece, not the bulk. 2-sec hold at peak, slow return. Lean torso slightly forward to bias glute over TFL. Moderate load on the Zone 2 day; this is not where you chase a PR.", weighted: true },
      { id: "c1_balance", name: "Single-Leg Balance — Board", sets: 3, reps: "45 sec each leg", target: "Eyes closed", note: "Right foot first. Eyes closed when stable. Ankle proprioception.", weighted: false, timed: true },
    ],
    cooldown: [
      "Child's Pose — 60 sec",
      "Supine Spinal Twist — 45 sec each side",
      "Figure-4 Glute Stretch — 45 sec each side",
    ],
  },
  G1: {
    label: "Glute Focus (4th session)",
    subtitle: "Your fourth day — when recovery is clearly there",
    exercises: [
      { id: "g1_note", name: "READ FIRST — when to run this", sets: 1, reps: "—", target: "4th session", note: "This is the fourth strength/accessory session you're aiming for each cycle — run it when recovery capacity is clearly available (joints quiet, energy good, not already stacked on hard days). It's still the FIRST thing to drop: skip it during run-volume build-ups, deload weeks, or any stretch already at your hard-session ceiling. If adding it would make the cycle harder instead of better, don't. ~25–30 min, hip-dominant and knee-friendly throughout.", weighted: false },
      { id: "g1_hip_thrust", name: "Glute Bridge / Hip Thrust", sets: 4, reps: "8–12 reps", target: "Bodyweight → loaded", note: "The main event on this day. Same 3-rung progression — bodyweight floor bridge, then loaded (padded plate/DB), then machine. Heavier and higher set count than the C1/L2 versions since this day is built around it. Ribs down, full hip extension, hard top squeeze, 2–3 sec lower. Knee-friendly: hip-dominant, minimal knee shear.", weighted: true },
      { id: "g1_split_sq", name: "Rear-Foot-Elevated Split Squat", sets: 3, reps: "8–10 each leg", target: "Bodyweight → DBs", note: "Single-leg glute and quad under stretch. Rear foot on a low bench, torso slightly forward to bias glute, knee tracks over mid-foot, do not let it cave in. KNEE NOTE: control depth, stop short of any left-knee pinch — this is more knee-involved than the bridge, so ease in and back off if the knee talks. Hold a rack lightly for balance if needed.", weighted: true },
      { id: "g1_hip_abd", name: "Hip Abduction (machine)", sets: 3, reps: "12–15 reps", target: "Moderate-heavy", note: "Glute medius shaping. 2-sec hold at peak, slow return. Lean torso slightly forward to bias glute over TFL. Can go a touch heavier here than on the C1 day.", weighted: true },
      { id: "g1_kickback", name: "Cable / Banded Glute Kickback", sets: 3, reps: "12–15 each leg", target: "Light-moderate", note: "Hip extension isolation. Squeeze at the top, no lower-back arch — the movement is at the hip, not the spine. Slow return. Good end-of-session burnout that keeps load off the knee entirely.", weighted: true },
      { id: "g1_frog", name: "Frog Pump", sets: 2, reps: "20–25 reps", target: "Bodyweight → plate", note: "Finisher. Soles of feet together, knees out, pump the hips up with a hard squeeze. High-rep glute burnout, near-zero knee involvement. Add a light plate on the hips once bodyweight is easy.", weighted: true },
    ],
    cooldown: [
      "Figure-4 Glute Stretch — 60 sec tighter side, 30 sec other",
      "Half-Kneeling Hip Flexor Stretch — 45 sec each side",
      "Pigeon — 45 sec each side",
    ],
  },
};

// S1 (archived) is derived, not retyped: R1's essential (Tier A) lifts at the same dose.
SESSIONS.S1.exercises = SESSIONS.R1.exercises
  .filter((e) => (e.tier ?? "A") === "A")
  .map((e) => ({ ...e }));
SESSIONS.S1.cooldown = [...SESSIONS.R1.cooldown];

export const SESSION_ORDER: SessionKey[] = ["A", "B", "P1", "R1", "S1", "H1", "L1", "U1", "C1", "L2", "U2", "G1"];

/**
 * The sessions this phase actually trains. Everything else in SESSIONS stays so
 * earlier logs keep their labels and exercise names, but it isn't offered as
 * current work.
 */
export const ACTIVE_SESSIONS: SessionKey[] = ["A", "B", "H1"];

/** Sessions whose next morning gets the stairs check (the gym workout). */
export const STAIRS_CHECK_SESSIONS: SessionKey[] = ["A", "B"];

/**
 * Sessions that move the progression. H1 (home fallback) counts toward the
 * weekly strength total but never advances the gym progression.
 */
export const PROGRESSION_SESSIONS: SessionKey[] = ["A", "B"];

// ─── Rolling training model ──────────────────────────────────────────────────
//
// Nothing is pinned to a weekday. Phase 6 alternates two gym workouts, A and B,
// twice a week with at least 48 hours between the two. The next one is chosen
// from when the last one happened and how she's recovering — not from what day
// it is.

/** The strength rotation. Phase 6 alternates A and B. */
export const SESSION_SEQUENCE: SessionKey[] = ["A", "B"];

/**
 * Training goals as canonical WEEKLY rates — the authoritative unit. Anything
 * that reasons about a different span must SCALE these to that span itself.
 *
 * `windowDays` is ONLY the dose view's display window, and it is 7 so a count
 * over the window and a weekly rate share a unit — no scaling, no mismatch.
 */
export const ROLLING_TARGETS = {
  /** Strength sessions per week: A or B at the gym, or H1 at home in its place. */
  strength: 2,
  // No easy-aerobic target: Hannah removed it on 2026-11-12. Aerobic work is
  // counted on the week card, not measured against a quota.
  /** Run progressions per week. Zero = no quota. Running went back in on
   *  2026-11-18 and on hold again with her PT plan on 2026-12-10, until the
   *  right ankle is assessed; src/lib/holds.ts says which. */
  run: 0,
  /** Complete physical recovery days per week — exactly one. */
  recovery: 1,
  /** Display-only: the dose view's rolling window. */
  windowDays: 7,
  /** Minimum hours between the start of one strength session and the next. */
  minHoursBetweenStrength: 48,
} as const;

/** One-paragraph description of this phase's model, for the coach. */
export const PHASE_MODEL_SUMMARY =
  "Full-body A/B: alternate Workout A and Workout B, two strength sessions a week, at least 48 hours apart, ~45–60 minutes. The first four lifts are the core session; the last two are optional. Weights are first-session trial ranges. H1 is the home fallback — it counts toward the two weekly sessions but never advances progression. Running is on hold until her right ankle is assessed (January 2027), from her PT plan (2026-12-10).";

/** Sequencing rules the coach applies when recommending the next session. */
export const ROLLING_RULES: string[] = [
  "Alternate A → B → A, two strength sessions a week, at least 48 hours apart (start to start).",
  "Straight sets, not a circuit. Rest 2–3 min on leg press, barbell bench and RDL; 90–120 sec on DB press, rows, pulldowns, curls and hip thrusts; 60–90 sec on calf raises and core. Never shorten compound rest to fit the time — offer the core-only version (first four lifts) instead.",
  "Start around three clean reps in reserve. Every weight is a first-session trial range: after warm-up sets, 5+ clean reps left and comfortable → small increase; fewer than 2 left → reduce.",
  "Planned and completed weights stay distinct. A machine weight never transfers to different equipment without recalibrating. Barbell weights are total; dumbbell weights are per hand.",
  "Working-set counts stay as written for the first two weeks. Progress a lift by the smallest practical weight step only after the top of its rep range at ~2–3 reps in reserve across two exposures, with no worse symptoms — and for lower-body lifts, a same or steadier next-morning stairs answer. She confirms every change. No training to failure, no automatic extra sets.",
  "If even a light leg-press warm-up feels unreliable, she skips it and records why.",
  "No loaded step-downs. Single-leg pressing is the left leg only, from her PT plan (2026-12-10). No overhead pressing while end-range shoulder pain persists; press in comfortable ranges, swap the pulldown for a seated row if reaching overhead hurts, and pressing may be omitted if grip and range changes don't make it comfortable.",
  "The stair stepper and loaded step-downs stay out while ordinary stair descent still feels shaky. Running and jumping are on hold until her right ankle is assessed (January 2027), from her PT plan (2026-12-10).",
  "H1 (home fallback) counts once toward the weekly two and never advances progression.",
];

// ─── Next-morning stairs check ───────────────────────────────────────────────
//
// How ordinary stairs felt the morning after a gym session. It gates lower-body
// increases in the active plan (see ROLLING_RULES); the Phase 5 restart ladder it
// used to drive lives on as plan data in src/lib/plan.ts.

export type StairsResponse = "steadier" | "same" | "shakier" | "no_stairs";

export const STAIRS_OPTIONS: { value: StairsResponse; label: string }[] = [
  { value: "steadier", label: "Steadier" },
  { value: "same", label: "Same" },
  { value: "shakier", label: "Shakier" },
  { value: "no_stairs", label: "Didn't use stairs" },
];

/** Only "same" or "steadier" count as a well-tolerated session. "Didn't use
 *  stairs" is no evidence either way — it neither counts nor resets. */
export function isTolerated(r: StairsResponse | null | undefined): boolean {
  return r === "same" || r === "steadier";
}

/** Plain label for a tier (undefined tiers on C1/G1 read as essential). */
export function tierLabel(tier?: Tier): string {
  return tier === "B" ? "Useful" : tier === "C" ? "Optional" : "Essential";
}

/** Seconds of programmed rest between hard sets, parsed from the `rest` string. */
function restSeconds(rest?: string): number {
  if (!rest) return 60;
  if (/superset/i.test(rest)) return 30;
  if (rest.trim() === "—") return 20;
  const min = rest.match(/(\d+(?:\.\d+)?)\s*(?:[–-]\s*(\d+(?:\.\d+)?))?\s*min/i);
  if (min) return ((Number(min[1]) + (min[2] ? Number(min[2]) : Number(min[1]))) / 2) * 60;
  const sec = rest.match(/(\d+)\s*(?:[–-]\s*(\d+))?\s*sec/i);
  if (sec) return (Number(sec[1]) + (sec[2] ? Number(sec[2]) : Number(sec[1]))) / 2;
  return 60;
}

function exerciseSeconds(e: Exercise): number {
  const workPerSet = e.timed ? 50 : 40; // rough per-set execution
  const sides = e.side === "each" ? 2 : 1;
  const warmups = (e.warmupSets ?? 0) * (40 + 60); // lighter set + a short breather
  return e.sets * sides * workPerSet + Math.max(0, e.sets - 1) * restSeconds(e.rest) + warmups + 25; // + transition
}

/** Prescribed rest as a range in seconds ("2–3 min" → 120–180). The rest timer
 *  runs to the low end and shows the range. null when there's no rest ("—"). */
export function restRange(rest?: string): { min: number; max: number; label: string } | null {
  if (!rest || rest.trim() === "—" || /superset/i.test(rest)) return null;
  const min = rest.match(/(\d+(?:\.\d+)?)\s*(?:[–-]\s*(\d+(?:\.\d+)?))?\s*min/i);
  if (min) return { min: Number(min[1]) * 60, max: Number(min[2] ?? min[1]) * 60, label: rest };
  const sec = rest.match(/(\d+)\s*(?:[–-]\s*(\d+))?\s*sec/i);
  if (sec) return { min: Number(sec[1]), max: Number(sec[2] ?? sec[1]), label: rest };
  return null;
}

export type SessionDuration = {
  /** Warm-up + Tier A only. */
  essential: number;
  /** Warm-up + Tier A + Tier B — the normal session. */
  normal: number;
  /** Everything, including Tier C. */
  all: number;
};

/**
 * A rough minutes estimate for a session, split by how far she takes it. Feeds
 * the pre-session estimate (§11, estimate-only — no guardrail flag). Warm-up is
 * a flat 5 min; per-set time is deliberately coarse.
 */
export function sessionDuration(exercises: Exercise[]): SessionDuration {
  const WARMUP = 300;
  let a = 0;
  let b = 0;
  let c = 0;
  for (const e of exercises) {
    const s = exerciseSeconds(e);
    const t = e.tier ?? "A";
    if (t === "A") a += s;
    else if (t === "B") b += s;
    else c += s;
  }
  const min = (sec: number) => Math.round(sec / 60);
  return {
    essential: min(WARMUP + a),
    normal: min(WARMUP + a + b),
    all: min(WARMUP + a + b + c),
  };
}

/** The next strength session in the rotation after the last one she completed. */
export function nextStrengthSession(lastCompleted: SessionKey | null): SessionKey {
  if (!lastCompleted) return SESSION_SEQUENCE[0];
  const i = SESSION_SEQUENCE.indexOf(lastCompleted);
  if (i === -1) return SESSION_SEQUENCE[0];
  return SESSION_SEQUENCE[(i + 1) % SESSION_SEQUENCE.length];
}

/** Shared fuel options — the same question wherever it's asked. */
export const FUEL_OPTIONS = [
  { value: "protein_carbs", label: "Protein + carbs" },
  { value: "protein", label: "Protein only" },
  { value: "carbs", label: "Carbs only" },
  { value: "nothing", label: "Nothing" },
  { value: "unsure", label: "Not sure" },
] as const;

export const FUEL_TIMING_OPTIONS = [
  { value: "0-30min", label: "<30 min" },
  { value: "30-60min", label: "30–60" },
  { value: "60-120min", label: "1–2 hr" },
  { value: "2h+", label: "2 hr+" },
] as const;

export const XTRAIN_MODALITIES = [
  "Zone 2 bike",
  // Commuting by bike is training, not transport — logging it here means it
  // counts toward the aerobic dose like anything else.
  "Bike commute",
  "Swim",
  "Sauna",
  "Dance",
  "Yoga",
  "Walk",
  "Bike (other)",
  "Other",
];

export type Traffic = { light: Light; label: string; advice: string };

/** A 0–10 score as typed, or null when nothing was entered. Blank is NOT 0. */
export function parseScore(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const t = String(v).trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * The run's next-morning light. A missing score is missing, not zero: with
 * neither score entered there is no light at all ("none"), and with one entered
 * the light is judged on that one and says so. Before Nov 2026 a blank was
 * read as 0, which turned every unanswered morning into "Green — proceed".
 */
export function runTraffic(knee: number | string | null | undefined, ankle: number | string | null | undefined): Traffic {
  const k = parseScore(knee);
  const a = parseScore(ankle);
  if (k == null && a == null)
    return {
      light: "none",
      label: "No next-morning check yet",
      advice: "Add the next-morning knee and ankle scores. Until then this run says nothing about the next one.",
    };
  const partial = k == null || a == null ? ` (only ${k == null ? "ankle" : "knee"} scored)` : "";
  const mx = Math.max(k ?? 0, a ?? 0);
  if (mx <= 2)
    return {
      light: "green",
      label: `Green — proceed next run as planned${partial}`,
      advice: "Both signals quiet. Proceed to next run as scheduled.",
    };
  if (mx <= 3)
    return {
      light: "yellow",
      label: `Yellow — freeze volume, refine form${partial}`,
      advice: "Borderline. Freeze volume — repeat same distance before adding more.",
    };
  return {
    light: "red",
    label: `Red — bike/pool only, flag for PT${partial}`,
    advice: "One or both signals elevated. Do not increase volume. Bike or pool if red.",
  };
}

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
