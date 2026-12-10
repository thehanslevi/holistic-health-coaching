// The block and the days the coach writes, and the checks that stand between
// the coach and her screen.
//
// The plan used to be a fixed rotation typed into program.ts: the coach could
// review it, but its advice never reached the workout. Here the coach designs a
// block of three to five weeks (an aim, the main lifts, a target for each lift
// in each week, what changes from the current plan), then writes each day from
// it (which day, what, the lifts in order, at what load, and why). Code checks
// both against her sheet before she sees either. The coach proposes; the check
// can send it back. The limits come from data she can edit (holds, spacing,
// the stairs answer), not from this file.
//
// Pure and dependency-free, so it is unit-testable without the app around it.

export type Discipline = "strength" | "run" | "activity" | "rest";
export const DISCIPLINES: Discipline[] = ["strength", "run", "activity", "rest"];

export type PlannedLift = {
  /** Library id when the lift is on record; absent for a lift she's never logged. */
  exerciseId?: string;
  name: string;
  sets: number;
  /** "8–10", "6 per side", "30 sec". */
  reps: string;
  /** "155–175 lb", "25 lb per hand", "44 lb assist", "Bodyweight". */
  target: string;
  /** One line. Required the first time a lift appears and whenever its dose
   *  changes; left out when there is nothing new to say. */
  why?: string;
  /** false = the first thing to drop when she's short on time. */
  core: boolean;
  /** What to do instead when the equipment is taken. */
  standIn?: { exerciseId?: string; name: string; target?: string };
};

/** Ankle work, knee PT, run prep: rides along on a day, by name from her care shelf. */
export type CareDose = { name: string; when: "before" | "after" | "any time"; dose?: string };

export type PlannedDay = {
  date: string;
  discipline: Discipline;
  title: string;
  /** A session the week is built around (the rest support it). */
  key: boolean;
  minutes: number | null;
  /** Why this sits on this day. */
  purpose: string;
  /** Strength: the lifts, in the order to do them. */
  lifts?: PlannedLift[];
  /** Activity days: which one, by name from her activities. */
  activity?: string;
  /** Run and activity days: what to do, in a sentence or two. */
  detail?: string;
  care?: CareDose[];
  /** Rewrites only: why this session differs from what the plan had on its
   *  date. It is the red pen's margin note. */
  changeWhy?: string;
};

export type WeekDraft = {
  days: PlannedDay[];
  /** What changed from the current plan, and why. */
  changes: { what: string; why: string }[];
  /** The coach's message to her about these days: four sentences at most. */
  note: string;
};

export type BlockLift = {
  exerciseId?: string;
  name: string;
  /** Which workout it lives in ("A", "B", or a new workout's name). */
  workout: string;
  /** Why this lift is one the block is measured by. */
  role: string;
  /** Its target in each week of the block, first week first. */
  byWeek: string[];
  /** What has to be true before the target rises (required for a leg lift that rises). */
  gate?: string;
};

export type BlockDraft = {
  name: string;
  /** One aim she can measure at the end. */
  aim: string;
  /** Monday the block starts (ISO). */
  startsOn: string;
  weeks: number;
  lifts: BlockLift[];
  /** Running in each week of the block, first week first, in minutes. */
  running: string[];
  /** Aerobic work that isn't running (bike, swim, walk, a class), each week,
   *  with how long and how hard. */
  aerobic: string[];
  /** Structural changes from the current plan, and why. */
  changes: { what: string; why: string }[];
};

/** Something she's put on hold. `pattern` is a case-insensitive regex. */
export type Hold = { label: string; pattern: string; reason: string };

export type LiftFacts = {
  name: string;
  region?: "lower" | "upper" | "core";
  loadType?: string;
  increment?: number;
  /** The current plan's target text, when the lift is in the rotation. */
  planTarget?: string | null;
  /** Heaviest working set of her most recent session with this lift (lb). */
  lastWeightLb?: number | null;
  /** Her most recent reps-left answer for the lift. */
  lastRir?: number | null;
  /** When she last logged it (ISO). */
  lastDate?: string | null;
  /** Assisted lifts: the assistance on her last session. */
  lastAssistLb?: number | null;
  /** Working sets the current plan gives it. */
  planSets?: number | null;
  /** The current plan's rep prescription ("6–8 reps"). */
  planReps?: string | null;
  /** Reps on her last session's heaviest set. */
  lastReps?: number | null;
};

export type CheckContext = {
  /** First and last date the days must cover (ISO, inclusive). */
  from: string;
  to: string;
  /** The Monday a new block must start on. */
  blockStart: string;
  holds: Hold[];
  /** Days between strength sessions: 2 = at least 48 hours. */
  minDaysBetweenStrength: number;
  /** Her most recent strength session, for spacing against the first planned one. */
  lastStrengthDate: string | null;
  /** The latest full session's next-morning stairs answer was same or steadier. */
  stairsOk: boolean;
  library: Record<string, LiftFacts>;
  /** Names an activity day may use. */
  activities: string[];
  /** Names a care entry may use (items and routines). */
  care: string[];
  /** Lifts she's never logged, at most this many. */
  maxNewLifts: number;
  /** The accepted block the days are written from. */
  block?: BlockDraft | null;
  /** Strength sessions allowed per Monday–Sunday week. */
  strengthPerWeek: number;
  /** Strength sessions already logged (ISO dates), for the weekly count. */
  loggedStrengthDates: string[];
  /** Sessions at a load before it may rise (her plan says two). */
  exposures: number;
  /** Activities that count as aerobic work. */
  aerobicActivities: string[];
  /** Care routines and what is in them, for spotting the same drill twice. */
  careRoutines: Record<string, string[]>;
  /** The activities she named as hers. */
  herActivities: string[];
  /** Most working sets any lift has in the current plan. */
  maxSets: number;
  today: string;
  /** Her week beyond strength (runs, rides, swims, rest, hours); null = none set. */
  week?: WeekShape | null;
  /** Rewrites only: the sessions the plan has in these dates that are still to
   *  do, in order. A rewritten entry that differs from one of these owes a
   *  reason (the red pen's margin note). */
  previous?: PlannedDay[];
};

/** Mirrors WeekTargets in plan.ts (kept structural so this file stays pure). */
export type WeekShape = {
  runs: number;
  bike: number;
  longBikeMin: number;
  swim: [number, number];
  restDays: number;
  hours: [number, number];
  /** Mirrors WeekCountsAs in plan.ts. */
  countsAs?: { strength: string[]; rideOrSwim: string[]; onTop: string[] };
};

const BIKE = /\bbike\b|\bspin\b|\bcycl/i;
const SWIM = /\bswim/i;

/** Most sessions one date may hold. Her week is 9–10 sessions over six
 *  training days, so some days carry two (2026-11-18). */
export const MAX_SESSIONS_PER_DAY = 2;

