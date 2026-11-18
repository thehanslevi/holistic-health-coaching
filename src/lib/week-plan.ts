// The week the coach writes, and the check that stands between the coach and
// her screen.
//
// The plan used to be a fixed rotation typed into program.ts: the coach could
// review it, but its advice never reached the workout. Here the coach writes
// each day itself (which day, which lifts, in what order, at what load, and
// why) and code checks the result against her sheet before she sees it. The
// coach proposes; the check can send it back. The limits come from data she
// can edit (holds, spacing, the stairs answer), not from this file.
//
// Pure and dependency-free, so it is unit-testable without the app around it.

export type Discipline = "strength" | "run" | "aerobic" | "mobility" | "rest";
export const DISCIPLINES: Discipline[] = ["strength", "run", "aerobic", "mobility", "rest"];

export type PlannedLift = {
  /** Library id when the lift is on record; absent for a lift she's never logged. */
  exerciseId?: string;
  name: string;
  sets: number;
  /** "8–10", "6 per side", "30 sec". */
  reps: string;
  /** "155–175 lb", "25 lb per hand", "44 lb assist", "Bodyweight". */
  target: string;
  /** One line: why this lift, why here in the order, or why this load. */
  why: string;
  /** false = the first thing to drop when she's short on time. */
  core: boolean;
  /** What to do instead when the equipment is taken. */
  standIn?: { exerciseId?: string; name: string; target?: string };
};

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
  /** Everything else: what to do, in a sentence or two. */
  detail?: string;
};

