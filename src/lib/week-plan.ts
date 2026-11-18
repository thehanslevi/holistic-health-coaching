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
};

export type WeekDraft = {
  days: PlannedDay[];
  /** What changed from the current plan, and why. */
  changes: { what: string; why: string }[];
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
  /** Running in each week of the block, first week first. */
  running: string[];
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
};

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

/** Highest load named in a target ("155–175 lb" → 175). Null for assistance,
 *  bodyweight, bands and anything without a number. */
export function targetHighLb(target: string | null | undefined): number | null {
  if (!target || /assist|bodyweight|band/i.test(target)) return null;
  const nums = (target.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.max(...nums) : null;
}

const DEFAULT_STEP = { lower: 10, upper: 5, core: 5 } as const;
const stepOf = (facts: LiftFacts | undefined) => facts?.increment ?? DEFAULT_STEP[facts?.region ?? "upper"];

/** The most a lift may be loaded right now, or null when there's no number to hold it to. */
export function loadCeiling(facts: LiftFacts, stairsOk: boolean): { lb: number; because: string } | null {
  if (facts.loadType && facts.loadType !== "external") return null;
  const planHigh = targetHighLb(facts.planTarget);
  const step = stepOf(facts);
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
const NUTRITION = /\b(protein|calories?|carbs?|carbohydrates?|macros?|meals?|meal-prep|snacks?|fuel(?:l?ing|ed)?|hydrat\w*|eat(?:ing|en)?|diet)\b/i;

const liftKey = (l: { exerciseId?: string; name: string }) => l.exerciseId ?? `name:${l.name.trim().toLowerCase()}`;
const sameLift = (a: { exerciseId?: string; name: string }, b: { exerciseId?: string; name: string }) => liftKey(a) === liftKey(b);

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

    const highs = lift.byWeek.map(targetHighLb);
    if (facts) {
      const ceiling = loadCeiling(facts, ctx.stairsOk);
      if (ceiling && highs[0] != null && highs[0] > ceiling.lb) {
        add("load", `${at}, week 1: ${highs[0]} lb is above ${ceiling.lb} lb (${ceiling.because}).`);
      }
    }
    const step = stepOf(facts);
    let rises = false;
    for (let w = 1; w < highs.length; w++) {
      const prev = highs[w - 1];
      const cur = highs[w];
      if (prev == null || cur == null) continue;
      if (cur > prev) rises = true;
      if (cur > prev + step) add("load", `${at}, week ${w + 1}: ${cur} lb is more than one ${step} lb step above week ${w}'s ${prev} lb.`);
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
  }
  for (const c of block.changes ?? []) {
    if (!c.what?.trim() || !c.why?.trim()) add("changes", "Each change needs what changed and why.");
  }

  const words = [block.name, block.aim, ...(block.running ?? []), ...lifts.flatMap((l) => [l.role, l.gate ?? ""]), ...(block.changes ?? []).flatMap((c) => [c.what, c.why])];
  if (words.some((w) => NUTRITION.test(w ?? ""))) add("nutrition", "Leave food, protein, fuelling and hydration out of the plan.");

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

  // Every date, once, in order.
  const span = daysBetween(ctx.from, ctx.to) + 1;
  const expected = Array.from({ length: span }, (_, i) => addDaysISO(ctx.from, i));
  const got = days.map((d) => d.date);
  if (got.length !== expected.length || expected.some((d, i) => got[i] !== d)) {
    add("dates", `The plan must have one entry for each date from ${ctx.from} to ${ctx.to}, in order. Got: ${got.join(", ") || "none"}.`);
  }

  const holds = compileHolds(ctx.holds);
  const activities = new Set(ctx.activities.map((n) => n.toLowerCase()));
  const care = new Set(ctx.care.map((n) => n.toLowerCase()));
  const whySeen = new Map<string, string>();
  const lastDose = new Map<string, string>();
  const newLifts = new Set<string>();
  const block = ctx.block ?? null;
  /** block week (0-based) → lift keys that showed up in it */
  const seenInWeek = new Map<number, Set<string>>();
  const texts: string[] = [];

  for (const day of days) {
    const where = `${day.date} (${day.title || day.discipline})`;
    if (!DISCIPLINES.includes(day.discipline)) add("discipline", `${where}: "${day.discipline}" isn't one of ${DISCIPLINES.join(", ")}.`);
    if (!day.title?.trim()) add("title", `${day.date}: give the day a title.`);
    if (!day.purpose?.trim()) add("purpose", `${where}: say why this sits on this day.`);
    texts.push(day.title ?? "", day.purpose ?? "", day.detail ?? "");

    const dayText = `${day.discipline} ${day.title ?? ""} ${day.activity ?? ""} ${day.detail ?? ""}`;
    for (const h of holds) {
      if (h.re.test(dayText)) add("hold", `${where}: ${h.label} is on hold in her sheet (${h.reason}).`);
    }

    if (day.discipline === "activity") {
      if (!day.activity?.trim()) add("activity", `${where}: name the activity, from her activities.`);
      else if (!activities.has(day.activity.trim().toLowerCase())) add("activity", `${where}: "${day.activity}" isn't in her activities. Use a listed name, or "Other" with the detail.`);
    }
    if ((day.discipline === "run" || day.discipline === "activity") && !day.detail?.trim()) add("detail", `${where}: say what to do.`);

    for (const c of day.care ?? []) {
      if (!care.has(c.name?.trim().toLowerCase() ?? "")) add("care", `${where}: "${c.name}" isn't on her care shelf. Use a listed routine or item.`);
    }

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
      if (!lift.reps?.trim()) add("reps", `${at}: reps are missing.`);
      if (!lift.target?.trim()) add("target", `${at}: the target is missing.`);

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
    const daysPerWeek = new Map<number, number>();
    for (const d of days) {
      const w = Math.floor(daysBetween(block.startsOn, d.date) / 7);
      daysPerWeek.set(w, (daysPerWeek.get(w) ?? 0) + 1);
    }
    for (const [w, n] of daysPerWeek) {
      if (n < 5 || w < 0 || w >= block.weeks) continue;
      const seen = seenInWeek.get(w) ?? new Set<string>();
      const missing = block.lifts.filter((b) => !seen.has(liftKey(b))).map((b) => b.name);
      if (missing.length) add("block", `Week ${w + 1} of the block leaves out its main lift${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`);
    }
  }

  // Spacing, counting her last real session.
  const strength = days.filter((d) => d.discipline === "strength").map((d) => d.date).sort();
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
  if (texts.some((t) => NUTRITION.test(t))) add("nutrition", "Leave food, protein, fuelling and hydration out of the plan.");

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
    running: { type: "array", items: { type: "string" }, description: "Running in each week of the block, first week first: how many runs, how long, what kind." },
    changes: { ...CHANGES_SCHEMA, description: "Structural changes from the current plan (a lift swapped, promoted, added, dropped), and why." },
  },
  required: ["name", "aim", "startsOn", "weeks", "lifts", "running", "changes"],
  additionalProperties: false,
} as const;