const orList = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`);

export function weekShapeText(w: WeekShape, strengthPerWeek: number): string {
  const swim = w.swim[0] === w.swim[1] ? `${w.swim[0]}` : `${w.swim[0]} to ${w.swim[1]}`;
  const rides = `${w.bike} ride${w.bike === 1 ? "" : "s"}${w.bike && w.longBikeMin > 0 ? ` (${w.bike === 1 ? "" : "one of them "}${w.longBikeMin} minutes or more)` : ""}`;
  const base = `${strengthPerWeek} strength sessions, ${w.runs ? `${w.runs} run${w.runs === 1 ? "" : "s"}` : "no runs"}, ${rides}, ${swim} swim${w.swim[1] === 1 ? "" : "s"}, ${w.restDays} rest day${w.restDays === 1 ? "" : "s"}, ${w.hours[0]} to ${w.hours[1]} hours in all`;
  const c = w.countsAs;
  if (!c) return base;
  const more = [
    c.strength.length ? `${orList(c.strength)} can take one of the strength sessions (it counts as one, and the spacing applies to it)` : "",
    c.rideOrSwim.length ? `${orList(c.rideOrSwim)} can take a ride's or a swim's place` : "",
    c.onTop.length ? `${orList(c.onTop)} is its own hard session on top of the week (not counted, not in the hours), never on a day with a run or a strength session` : "",
  ].filter(Boolean);
  return more.length ? `${base}. Her answers on where her other activities sit: ${more.join("; ")}` : base;
}

/** What an entry counts as in her week. */
export type SessionKind = "strength" | "run" | "ride" | "swim" | "rideOrSwim" | "onTop" | "rest" | "other";

const named = (list: string[] | undefined, name: string) => !!name && (list ?? []).some((n) => n.trim().toLowerCase() === name);

export function kindOf(d: Pick<PlannedDay, "discipline" | "activity" | "title">, countsAs?: WeekShape["countsAs"]): SessionKind {
  if (d.discipline === "strength") return "strength";
  if (d.discipline === "run") return "run";
  if (d.discipline === "rest") return "rest";
  const name = d.activity?.trim().toLowerCase() ?? "";
  if (named(countsAs?.strength, name)) return "strength";
  if (named(countsAs?.onTop, name)) return "onTop";
  if (named(countsAs?.rideOrSwim, name)) return "rideOrSwim";
  const text = `${d.activity ?? ""} ${d.title ?? ""}`;
  if (BIKE.test(text)) return "ride";
  if (SWIM.test(text)) return "swim";
  return "other";
}

/** Weeks away from a lift after which it comes back easier than she left it. */
export const GAP_DAYS = 42;

export type Problem = { rule: string; message: string };

export function addDaysISO(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** The Monday of the week holding `iso`. */
export function mondayOfISO(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDaysISO(iso, -((dow + 6) % 7));
}

/** What a session asks of her. Two that match are the same session, whatever
 *  their reasons say; a rewrite keeps those as they were. */
export function substanceOf(d: PlannedDay): string {
  return JSON.stringify([
    d.discipline,
    d.title?.trim().toLowerCase(),
    d.minutes ?? null,
    d.activity?.trim().toLowerCase() ?? null,
    d.detail?.trim() ?? null,
    !!d.key,
    (d.lifts ?? []).map((l) => [l.exerciseId ?? l.name.trim().toLowerCase(), l.sets, l.reps, l.target, !!l.core]),
    (d.care ?? []).map((c) => [c.name.trim().toLowerCase(), c.when, c.dose ?? ""]),
  ]);
}

/** The dates in `days`, grouped by the Monday of their week. */
function groupDates(days: { date: string }[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const d of days) {
    const wk = mondayOfISO(d.date);
    out.set(wk, (out.get(wk) ?? new Set<string>()).add(d.date));
  }
  return out;
}

/** Highest load named in a target ("155–175 lb" → 175). Null for assistance,
 *  bodyweight, bands and anything without a number. */
export function targetHighLb(target: string | null | undefined): number | null {
  if (!target || /assist|bodyweight|band/i.test(target)) return null;
  const nums = (target.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.max(...nums) : null;
}

const DEFAULT_STEP = { lower: 10, upper: 5, core: 5 } as const;
const stepOf = (facts: LiftFacts | undefined) => facts?.increment ?? DEFAULT_STEP[facts?.region ?? "upper"];

/** Lowest load named in a target ("155–175 lb" → 155). */
export function targetLowLb(target: string | null | undefined): number | null {
  if (!target || /assist|bodyweight|band/i.test(target)) return null;
  const nums = (target.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.min(...nums) : null;
}

/** Assistance named in a target ("44 lb assist" → 44). */
export function targetAssistLb(target: string | null | undefined): number | null {
  if (!target || !/assist/i.test(target)) return null;
  const m = target.match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** The least assistance an assisted lift may have right now: no less than she
 *  last used, and more after a long gap. Null when there's no record. */
export function assistFloor(facts: LiftFacts, today: string): { lb: number; because: string } | null {
  if (facts.loadType !== "assistance" || facts.lastAssistLb == null) return null;
  const gap = facts.lastDate ? daysBetween(facts.lastDate, today) : 0;
  if (gap >= GAP_DAYS) {
    return { lb: facts.lastAssistLb + 1, because: `she last used ${facts.lastAssistLb} lb assist ${Math.round(gap / 7)} weeks ago; after that long it comes back with more help` };
  }
  return { lb: facts.lastAssistLb, because: `she last used ${facts.lastAssistLb} lb assist` };
}

/** The most a lift may be loaded right now, or null when there's no number to hold it to. */
export function loadCeiling(facts: LiftFacts, stairsOk: boolean): { lb: number; because: string } | null {
  if (facts.loadType && facts.loadType !== "external") return null;
  const planHigh = targetHighLb(facts.planTarget);
  const step = stepOf(facts);
  // Her plan: fewer than 2 clean reps left → reduce. Not when she ran the set
  // well past the prescribed reps: 65 × 12 against 6–8 reps (Nov 16) says
  // nothing about 65 being too heavy for 6–8.
  const repTop = facts.planReps ? Number((facts.planReps.match(/(\d+)\s*(?:[–-]\s*(\d+))?/) ?? [])[2] ?? (facts.planReps.match(/(\d+)/) ?? [])[1]) : NaN;
  const pastRange = facts.lastReps != null && Number.isFinite(repTop) && facts.lastReps > repTop;
  if (facts.lastRir != null && facts.lastRir < 2 && pastRange && facts.lastWeightLb != null) {
    return { lb: facts.lastWeightLb, because: `her last session went to ${facts.lastReps} reps at ${facts.lastWeightLb} lb against ${facts.planReps}; hold that load inside the range` };
  }
  if (facts.lastRir != null && facts.lastRir < 2) {
    const left = facts.lastRir < 0 ? "form broke" : `${facts.lastRir} clean rep${facts.lastRir === 1 ? "" : "s"} left`;
    if (facts.lastWeightLb != null) {
      return { lb: facts.lastWeightLb - step, because: `her last session ended with ${left} at ${facts.lastWeightLb} lb, and her plan says to reduce` };
    }
    const low = targetLowLb(facts.planTarget);
    if (low != null) {
      return { lb: low, because: `her last session ended with ${left}, and her plan says to reduce: start at the bottom of ${facts.planTarget}` };
    }
  }
  if (planHigh != null) {
    if (facts.region === "lower" && !stairsOk) {
      return { lb: planHigh, because: `a leg lift stays at the plan's ${facts.planTarget} until the stairs answer is same or steadier` };
    }
    return { lb: planHigh + step, because: `one ${step} lb step above the plan's ${facts.planTarget}` };
  }
  if (facts.lastWeightLb != null) {
    return { lb: facts.lastWeightLb, because: `a lift coming back starts at or below its last logged load (${facts.lastWeightLb} lb)` };
  }
  return null;
}