export type WeekDraft = {
  block: { name: string; aim: string; week: number; of: number };
  days: PlannedDay[];
  /** What changed from the current plan, and why. */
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
  /** First and last date the draft must cover (ISO, inclusive). */
  from: string;
  to: string;
  holds: Hold[];
  /** Days between strength sessions: 2 = at least 48 hours. */
  minDaysBetweenStrength: number;
  /** Her most recent strength session, for spacing against the first planned one. */
  lastStrengthDate: string | null;
  /** The latest full session's next-morning stairs answer was same or steadier. */
  stairsOk: boolean;
  library: Record<string, LiftFacts>;
  /** Lifts she's never logged, at most this many per draft. */
  maxNewLifts: number;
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

/** Highest load named in a target ("155–175 lb" → 175). Null for assistance,
 *  bodyweight, bands and anything without a number. */
export function targetHighLb(target: string | null | undefined): number | null {
  if (!target || /assist|bodyweight|band/i.test(target)) return null;
  const nums = (target.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.max(...nums) : null;
}

const DEFAULT_STEP = { lower: 10, upper: 5, core: 5 } as const;

/** The most a lift may be loaded in this draft, or null when there's no number to hold it to. */
export function loadCeiling(facts: LiftFacts, stairsOk: boolean): { lb: number; because: string } | null {
  if (facts.loadType && facts.loadType !== "external") return null;
  const planHigh = targetHighLb(facts.planTarget);
  const step = facts.increment ?? DEFAULT_STEP[facts.region ?? "upper"];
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

/**
 * Everything wrong with a draft, in words the coach can act on. Empty = it can
 * be shown to her.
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

  const b = draft?.block;
  if (!b?.name?.trim() || !b?.aim?.trim()) add("block", "Name the block and give it one aim she can measure.");
  else if (!(b.week >= 1 && b.of >= b.week && b.of <= 8)) add("block", `Block week ${b.week} of ${b.of} doesn't add up.`);

  const holds = ctx.holds.map((h) => ({ ...h, re: new RegExp(h.pattern, "i") }));
  const whySeen = new Map<string, string>();
  const newLifts = new Set<string>();

  for (const day of days) {
    const where = `${day.date} (${day.title || day.discipline})`;
    if (!DISCIPLINES.includes(day.discipline)) add("discipline", `${where}: "${day.discipline}" isn't one of ${DISCIPLINES.join(", ")}.`);
    if (!day.title?.trim()) add("title", `${day.date}: give the day a title.`);
    if (!day.purpose?.trim()) add("purpose", `${where}: say why this sits on this day.`);

    const dayText = `${day.discipline} ${day.title ?? ""} ${day.detail ?? ""}`;
    for (const h of holds) {
      if (h.re.test(dayText)) add("hold", `${where}: ${h.label} is on hold in her sheet (${h.reason}).`);
    }

    const lifts = day.lifts ?? [];
    if (day.discipline === "strength" && !lifts.length) add("lifts", `${where}: a strength session needs its lifts.`);
    if (day.discipline !== "strength" && lifts.length) add("lifts", `${where}: only strength sessions list lifts.`);
    if (day.discipline !== "strength" && day.discipline !== "rest" && !day.detail?.trim()) add("detail", `${where}: say what to do.`);
    if (day.discipline === "strength" && !lifts.some((l) => l.core)) add("core", `${where}: mark the lifts that stay when she's short on time as core.`);

    for (const lift of lifts) {
      const at = `${where}, ${lift.name}`;
      for (const h of holds) {
        if (h.re.test(lift.name)) add("hold", `${at}: ${h.label} is on hold in her sheet (${h.reason}).`);
        if (lift.standIn && h.re.test(lift.standIn.name)) add("hold", `${at}: the stand-in (${lift.standIn.name}) is on hold in her sheet (${h.reason}).`);
      }
      if (!(Number.isInteger(lift.sets) && lift.sets >= 1 && lift.sets <= 6)) add("sets", `${at}: sets must be a whole number from 1 to 6.`);
      if (!lift.reps?.trim()) add("reps", `${at}: reps are missing.`);
      if (!lift.target?.trim()) add("target", `${at}: the target is missing.`);

      const why = lift.why?.trim() ?? "";
      if (!why) add("why", `${at}: say why, in one line.`);
      else if (why.length > 170) add("why", `${at}: the reason runs ${why.length} characters. Keep it to one line (170).`);
      else {
        const k = why.toLowerCase();
        const other = whySeen.get(k);
        if (other && other !== lift.name) add("why", `${at}: same reason as ${other}. Make each one specific to the lift.`);
        whySeen.set(k, lift.name);
      }

      if (lift.exerciseId) {
        const facts = ctx.library[lift.exerciseId];
        if (!facts) {
          add("library", `${at}: no lift with id "${lift.exerciseId}" in her library. Use a listed id, or leave the id off for a lift she's never logged.`);
          continue;
        }
        const ceiling = loadCeiling(facts, ctx.stairsOk);
        const planned = targetHighLb(lift.target);
        if (ceiling && planned != null && planned > ceiling.lb) {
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
  }

  return out;
}

export function problemsText(problems: Problem[]): string {
  return problems.map((p) => `- ${p.message}`).join("\n");
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayLabel = (iso: string) => `${DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(5)}`;

/** The draft as plain text, for a terminal or a log. */
export function weekText(draft: WeekDraft): string {
  const lines = [`BLOCK: ${draft.block.name}, week ${draft.block.week} of ${draft.block.of}. Aim: ${draft.block.aim}`, ""];
  for (const d of draft.days) {
    lines.push(`${dayLabel(d.date)} · ${d.discipline.toUpperCase()}${d.key ? " · KEY" : ""} · ${d.title}${d.minutes ? ` · ${d.minutes} min` : ""}`);
    lines.push(`  why today: ${d.purpose}`);
    if (d.detail) lines.push(`  ${d.detail}`);
    (d.lifts ?? []).forEach((l, i) => {
      lines.push(`  ${i + 1}. ${l.name}${l.core ? "" : " (optional)"}: ${l.sets} × ${l.reps} at ${l.target}${l.exerciseId ? "" : " [new]"}`);
      lines.push(`     ${l.why}`);
      if (l.standIn) lines.push(`     if taken: ${l.standIn.name}${l.standIn.target ? ` at ${l.standIn.target}` : ""}`);
    });
    lines.push("");
  }
  if (draft.changes.length) {
    lines.push("CHANGED FROM THE CURRENT PLAN:");
    for (const c of draft.changes) lines.push(`- ${c.what} Why: ${c.why}`);
  }
  return lines.join("\n");
}

/** JSON schema for the coach's submit_week tool. */
export const WEEK_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    block: {
      type: "object",
      description: "The 3–5 week stretch this plan belongs to.",
      properties: {
        name: { type: "string", description: "Short name for the block." },
        aim: { type: "string", description: "One aim she can measure by the end of the block." },
        week: { type: "integer", description: "Which week of the block this is (1 = first)." },
        of: { type: "integer", description: "How many weeks the block runs." },
      },
      required: ["name", "aim", "week", "of"],
      additionalProperties: false,
    },
    days: {
      type: "array",
      description: "One entry per date, in order, covering every date asked for.",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD." },
          discipline: { type: "string", enum: ["strength", "run", "aerobic", "mobility", "rest"] },
          title: { type: "string", description: "What she'd call it: 'Full Body B', 'Easy bike', 'Rest'." },
          key: { type: "boolean", description: "true for the sessions the week is built around." },
          minutes: { type: ["integer", "null"], description: "Planned length in minutes; null for rest." },
          purpose: { type: "string", description: "One line: why this sits on this day." },
          detail: { type: "string", description: "Non-strength days: what to do, in a sentence or two." },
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
                why: { type: "string", description: "One line specific to this lift and her record: why it's here, why in this order, or why this load." },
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
              required: ["name", "sets", "reps", "target", "why", "core"],
              additionalProperties: false,
            },
          },
        },
        required: ["date", "discipline", "title", "key", "minutes", "purpose"],
        additionalProperties: false,
      },
    },
    changes: {
      type: "array",
      description: "What you changed from the current plan, and why. Empty when nothing changed.",
      items: {
        type: "object",
        properties: { what: { type: "string" }, why: { type: "string" } },
        required: ["what", "why"],
        additionalProperties: false,
      },
    },
  },
  required: ["block", "days", "changes"],
  additionalProperties: false,
} as const;