/** JSON schema for the coach's submit_week tool. */
export const WEEK_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    days: {
      type: "array",
      description: "One entry per date, in order, covering every date asked for.",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD." },
          discipline: { type: "string", enum: ["strength", "run", "activity", "rest"] },
          title: { type: "string", description: "What she'd call it: 'Full Body B', 'Easy run', 'Dance', 'Rest'." },
          key: { type: "boolean", description: "true for the sessions the week is built around." },
          minutes: { type: ["integer", "null"], description: "Planned length in minutes; null for rest." },
          purpose: { type: "string", description: "One line: why this sits on this day. It must be true of the days around it." },
          activity: { type: "string", description: "Activity days only: the activity's name from her activities." },
          detail: { type: "string", description: "Run and activity days: what to do, in a sentence or two." },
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
  },
  required: ["days", "changes"],
  additionalProperties: false,
} as const;

/** The coach's instructions for designing a block and writing its days. Copy: Claude's draft. */
export function weekPrompt(input: { from: string; to: string; today: string; blockStart: string; minDays: number; maxNew: number; stairsOk: boolean }): string {
  return [
    `Design her next training block, then write her days for ${input.from} through ${input.to}. Today is ${input.today}. What you write is what she will see each day, in place of the fixed rotation.`,
    "",
    "She wants to be coached the way a serious endurance program coaches an athlete: every discipline planned together, each session with a purpose, and the plan moving forward week to week. The current plan is where you start from. You are not bound to keep it.",
    "",
    "Before you write: read her recent logs, her run history, and the history of any lift you intend to load. The context above has her sheet (what to plan around and what is on hold), the current plan, your last review of that plan, and three shelves: her library of lifts with the last numbers on record, her activities, and her care shelf.",
    "",
    "STEP 1. The block (submit_block).",
    `- Three to five weeks starting Monday ${input.blockStart}, with one aim she can measure at the end.`,
    "- Name the main lifts the block is measured by and give each a target for every week. A target may rise one step a week at most. A leg lift's rise waits on the stairs answer, so write that gate. By the last week, the block should look different from the first.",
    "- Decide what changes from the current plan: a lift swapped, promoted from optional, added, or dropped. Your last review named changes. Make each one here, or say in the block's changes why not.",
    "- Give running one line for each week: how many runs, how long, what kind. Running is back in by her decision. Build it from her run history and her next-morning scores.",
    `- Use lifts from her library by id so her history stays attached. A lift she has never logged goes in without an id, at most ${input.maxNew} of those.`,
    "",
    `STEP 2. The days (submit_week), once the block is accepted.`,
    `- One entry for every date from ${input.from} to ${input.to}: strength, run, activity, or rest. An activity day names one of her activities. Build around what her Watch and logs show she already does before bringing in something new.`,
    "- Mark the sessions the week is built around as key. The others support them.",
    "- Each entry says in one line why it sits on that day. Check that line against the calendar you wrote: it has to be true of the days around it.",
    "- A strength session lists its lifts in the order she should do them, with sets, reps and a target. Each main lift appears at or below its block target for that week. Give each core lift a stand-in for when the equipment is taken, and mark the lifts that stay when she is short on time as core.",
    "- A lift gets a one-line reason the first time it appears and whenever its dose changes: why this lift, why here in the order, or why this load, from her record. Leave the reason off when there is nothing new to say.",
    "- Care (ankle work, knee PT, run prep and cool-down) goes on the day where it does a job: before a run, before the leg press, after a long day on her feet. Use names from her care shelf. It is offered, never policed.",
    "- Nothing about food, protein, fuelling or hydration.",
    "",
    "Limits. The check enforces these, and anything that breaks one comes back to you:",
    "- Nothing that is on hold in her sheet.",
    `- Strength sessions at least ${input.minDays} days apart, counting her last one.`,
    `- A leg lift's load does not go up without a same-or-steadier stairs answer from her latest full session. ${input.stairsOk ? "That answer is in." : "That answer is missing or was shakier, so this week's leg lifts stay at the plan's current targets."}`,
    "- This week, no load more than one step above the plan's current target for that lift. A lift coming back after a gap starts at or below its last logged load.",
    "",
    "Hand in the block with submit_block, then the days with submit_week. If either comes back with problems, fix those and submit again. Once both are accepted, reply to her in three or four sentences: what the block is for, what is different from the plan she had, and the one thing to watch. No list, and don't restate the schedule.",
  ].join("\n");
}