// She asked for nothing on nutrition (2026-11-18).
// Her copy rules (hrl-voice), the ones a pattern can catch.
const VOICE: { re: RegExp; say: string }[] = [
  { re: /\b(she|her|hers|herself)\b/i, say: "Write to her as \"you\", not about her." },
  { re: /\bhonest(ly)?\b|\bactual(ly)?\b/i, say: "Leave out \"honest\" and \"actually\"." },
  { re: /medication|wegovy|ozempic|glp-?1/i, say: "Don't remind her what lifting does on the medication; she knows." },
  { re: /flying blind|the groove|crushing it|let'?s go|you'?ve got this|\blives\b|\bground (?:out|through|it)\b|\bground \d|\bgrind(er|ing)?\b|\bown it\b/i, say: "No slang, metaphors or cheering." },
  { re: /\btrial (load|range|weight)\b|\bgated\b|\bclean read\b/i, say: "Plan jargon (\"trial load\", \"gated\", \"clean read\"); say what to do." },
  { re: /\b(first time logged|never logged|on record|no (?:knee )?score|in (?:your|the) log|logs? show)\b/i, say: "Coach her; don't narrate the app's records." },
  { re: /\s—\s.*\b(not|isn't|but)\b|\bisn'?t\b[^.]*\s—\s/i, say: "No em-dash contrast lines." },
];

const NUTRITION = /\b(protein|calories?|carbs?|carbohydrates?|macros?|meals?|meal-prep|snacks?|fuel(?:l?ing|ed)?|hydrat\w*|eat(?:ing|en)?|diet)\b/i;

const liftKey = (l: { exerciseId?: string; name: string }) => l.exerciseId ?? `name:${l.name.trim().toLowerCase()}`;
const sameLift = (a: { exerciseId?: string; name: string }, b: { exerciseId?: string; name: string }) => liftKey(a) === liftKey(b);

function voiceProblems(texts: string[], where: string): Problem[] {
  const out: Problem[] = [];
  for (const v of VOICE) {
    const hit = texts.find((t) => v.re.test(t ?? ""));
    if (hit) out.push({ rule: "voice", message: `${where}: ${v.say} ("${hit.slice(0, 90)}")` });
  }
  return out;
}

/** "Seated Machine Row" and "Machine / Cable Row" are one movement; so are
 *  "Barbell Romanian Deadlift" and "Romanian Deadlift (BB)". */
export function movementOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/terminal knee extension/g, "tke")
    .replace(/\b(bb|db|barbell|dumbbell|machine|cable|seated|standing|lying|bilateral|neutral-grip|neutral|grip|left|right|band|banded|resisted|single|other|light|heavy|\/)\b/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Effort is set out of 10. A heart-rate number needs her zones, and there are
// none on record: on 2026-11-18 the coach made up a 150 ceiling, which she
// called random and far too low.
const EFFORT = /\brpe\b|\d+(?:\s*[–-]\s*\d+)?\s*(?:\/|out of)\s*10\b|\beffort (?:of )?\d/i;
const HR_NUMBER = /\b(?:hr|heart[- ]rate)\b[^.;]{0,25}?\b(?:ceiling|cap|under|below|limit|max|keep|stay)\b[^.;]{0,12}?\d{2,3}\b|\b(?:hr|heart[- ]rate)\s*(?:≤|<|<=)\s*\d{2,3}\b|\b(?:hr|heart[- ]rate)\s*\d{2,3}\s*or\s*(?:under|below|less|lower)\b|\b(?:under|below|ceiling of|cap of)\s*\d{2,3}\s*bpm\b/i;

/** She's an athlete: an easy aerobic session is a real session (2026-11-18). */
export const EASY_SESSION_MIN = 45;

function compileHolds(holds: Hold[]) {
  return holds.map((h) => ({ ...h, re: new RegExp(h.pattern, "i") }));
}

/** Everything wrong with a block, in words the coach can act on. */
export function checkBlock(block: BlockDraft, ctx: CheckContext): Problem[] {
  const out: Problem[] = [];
  const add = (rule: string, message: string) => out.push({ rule, message });
  const holds = compileHolds(ctx.holds);

  if (!block?.name?.trim() || !block?.aim?.trim()) add("block", "Name the block and give it one aim she can measure.");
  if (block?.startsOn !== ctx.blockStart) add("block", `The block starts on Monday ${ctx.blockStart}.`);
  const weeks = block?.weeks;
  if (!(Number.isInteger(weeks) && weeks >= 3 && weeks <= 5)) {
    add("block", "A block runs three to five weeks.");
    return out;
  }

  const lifts = block.lifts ?? [];
  if (lifts.length < 3) add("lifts", "Name at least three main lifts the block is measured by.");
  const newLifts = new Set<string>();
  let anythingMoves = false;

  for (const lift of lifts) {
    const at = `${lift.name}`;
    for (const h of holds) if (h.re.test(lift.name)) add("hold", `${at}: ${h.label} is on hold in her sheet (${h.reason}).`);
    if (!lift.role?.trim()) add("role", `${at}: say why this lift is one the block is measured by.`);
    if (!lift.workout?.trim()) add("workout", `${at}: say which workout it lives in.`);
    if (!Array.isArray(lift.byWeek) || lift.byWeek.length !== weeks || lift.byWeek.some((t) => !t?.trim())) {
      add("weeks", `${at}: give a target for each of the ${weeks} weeks.`);
      continue;
    }
    if (new Set(lift.byWeek.map((t) => t.trim().toLowerCase())).size > 1) anythingMoves = true;

    const facts = lift.exerciseId ? ctx.library[lift.exerciseId] : undefined;
    if (lift.exerciseId && !facts) {
      add("library", `${at}: no lift with id "${lift.exerciseId}" in her library. Use a listed id, or leave the id off for a lift she's never logged.`);
      continue;
    }
    if (!lift.exerciseId) newLifts.add(lift.name.trim().toLowerCase());
    if (facts) {
      const floor = assistFloor(facts, ctx.today);
      const first = targetAssistLb(lift.byWeek[0]);
      if (floor && first != null && first < floor.lb) add("load", `${at}, week 1: ${first} lb assist is less help than ${floor.lb} lb (${floor.because}).`);
    }

    const highs = lift.byWeek.map(targetHighLb);
    if (facts) {
      const ceiling = loadCeiling(facts, ctx.stairsOk);
      if (ceiling && highs[0] != null && highs[0] > ceiling.lb) {
        add("load", `${at}, week 1: ${highs[0]} lb is above ${ceiling.lb} lb (${ceiling.because}).`);
      }
    }
    const step = stepOf(facts);
    // A lift in one workout is done once a week, so holding a load for two
    // sessions (her rule) means two weeks at it.
    const perWeek = /\bA\b.*\bB\b|\bB\b.*\bA\b|\bboth\b/i.test(lift.workout ?? "") ? 2 : 1;
    const holdWeeks = Math.max(1, Math.ceil(ctx.exposures / perWeek));
    let rises = false;
    let heldSince = 0;
    for (let w = 1; w < highs.length; w++) {
      const prev = highs[w - 1];
      const cur = highs[w];
      if (prev == null || cur == null) continue;
      if (cur > prev) {
        rises = true;
        if (cur > prev + step) add("load", `${at}, week ${w + 1}: ${cur} lb is more than one ${step} lb step above week ${w}'s ${prev} lb.`);
        if (w - heldSince < holdWeeks) {
          add("pace", `${at}, week ${w + 1}: rises after ${w - heldSince} week${w - heldSince === 1 ? "" : "s"} at ${prev} lb. Done ${perWeek === 1 ? "once" : "twice"} a week, it holds a load ${holdWeeks} weeks (${ctx.exposures} sessions) before stepping.`);
        }
        heldSince = w;
      }
    }
    // Assistance runs the other way: less is harder.
    const assists = lift.byWeek.map(targetAssistLb);
    let assistSince = 0;
    for (let w = 1; w < assists.length; w++) {
      const prev = assists[w - 1];
      const cur = assists[w];
      if (prev == null || cur == null || cur >= prev) continue;
      if (w - assistSince < holdWeeks) add("pace", `${at}, week ${w + 1}: assistance drops after ${w - assistSince} week${w - assistSince === 1 ? "" : "s"} at ${prev} lb. Hold it ${holdWeeks} weeks first.`);
      assistSince = w;
    }
    if (rises && facts?.region === "lower" && !lift.gate?.trim()) {
      add("gate", `${at}: a leg lift that rises needs its gate written (the stairs answer it waits on).`);
    }
  }

  if (lifts.length && !anythingMoves) add("static", "No lift's target changes across the block. Something has to move, or say in the aim what the block is waiting on.");
  if (newLifts.size > ctx.maxNewLifts) {
    add("new", `${newLifts.size} main lifts she's never logged (${[...newLifts].join(", ")}). At most ${ctx.maxNewLifts}.`);
  }

  if (!Array.isArray(block.running) || block.running.length !== weeks || block.running.some((r) => !r?.trim())) {
    add("running", `Give running one line for each of the ${weeks} weeks (say so plainly if a week has none).`);
  } else {
    const noMinutes = block.running.findIndex((r) => !/\bmin/i.test(r) && !/\bno run|none\b/i.test(r));
    if (noMinutes >= 0) add("running", `Running, week ${noMinutes + 1}: give it in minutes (time on feet), with miles only as a guide.`);
    // Running on hold in her sheet: every week's line says none.
    const runHold = holds.find((h) => h.re.test("run"));
    const planned = runHold ? block.running.findIndex((r) => /\bmin/i.test(r) && !/\bno run|none\b/i.test(r)) : -1;
    if (runHold && planned >= 0) add("hold", `Running, week ${planned + 1}: ${runHold.label} is on hold in her sheet (${runHold.reason}). Say "None" for each week.`);
  }
  if (!Array.isArray(block.aerobic) || block.aerobic.length !== weeks || block.aerobic.some((r) => !r?.trim())) {
    add("aerobic", `Give aerobic work that isn't running one line for each of the ${weeks} weeks: what, how long, how hard.`);
  } else {
    const flat = block.aerobic.findIndex((r) => !EFFORT.test(r));
    if (flat >= 0) add("aerobic", `Aerobic, week ${flat + 1}: say how hard, as an effort out of 10.`);
  }
  for (const c of block.changes ?? []) {
    if (!c.what?.trim() || !c.why?.trim()) add("changes", "Each change needs what changed and why.");
  }

  const words = [block.name, block.aim, ...(block.running ?? []), ...(block.aerobic ?? []), ...lifts.flatMap((l) => [l.role, l.gate ?? ""]), ...(block.changes ?? []).flatMap((c) => [c.what, c.why])];
  if (words.some((w) => NUTRITION.test(w ?? ""))) add("nutrition", "Leave food, protein, fuelling and hydration out of the plan.");
  const hr = words.find((w) => HR_NUMBER.test(w ?? ""));
  if (hr) add("hr", `Block: no heart-rate numbers; her zones aren't on record. Set effort out of 10. ("${hr.slice(0, 90)}")`);
  out.push(...voiceProblems(words, "Block"));

  return out;
}

/**
 * Everything wrong with the days, in words the coach can act on. Empty = they
 * can be shown to her.
 */
export function checkWeek(draft: WeekDraft, ctx: CheckContext): Problem[] {
  const out: Problem[] = [];
  const add = (rule: string, message: string) => out.push({ rule, message });
  const days = Array.isArray(draft?.days) ? draft.days : [];

  const countsAs = ctx.week?.countsAs;
  const kind = (d: PlannedDay) => kindOf(d, countsAs);

  // Every date at least once, in order. An entry is one session; a date can
  // hold two (her week needs it), and a rest day is one entry alone.
  const span = daysBetween(ctx.from, ctx.to) + 1;
  const expected = Array.from({ length: span }, (_, i) => addDaysISO(ctx.from, i));
  const got = days.map((d) => d.date);
  const byDate = new Map<string, PlannedDay[]>();
  for (const d of days) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d]);
  const missingDates = expected.filter((d) => !byDate.has(d));
  const outside = [...byDate.keys()].filter((d) => !expected.includes(d));
  const ordered = got.every((d, i) => i === 0 || got[i - 1] <= d);
  if (!got.length || missingDates.length || outside.length || !ordered) {
    const why = [
      missingDates.length ? `missing ${missingDates.join(", ")}` : "",
      outside.length ? `outside those dates: ${outside.join(", ")}` : "",
      !ordered ? "not in date order" : "",
    ].filter(Boolean);
    add("dates", `Every date from ${ctx.from} to ${ctx.to} needs at least one entry, in date order${why.length ? ` (${why.join("; ")})` : ""}.`);
  }
  for (const [date, list] of byDate) {
    if (list.length > MAX_SESSIONS_PER_DAY) add("double", `${date}: ${list.length} sessions. ${MAX_SESSIONS_PER_DAY} at most on a day.`);
    if (list.length > 1 && list.some((d) => d.discipline === "rest")) add("rest", `${date}: a rest day is one entry, alone.`);
    if (list.filter((d) => d.discipline === "run").length > 1) add("double", `${date}: two runs on one day. One a day.`);
    const top = list.filter((d) => kind(d) === "onTop");
    if (top.length && list.some((d) => d.discipline === "run" || kind(d) === "strength")) {
      add("ontop", `${date}: ${top.map((d) => d.activity).join(", ")} is its own hard session on top of her week, kept off days with a run or a strength session.`);
    }
    // A rewrite owes a reason wherever it differs from what the plan had.
    if (ctx.previous) {
      const before = ctx.previous.filter((d) => d.date === date);
      const dayWhy = list.some((d) => d.changeWhy?.trim());
      const changed = Array.from({ length: Math.max(before.length, list.length) }, (_, i) => [before[i], list[i]] as const).filter(
        ([b, a]) => !b || !a || substanceOf(b) !== substanceOf(a),
      );
      for (const [b, a] of changed) {
        if (a ? a.changeWhy?.trim() : dayWhy) continue;
        const what = b && a ? `${a.title} differs from the plan's ${b.title}` : a ? `${a.title} is new on this date` : `${b!.title} is gone from this date`;
        add("changewhy", `${date}: ${what}. Say why in changeWhy, one line from her record.`);
      }
    }
  }

  const holds = compileHolds(ctx.holds);
  const activities = new Set(ctx.activities.map((n) => n.toLowerCase()));
  const care = new Set(ctx.care.map((n) => n.toLowerCase()));
  const whySeen = new Map<string, string>();
  const lastDose = new Map<string, string>();
  const newLifts = new Set<string>();
  const block = ctx.block ?? null;
  let prevRun: number | null = null;
  /** lift key → the load it's at and how many sessions at it */
  const level = new Map<string, { lb: number | null; assist: number | null; count: number }>();
  const aerobic = new Set(ctx.aerobicActivities.map((n) => n.toLowerCase()));
  const routines = new Map(Object.entries(ctx.careRoutines).map(([k, v]) => [k.toLowerCase(), v.map(movementOf)]));
  /** block week (0-based) → lift keys that showed up in it */
  const seenInWeek = new Map<number, Set<string>>();
  const texts: string[] = [];

  for (const day of days) {
    const where = `${day.date} (${day.title || day.discipline})`;
    if (!DISCIPLINES.includes(day.discipline)) add("discipline", `${where}: "${day.discipline}" isn't one of ${DISCIPLINES.join(", ")}.`);
    if (!day.title?.trim()) add("title", `${day.date}: give the day a title.`);
    if (!day.purpose?.trim()) add("purpose", `${where}: say why this sits on this day.`);
    texts.push(day.title ?? "", day.purpose ?? "", day.detail ?? "", day.changeWhy ?? "");

    const dayText = `${day.discipline} ${day.title ?? ""} ${day.activity ?? ""} ${day.detail ?? ""}`;
    for (const h of holds) {
      if (h.re.test(dayText)) add("hold", `${where}: ${h.label} is on hold in her sheet (${h.reason}).`);
    }

    if (day.discipline === "activity") {
      if (!day.activity?.trim()) add("activity", `${where}: name the activity, from her activities.`);
      else if (!activities.has(day.activity.trim().toLowerCase())) add("activity", `${where}: "${day.activity}" isn't in her activities. Use a listed name, or "Other" with the detail.`);
    }
    if ((day.discipline === "run" || day.discipline === "activity") && !day.detail?.trim()) add("detail", `${where}: say what to do.`);
    // Dance counts as a ride or a swim (her answer), so it is held to the same rules.
    const isAerobic = day.discipline === "activity" && (aerobic.has(day.activity?.trim().toLowerCase() ?? "") || kind(day) === "rideOrSwim");
    if ((day.discipline === "run" || isAerobic) && day.detail?.trim() && !EFFORT.test(`${day.detail} ${day.title}`)) {
      add("effort", `${where}: say how hard, as an effort out of 10. "Easy" alone isn't a target.`);
    }
    // The athlete-sized rule is for an easy day: an aerobic session that is the
    // day's training. A short swim after lifting is part of a gym visit (her
    // priorities, 2026-12-10: "a short swim, lifting, sauna").
    const alone = (byDate.get(day.date) ?? []).length === 1;
    if (isAerobic && alone && (day.minutes ?? 0) < EASY_SESSION_MIN) {
      add("volume", `${where}: ${day.minutes ?? 0} minutes. She's an athlete; an easy aerobic day is a real session, ${EASY_SESSION_MIN} minutes or more.`);
    }
    if (day.discipline === "run" && !day.minutes) add("minutes", `${where}: give the run in minutes (time on feet).`);
    if (day.discipline === "run" && /\bstairs?\b/i.test(day.detail ?? "")) {
      add("runcheck", `${where}: a run is checked by the 0–10 next-morning knee and ankle scores in the run log, not the stairs answer (that's for strength days).`);
    }
    if (day.discipline === "run" && day.minutes) {
      const runMax = Math.max(...((day.detail ?? "").match(/\d+(?=\s*(?:[–-]\s*\d+\s*)?min)/g) ?? []).map(Number), 0) || day.minutes;
      if (prevRun != null && runMax > prevRun && !/\bonly if\b|\bif\b[^.]*\b(knee|ankle)\b|\bunless\b/i.test(day.detail ?? "")) {
        add("rungate", `${where}: the run gets longer (${runMax} min after ${prevRun}). Say on this day what decides it: the last run's next-morning knee and ankle scores, and what to do if they're not clean.`);
      }
      prevRun = Math.max(prevRun ?? 0, runMax);
    }

    for (const c of day.care ?? []) {
      if (!care.has(c.name?.trim().toLowerCase() ?? "")) add("care", `${where}: "${c.name}" isn't on her care shelf. Use a listed routine or item.`);
    }
    const careMoves = (day.care ?? []).flatMap((c) => routines.get(c.name?.trim().toLowerCase() ?? "") ?? [movementOf(c.name ?? "")]);

    const lifts = day.lifts ?? [];
    if (day.discipline === "strength" && !lifts.length) add("lifts", `${where}: a strength session needs its lifts.`);
    if (day.discipline !== "strength" && lifts.length) add("lifts", `${where}: only strength sessions list lifts.`);
    if (day.discipline === "strength" && !lifts.some((l) => l.core)) add("core", `${where}: mark the lifts that stay when she's short on time as core.`);

    const blockWeek = block ? Math.floor(daysBetween(block.startsOn, day.date) / 7) : -1;

    for (const lift of lifts) {
      const at = `${where}, ${lift.name}`;
      for (const h of holds) {
        if (h.re.test(lift.name)) add("hold", `${at}: ${h.label} is on hold in her sheet (${h.reason}).`);
        if (lift.standIn && h.re.test(lift.standIn.name)) add("hold", `${at}: the stand-in (${lift.standIn.name}) is on hold in her sheet (${h.reason}).`);
      }
      if (!(Number.isInteger(lift.sets) && lift.sets >= 1 && lift.sets <= 6)) add("sets", `${at}: sets must be a whole number from 1 to 6.`);
      else {
        const cap = (lift.exerciseId && ctx.library[lift.exerciseId]?.planSets) || ctx.maxSets;
        if (lift.sets > cap) add("sets", `${at}: ${lift.sets} sets is more than her plan's ${cap}. She confirms any added set; propose it in your note instead.`);
      }
      if (!lift.reps?.trim()) add("reps", `${at}: reps are missing.`);
      if (!lift.target?.trim()) add("target", `${at}: the target is missing.`);
      const move = movementOf(lift.name);
      if (move && careMoves.includes(move)) add("duplicate", `${at}: the care before this session already has it. Drop one.`);
      if (lift.standIn) {
        if ((lift.standIn.exerciseId && lift.standIn.exerciseId === lift.exerciseId) || movementOf(lift.standIn.name) === move) {
          add("standin", `${at}: the stand-in (${lift.standIn.name}) is the same movement. Give a different implement or machine that trains the same muscles, or leave it out.`);
        }
      }

      // A reason is owed the first time a lift appears and whenever its dose changes.
      const key = liftKey(lift);
      const dose = `${lift.sets}|${lift.reps}|${lift.target}`.toLowerCase();
      const why = lift.why?.trim() ?? "";
      const before = lastDose.get(key);
      if (!why && before === undefined) add("why", `${at}: say why, in one line, the first time a lift appears.`);
      else if (!why && before !== dose) add("why", `${at}: the dose changed from its last session in this plan. Say why.`);
      else if (why.length > 170) add("why", `${at}: the reason runs ${why.length} characters. Keep it to one line (170).`);
      else if (why) {
        const other = whySeen.get(why.toLowerCase());
        if (other && other !== key) add("why", `${at}: same reason as another lift. Make each one specific to the lift.`);
        whySeen.set(why.toLowerCase(), key);
        texts.push(why);
      }
      lastDose.set(key, dose);

      const planned = targetHighLb(lift.target);
      if (lift.exerciseId && ctx.library[lift.exerciseId]) {
        const floor = assistFloor(ctx.library[lift.exerciseId], ctx.today);
        const a = targetAssistLb(lift.target);
        if (floor && a != null && a < floor.lb) add("load", `${at}: ${a} lb assist is less help than ${floor.lb} lb (${floor.because}).`);
      }
      const loaded = planned != null || targetAssistLb(lift.target) != null;
      if (block && lift.core && loaded && !block.lifts.some((b) => sameLift(b, lift))) {
        add("block", `${at}: a loaded core lift needs a line in the block (a target for each week and its gate), or mark it optional.`);
      }
      // Her plan: a load steps only after two sessions at it (assistance: drops).
      const assist = targetAssistLb(lift.target);
      const lv = level.get(key);
      if (lv) {
        const up = planned != null && lv.lb != null && planned > lv.lb;
        const easier = assist != null && lv.assist != null && assist < lv.assist;
        if ((up || easier) && lv.count < ctx.exposures) {
          add("pace", `${at}: ${up ? `goes up to ${planned} lb` : `assistance drops to ${assist} lb`} after ${lv.count} session${lv.count === 1 ? "" : "s"} at ${up ? lv.lb : lv.assist} lb. Her plan steps a lift only after ${ctx.exposures} sessions at the top of the range, and she confirms it.`);
        }
        if (up || easier || (planned != null && lv.lb != null && planned < lv.lb)) level.set(key, { lb: planned, assist, count: 1 });
        else lv.count += 1;
      } else {
        level.set(key, { lb: planned, assist, count: 1 });
      }
      const inBlock = block?.lifts.find((b) => sameLift(b, lift));
      if (inBlock && blockWeek >= 0 && blockWeek < block!.weeks) {
        if (!seenInWeek.has(blockWeek)) seenInWeek.set(blockWeek, new Set());
        seenInWeek.get(blockWeek)!.add(key);
        const weekHigh = targetHighLb(inBlock.byWeek[blockWeek]);
        if (planned != null && weekHigh != null && planned > weekHigh) {
          add("block", `${at}: ${planned} lb is above the block's week ${blockWeek + 1} target (${inBlock.byWeek[blockWeek]}).`);
        }
      }

      if (lift.exerciseId) {
        const facts = ctx.library[lift.exerciseId];
        if (!facts) {
          add("library", `${at}: no lift with id "${lift.exerciseId}" in her library. Use a listed id, or leave the id off for a lift she's never logged.`);
          continue;
        }
        // Later weeks of a block may sit above today's ceiling: the block's own
        // week-on-week limit and its gate cover those. This week's may not.
        const thisWeek = day.date < addDaysISO(mondayOfISO(ctx.from), 7);
        const ceiling = loadCeiling(facts, ctx.stairsOk);
        if (ceiling && planned != null && planned > ceiling.lb && (thisWeek || !inBlock)) {
          add("load", `${at}: ${planned} lb is above ${ceiling.lb} lb (${ceiling.because}).`);
        }
      } else {
        newLifts.add(lift.name.trim().toLowerCase());
      }
    }
  }

  if (newLifts.size > ctx.maxNewLifts) {
    add("new", `${newLifts.size} lifts she's never logged (${[...newLifts].join(", ")}). At most ${ctx.maxNewLifts}: the rest should come from her library so her record stays comparable.`);
  }

  // Each of the block's main lifts shows up in every week the days mostly cover.
  if (block) {
    const datesPerWeek = new Map<number, Set<string>>();
    for (const d of days) {
      const w = Math.floor(daysBetween(block.startsOn, d.date) / 7);
      datesPerWeek.set(w, (datesPerWeek.get(w) ?? new Set()).add(d.date));
    }
    for (const [w, dates] of datesPerWeek) {
      const n = dates.size;
      // Only weeks the days cover in full: a part week may have its other
      // sessions already logged.
      if (n < 7 || w < 0 || w >= block.weeks) continue;
      const seen = seenInWeek.get(w) ?? new Set<string>();
      const missing = block.lifts.filter((b) => !seen.has(liftKey(b))).map((b) => b.name);
      if (missing.length) add("block", `Week ${w + 1} of the block leaves out its main lift${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`);
    }
  }

  // Strength per Monday–Sunday week, counting what she's already logged. A
  // climb or a CrossFit class counts as one (her answer, in her week's settings).
  const perWeek = new Map<string, string[]>();
  const planned = days.filter((d) => kind(d) === "strength").map((d) => d.date);
  for (const date of [...ctx.loggedStrengthDates.filter((d) => d < ctx.from), ...planned]) {
    const wk = mondayOfISO(date);
    perWeek.set(wk, [...(perWeek.get(wk) ?? []), date]);
  }
  for (const [wk, dates] of perWeek) {
    if (wk < mondayOfISO(ctx.from) || dates.length <= ctx.strengthPerWeek) continue;
    add("weekly", `The week of ${wk} has ${dates.length} strength sessions (${dates.join(", ")}${dates.some((d) => d < ctx.from) ? ", counting what she's logged" : ""}). Her plan has ${ctx.strengthPerWeek} a week.`);
  }

  // Dates covered in each Monday–Sunday week (a date can hold two sessions).
  const fullWeeks = new Map<string, number>();
  for (const [wk, dates] of groupDates(days)) fullWeeks.set(wk, dates.size);

  // Her week, in the weeks the days cover in full (2026-11-18: "use your draft").
  if (ctx.week) {
    const w = ctx.week;
    for (const [wk, n] of fullWeeks) {
      if (n < 7) continue;
      const list = days.filter((d) => mondayOfISO(d.date) === wk);
      const count = (k: SessionKind) => list.filter((d) => kind(d) === k);
      const strengthN = count("strength").length;
      const runs = count("run");
      const rides = count("ride");
      const swims = count("swim");
      const standIns = count("rideOrSwim");
      const rests = new Set(list.filter((d) => d.discipline === "rest").map((d) => d.date)).size;
      // Something on top of her week (Tabata) isn't in her hours.
      const minutes = list.reduce((m, d) => m + (d.discipline === "rest" || kind(d) === "onTop" ? 0 : (d.minutes ?? 0)), 0);
      const short: string[] = [];
      if (strengthN !== ctx.strengthPerWeek) short.push(`${strengthN} strength (her week has ${ctx.strengthPerWeek}${countsAs?.strength.length ? `, ${orList(countsAs.strength)} counting as one` : ""})`);
      if (runs.length !== w.runs) short.push(`${runs.length} runs (${w.runs})`);
      // A stand-in (dance) fills a ride or a swim; the long ride has to be a ride.
      const gap = Math.max(0, w.bike - rides.length) + Math.max(0, w.swim[0] - swims.length);
      if (gap > standIns.length) {
        const extra = standIns.length ? ` and ${standIns.length} ${orList([...new Set(standIns.map((d) => d.activity ?? ""))])}` : "";
        short.push(`${rides.length} rides, ${swims.length} swims${extra} (her week: ${w.bike} rides, ${w.swim[0]}–${w.swim[1]} swims${countsAs?.rideOrSwim.length ? `; ${orList(countsAs.rideOrSwim)} can take one's place` : ""})`);
      }
      if (swims.length > w.swim[1]) short.push(`${swims.length} swims (${w.swim[0]}–${w.swim[1]})`);
      if (w.longBikeMin > 0 && !rides.some((d) => (d.minutes ?? 0) >= w.longBikeMin)) short.push(`no ride of ${w.longBikeMin} minutes or more`);
      if (rests !== w.restDays) short.push(`${rests} rest days (${w.restDays})`);
      const hours = Math.round((minutes / 60) * 10) / 10;
      if (hours < w.hours[0] || hours > w.hours[1]) short.push(`${hours} hours (${w.hours[0]}–${w.hours[1]})`);
      if (short.length) add("week", `The week of ${wk} doesn't match her week: ${short.join(", ")}.`);
    }
  }

  // Aerobic work that isn't running, in every week the days mostly cover.
  for (const [wk, n] of fullWeeks) {
    if (n < 5) continue;
    const hers = new Set(ctx.herActivities.map((n) => n.toLowerCase()));
    const has = days.some((d) => {
      const name = d.activity?.trim().toLowerCase() ?? "";
      return mondayOfISO(d.date) === wk && d.discipline === "activity" && (aerobic.has(name) || kind(d) === "rideOrSwim") && hers.has(name);
    });
    if (!has) {
      const options = ctx.herActivities.filter((n) => aerobic.has(n.toLowerCase()));
      add("aerobic", `The week of ${wk} has no aerobic session from what she does (${options.join(", ")}). Build from hers before anything new.`);
    }
  }

  // Spacing, counting her last real session. A climb or a CrossFit class takes
  // a strength session's place, so it keeps the same distance.
  const strength = days.filter((d) => kind(d) === "strength").map((d) => d.date).sort();
  let prev = ctx.lastStrengthDate;
  for (const date of strength) {
    if (prev && date > prev && daysBetween(prev, date) < ctx.minDaysBetweenStrength) {
      add("spacing", `Strength on ${date} is ${daysBetween(prev, date)} day after strength on ${prev}. Leave at least ${ctx.minDaysBetweenStrength} days between them.`);
    }
    if (!prev || date > prev) prev = date;
  }

  for (const c of draft?.changes ?? []) {
    if (!c.what?.trim() || !c.why?.trim()) add("changes", "Each change needs what changed and why.");
    texts.push(c.what ?? "", c.why ?? "");
  }
  // One full rest day a week (her plan's rolling target), in weeks the days cover in full.
  for (const [wk, n] of fullWeeks) {
    if (n < 7) continue;
    const rests = new Set(days.filter((d) => mondayOfISO(d.date) === wk && d.discipline === "rest").map((d) => d.date)).size;
    if (rests > 1) add("rest", `The week of ${wk} has ${rests} rest days. One a week; the other easy days are low effort, not no training.`);
  }

  const note = draft?.note?.trim() ?? "";
  if (!note) add("note", "Write her the note: what these days are for, what's different, and the one thing to watch.");
  else {
    const sentences = note.split(/(?<=[.!?])\s+/).filter((x) => x.trim()).length;
    if (sentences > 4) add("note", `The note runs ${sentences} sentences. Four at most, no list, no schedule restated.`);
    texts.push(note);
  }
  if (texts.some((t) => NUTRITION.test(t))) add("nutrition", "Leave food, protein, fuelling and hydration out of the plan.");
  const hrText = texts.find((t) => HR_NUMBER.test(t));
  if (hrText) add("hr", `No heart-rate numbers; her zones aren't on record. Set effort out of 10. ("${hrText.slice(0, 90)}")`);
  out.push(...voiceProblems(texts, "Copy she reads"));

  return out;
}