/** The coach's instructions for writing a plan. Copy: Claude's draft. */
export function weekPrompt(input: { from: string; to: string; today: string; minDays: number; maxNew: number; stairsOk: boolean }): string {
  return [
    `Write her training plan for ${input.from} through ${input.to}. Today is ${input.today}. This plan is what she will see each day, in place of the fixed rotation.`,
    "",
    "Before you write: read her recent logs and the history of any lift you intend to load. The context above has her sheet (what to plan around, what is on hold, what she is working toward), the current plan, and her library of lifts with the last numbers on record.",
    "",
    "What the plan is:",
    `- One entry for every date from ${input.from} to ${input.to}: strength, run, aerobic, mobility, or rest. Plan the whole athlete, not lifting alone. What she does between strength days is part of the plan.`,
    "- Mark the sessions the week is built around as key. The others support them.",
    "- Each entry says in one line why it sits on that day.",
    "- A strength session lists its lifts in the order she should do them. Each lift has sets, reps, a target, and one line of why: why this lift, why here in the order, or why this load. Make each reason specific to her record. No two lifts get the same sentence.",
    "- Mark the lifts that stay when she is short on time as core. Give each core lift a stand-in for when the equipment is taken.",
    `- Use lifts from her library by id wherever one does the job, so her history stays attached. A lift she has never logged goes in without an id, and there can be at most ${input.maxNew} of those.`,
    "- Name the block this plan belongs to: three to five weeks with one aim she can measure, and which week of it this is.",
    "- Something moves forward each week (a load, a rep target, a set, or a lift) wherever her sheet and her record allow it. Where nothing can move yet, the reason says what has to happen first.",
    "- List what you changed from the current plan and why. Leave out anything you kept as it was.",
    "",
    "Limits. The check enforces these, and a plan that breaks one comes back to you:",
    "- Nothing that is on hold in her sheet.",
    `- Strength sessions at least ${input.minDays} days apart, counting her last one.`,
    `- A leg lift's load does not go up without a same-or-steadier stairs answer from her latest full session. ${input.stairsOk ? "That answer is in." : "That answer is missing or was shakier, so leg lifts stay at the plan's current targets."}`,
    "- No load more than one step above the plan's current target for that lift. A lift coming back after a gap starts at or below its last logged load.",
    "",
    "Hand the plan in with submit_week. If it comes back with problems, fix those and submit again. Once it is accepted, reply to her in two or three sentences: what these days are for and the one thing to watch. No list, and don't restate the schedule.",
  ].join("\n");
}