export function problemsText(problems: Problem[]): string {
  return problems.map((p) => `- ${p.message}`).join("\n");
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayLabel = (iso: string) => `${DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(5)}`;

/** The block as plain text, for a terminal or a log. */
export function blockText(block: BlockDraft): string {
  const lines = [`BLOCK: ${block.name} · ${block.weeks} weeks from ${block.startsOn}`, `Aim: ${block.aim}`, ""];
  for (const l of block.lifts) {
    lines.push(`${l.name} (${l.workout})${l.exerciseId ? "" : " [new]"}: ${l.byWeek.join("  →  ")}`);
    lines.push(`  ${l.role}${l.gate ? ` Gate: ${l.gate}` : ""}`);
  }
  lines.push("", "Running:");
  block.running.forEach((r, i) => lines.push(`  week ${i + 1}: ${r}`));
  lines.push("", "Aerobic (not running):");
  (block.aerobic ?? []).forEach((r, i) => lines.push(`  week ${i + 1}: ${r}`));
  if (block.changes.length) {
    lines.push("", "CHANGED FROM THE CURRENT PLAN:");
    for (const c of block.changes) lines.push(`- ${c.what} Why: ${c.why}`);
  }
  return lines.join("\n");
}

/** The days as plain text, for a terminal or a log. */
export function weekText(draft: WeekDraft): string {
  const lines: string[] = [];
  for (const d of draft.days) {
    const what = d.discipline === "activity" ? (d.activity ?? "activity").toUpperCase() : d.discipline.toUpperCase();
    lines.push(`${dayLabel(d.date)} · ${what}${d.key ? " · KEY" : ""} · ${d.title}${d.minutes ? ` · ${d.minutes} min` : ""}`);
    lines.push(`  why today: ${d.purpose}`);
    if (d.detail) lines.push(`  ${d.detail}`);
    (d.lifts ?? []).forEach((l, i) => {
      lines.push(`  ${i + 1}. ${l.name}${l.core ? "" : " (optional)"}: ${l.sets} × ${l.reps} at ${l.target}${l.exerciseId ? "" : " [new]"}`);
      if (l.why) lines.push(`     ${l.why}`);
      if (l.standIn) lines.push(`     if taken: ${l.standIn.name}${l.standIn.target ? ` at ${l.standIn.target}` : ""}`);
    });
    for (const c of d.care ?? []) lines.push(`  care, ${c.when}: ${c.name}${c.dose ? ` (${c.dose})` : ""}`);
    lines.push("");
  }
  if (draft.changes.length) {
    lines.push("CHANGED:");
    for (const c of draft.changes) lines.push(`- ${c.what} Why: ${c.why}`);
  }
  if (draft.note) lines.push("", `NOTE TO HER: ${draft.note}`);
  return lines.join("\n");
}

const CHANGES_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: { what: { type: "string" }, why: { type: "string" } },
    required: ["what", "why"],
    additionalProperties: false,
  },
} as const;

/** JSON schema for the coach's submit_block tool. */
export const BLOCK_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Short name for the block." },
    aim: { type: "string", description: "One aim she can measure at the end of the block." },
    startsOn: { type: "string", description: "The Monday the block starts, YYYY-MM-DD." },
    weeks: { type: "integer", description: "Three to five." },
    lifts: {
      type: "array",
      description: "The main lifts the block is measured by.",
      items: {
        type: "object",
        properties: {
          exerciseId: { type: "string", description: "The lift's id from her library. Leave off only for a lift she's never logged." },
          name: { type: "string" },
          workout: { type: "string", description: "Which workout it lives in: 'A', 'B', or a new workout's name." },
          role: { type: "string", description: "One line: why this lift is one the block is measured by." },
          byWeek: { type: "array", items: { type: "string" }, description: "Its target in each week, first week first: '155–175 lb', '44 lb assist'." },
          gate: { type: "string", description: "What has to be true before the target rises. Required for a leg lift that rises." },
        },
        required: ["name", "workout", "role", "byWeek"],
        additionalProperties: false,
      },
    },
    running: { type: "array", items: { type: "string" }, description: "Running in each week of the block, first week first: how many runs, how many minutes each, how hard (effort out of 10; no heart-rate numbers). Miles only as a guide." },
    aerobic: { type: "array", items: { type: "string" }, description: "Aerobic work that isn't running in each week, first week first: what (from her activities), how long, how hard (effort out of 10; no heart-rate numbers)." },
    changes: { ...CHANGES_SCHEMA, description: "Structural changes from the current plan (a lift swapped, promoted, added, dropped), and why." },
  },
  required: ["name", "aim", "startsOn", "weeks", "lifts", "running", "aerobic", "changes"],
  additionalProperties: false,
} as const;

/** JSON schema for the coach's submit_week tool. */
export const WEEK_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    days: {
      type: "array",
      description: "One entry per session, in date order. Every date asked for appears at least once. A date with two sessions has two entries, in the order she should do them. A rest day is one entry, alone.",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD." },
          discipline: { type: "string", enum: ["strength", "run", "activity", "rest"] },
          title: { type: "string", description: "What she'd call it: 'Full Body B', 'Easy run', 'Dance', 'Rest'." },
          key: { type: "boolean", description: "true for the sessions the week is built around." },
          minutes: { type: ["integer", "null"], description: "Planned length in minutes; null for rest." },
          purpose: { type: "string", description: "One line: why this sits on this day (and, for the second session of a day, why it comes second). It must be true of the days around it." },
          activity: { type: "string", description: "Activity days only: the activity's name from her activities." },
          detail: { type: "string", description: "Run and activity days: what to do, in a sentence or two." },
          changeWhy: { type: "string", description: "Rewrites only: why this entry differs from what the plan had on this date, in one line from her record ('Knee 3/10 the morning after Tuesday's run.'). On a date that loses a session, put the reason on the entry that stays. Leave it out when nothing changed." },
          care: {
            type: "array",
            description: "Ankle work, knee PT, run prep or cool-down that belongs on this day, by name from her care shelf.",
            items: {
              type: "object",
              properties: {
                name: { type: "string", description: "A routine or item from her care shelf, as written there." },
                when: { type: "string", enum: ["before", "after", "any time"] },
                dose: { type: "string", description: "Only when it differs from the shelf's dose." },
              },
              required: ["name", "when"],
              additionalProperties: false,
            },
          },
          lifts: {
            type: "array",
            description: "Strength days only: the lifts in the order she should do them.",
            items: {
              type: "object",
              properties: {
                exerciseId: { type: "string", description: "The lift's id from her library. Leave off only for a lift she's never logged." },
                name: { type: "string" },
                sets: { type: "integer" },
                reps: { type: "string", description: "'8–10', '6 per side', '30 sec'." },
                target: { type: "string", description: "'155–175 lb', '25 lb per hand', '44 lb assist', 'Bodyweight'." },
                why: { type: "string", description: "One line specific to this lift and her record. Required the first time the lift appears and when its dose changes; leave it out otherwise." },
                core: { type: "boolean", description: "false = dropped first when she's short on time." },
                standIn: {
                  type: "object",
                  description: "What to do when the equipment is taken.",
                  properties: {
                    exerciseId: { type: "string" },
                    name: { type: "string" },
                    target: { type: "string" },
                  },
                  required: ["name"],
                  additionalProperties: false,
                },
              },
              required: ["name", "sets", "reps", "target", "core"],
              additionalProperties: false,
            },
          },
        },
        required: ["date", "discipline", "title", "key", "minutes", "purpose"],
        additionalProperties: false,
      },
    },
    changes: { ...CHANGES_SCHEMA, description: "What these days change from the current plan that the block didn't already say. Empty when nothing." },
    note: { type: "string", description: "Your message to her, written to her as 'you': what the block is for, what is different from the plan she had, and the one thing to watch. Four sentences at most. No list, no schedule restated." },
  },
  required: ["days", "changes", "note"],
  additionalProperties: false,
} as const;

type PromptInput = {
  from: string;
  to: string;
  today: string;
  blockStart: string;
  minDays: number;
  maxNew: number;
  stairsOk: boolean;
  strengthPerWeek: number;
  exposures: number;
  week?: WeekShape | null;
  /** Running is on hold in her sheet (src/lib/holds.ts). */
  runningHeld?: boolean;
};

const READ_RECORD = [
  "Read her record exactly:",
  "- Her log is what she did. A lift with no sets in a session wasn't done that day, whatever else the record holds. Don't guess at sets that aren't there.",
  "- An effort answer of 0 or 1 clean reps left means her plan reduces the next load.",
  "- A lift she hasn't done in six weeks or more comes back easier than she left it: less load, or more assistance.",
  "- Her runs are listed with their next-morning scores. Cite the record as it is, the clean scores as well as the bad ones, and start running from what she has been doing lately (name her last run and the gap since).",
  "- The only joint issues to name are the ones on her sheet.",
  "- Count the days in the week she has already lived, from her logs, before you say how many training or rest days a week has.",
];

/** How the days are written, for a first plan and for a rewrite. */
function dayRules(input: PromptInput): string[] {
  return [
    `- Every date from ${input.from} to ${input.to} gets at least one entry, in date order. An entry is one session: strength, run, activity, or rest. An activity names one of her activities.`,
    `- A day can hold two sessions, and her week needs some: give them as two entries with the same date, in the order she should do them, each with its own purpose. Put the session the day is built around first unless there's a reason not to, and say it. A rest day is one entry, alone. Never two runs or two strength sessions on a day.`,
    input.week
      ? `- Her week, set by her: ${weekShapeText(input.week, input.strengthPerWeek)}. Every full Monday–Sunday week matches it; a part week counts what she has already logged. Restarting means short, easy sessions inside this structure, not fewer of them.${input.week.countsAs?.onTop.length ? ` Keep ${orList(input.week.countsAs.onTop)} off the day before a key run as well; if no day in a week fits, leave it out and say so in your note.` : ""}`
      : `- ${input.strengthPerWeek} strength sessions per Monday–Sunday week, counting what she has already logged this week.`,
    "- Every run and every aerobic activity day says how hard, as an effort out of 10. \"Easy\" alone is not a target. Runs are given in minutes. Don't set a heart-rate number: her zones aren't on record, and a made-up ceiling (150) was far too low for her. You may cite her own averages from the record as a reference.",
    "- She is an athlete training to become a better one, the way Purple Patch trained her. An easy day is a real aerobic session at low effort, 45 to 90 minutes. There is one full rest day a week; every other day carries training. Recovery means low effort, not low volume.",
    "- Her sheet's joint issues, from her PT plan (2026-12-10): the left quad is being rebuilt, with the left single-leg knee extension as the priority lift and the left single-leg leg press beside it; the right ankle swells and is tender over the bone, so until it is assessed in January 2027 it is loaded only by seated foot work (a posterior tibial tendon problem is not confirmed: don't call it one); the shoulders train below their painful overhead range. What is on hold is listed with her sheet.",
    "- Set counts stay as her plan writes them. An added set is hers to confirm: propose it in your note.",
    "- Raise one thing at a time. A run going longer and a lower-body load going up do not land on consecutive days.",
    "- Mark the sessions the week is built around as key. The others support them.",
    "- Each entry says in one line why it sits on that day. Count the days before you write it: it has to be true of the calendar.",
    "- A strength session lists its lifts in the order she should do them, with sets, reps and a target. Each main lift appears at or below its block target for that week. Mark the lifts that stay when she is short on time as core.",
    input.runningHeld
      ? "- Running is on hold until her right ankle is assessed: no run days. Her aerobic work is swimming, pain-free cycling, walking and dance."
      : "- A run that is longer than the last one says, on that day, what decides it: the last run's next-morning knee and ankle scores (0–10, in the run log) and what to do if they aren't clean. The stairs answer belongs to strength days.",
    "- Cite her record exactly: dates, loads and reps as logged. A set that went past the prescribed reps is not a load that was too heavy.",
    "- A core lift gets a stand-in for when the equipment is taken: the same job on a different implement or machine, matched in effort and no harder than the lift it replaces (a hip thrust's stand-in is another hip-extension lift), never the same movement. The stand-in for an assisted pull-up is the lat pulldown; say to use the seated row instead if reaching overhead hurts.",
    "- A lift gets a one-line reason the first time it appears and whenever its dose changes, from her record: why this lift, why here, or why this load. Leave it off when there is nothing new to say. A reason that only names the muscle teaches her nothing.",
    "- Care (knee, foot and shoulder work, run prep and cool-down) goes on the day where it does a job, by name from her care shelf. Her daily PT routine is on Today every day already: don't attach it to a day. Don't list a drill as a lift when the care routine that day already has it.",
    "- Nothing about food, protein, fuelling or hydration.",
  ];
}

const HOW_IT_READS =
  "How it reads: write to her as \"you\", plainly, the way a good human coach would. Nothing she already knows (what lifting does on her medication), no slang or metaphor, no cheering, no em-dash contrast lines, never \"honest\" or \"actually\".";

function limits(input: PromptInput): string[] {
  return [
    "Limits. The check enforces these, and anything that breaks one comes back to you:",
    "- Nothing that is on hold in her sheet.",
    `- Strength sessions at least ${input.minDays} days apart, counting her last one, and ${input.strengthPerWeek} per week.`,
    `- A leg lift's load does not go up without a same-or-steadier stairs answer from her latest full session. ${input.stairsOk ? "That answer is in." : "That answer is missing or was shakier, so this week's leg lifts stay at the plan's current targets."}`,
    "- This week, no load more than one step above the plan's current target, and no load above where her last effort answer allows.",
  ];
}

/** The coach's instructions for designing a block and writing its days. Copy: Claude's draft. */
export function weekPrompt(input: PromptInput): string {
  return [
    `Design her next training block, then write her days for ${input.from} through ${input.to}. Today is ${input.today}. What you write is what she will see each day, in place of the fixed rotation.`,
    "",
    "She wants to be coached the way a serious endurance program coaches an athlete: every discipline planned together, each session with a purpose and an effort target, and the plan moving forward week to week. The current plan is where you start from. You are not bound to keep it.",
    "",
    "Before you write, read what is above: her sheet (what to plan around and what is on hold), the current plan and its rules, your last review of it, her runs, her other activity, and three shelves (her library of lifts with the last numbers and effort answers on record, her activities, her care shelf). Go to the tools for anything else, and for the full history of any lift you intend to load.",
    "",
    ...READ_RECORD,
    "",
    "STEP 1. The block (submit_block).",
    `- Three to five weeks starting Monday ${input.blockStart}, with one aim she can measure at the end.`,
    `- Name the main lifts the block is measured by and give each a target for every week. Her plan steps a lift only after ${input.exposures} sessions at a load with the top of the rep range reached and 2–3 reps left, and she confirms each step. A lift done once a week therefore holds a load ${input.exposures} weeks before it moves. A leg lift's rise also waits on the stairs answer, so write that gate. By the last week, the block should look different from the first.`,
    "- Decide what changes from the current plan: a lift swapped, promoted from optional, added, or dropped. Your last review named changes. Make each one here, or say in the block's changes why not.",
    input.runningHeld
      ? '- Running is on hold until her right ankle is assessed (January 2027). Give running one line for each week that says so: "None: on hold until the ankle is assessed."'
      : "- Give running one line for each week in minutes (time on feet), with an effort target. Running is back in. Build from her recent runs and next-morning scores, and progress by time on feet and how the knee answers the next morning.",
    `- Give aerobic work that isn't running one line for each week: what, how long, how hard (effort out of 10). Build it from the activities she named as hers (cycling, swimming, rowing, walking, hiking are the aerobic ones), every week. ${input.week?.countsAs ? "Dance, climbing, Tabata and CrossFit are hers too, and she has said where they sit in her week (below, with her week). Use them where they serve the block." : "Dance, climbing, Tabata and CrossFit are hers too: place them where she would do them."} Tabata, CrossFit and long dance sessions are leg load and impact next to runs and leg days.`,
    "- Give every loaded main lift a line in the block, A's as well as B's.",
    `- Use lifts from her library by id so her history stays attached. A lift she has never logged goes in without an id, at most ${input.maxNew} of those.`,
    "",
    "STEP 2. The days (submit_week), once the block is accepted.",
    ...dayRules(input),
    "",
    HOW_IT_READS,
    "",
    ...limits(input),
    "",
    "Hand in the block with submit_block, then the days and your note to her with submit_week. If either comes back with problems, fix those and submit again. When both are accepted, you are done.",
  ].join("\n");
}

/** The coach's instructions for rewriting the rest of the week after a session,
 *  a miss or her change. The block stays as it is. Copy: Claude's draft. */
export function rewritePrompt(input: PromptInput & { what: string; planned: string; done: string }): string {
  return [
    `${input.what} Rewrite her days for ${input.from} through ${input.to} from the block you set; the block stays as it is. Today is ${input.today}. What you write replaces what the plan has for those days, and she sees each change marked with your reason.`,
    "",
    "What the plan has for those days now:",
    input.planned,
    "",
    "What she has done this week:",
    input.done,
    "",
    "Change only what the new information calls for. Keep everything else exactly as it is: the same sessions on the same days, with the same lifts, loads and reasons. When nothing calls for a change, hand the days back as they are.",
    "Each entry that differs from what the plan has on its date says why in changeWhy: one line from her record, the way a coach writes in the margin. On a date that loses a session, the entry that stays carries the reason.",
    "",
    ...READ_RECORD,
    "",
    "Writing the days:",
    ...dayRules(input),
    "",
    HOW_IT_READS,
    "",
    ...limits(input),
    "",
    "Hand in the days with submit_week. Your note says in a sentence or two what changed and why, or that nothing needed to. If they come back with problems, fix those and submit again. When they are accepted, you are done.",
  ].join("\n");
}
