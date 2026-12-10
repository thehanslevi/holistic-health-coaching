// The block from Dec 14, 2026, drafted by hand from her PT plan (2026-12-10)
// and her December priorities, with no model (her call, Dec 10: "draft
// option b"). Pure: the script feeds it her record and checks the result with
// the same checkBlock and checkWeek the coach's plans pass.
//
// What is hers: the three priorities, the lifts and their objectives (the
// "Main objective" column of her gym table), the progression rule ("Start with
// manageable resistance, lower slowly for about three seconds, and progress
// when you can complete the top end of the repetition range with good
// control"), the weekly fit (Mon/Wed/Fri gym, Tue optional pain-free bike, Thu
// comfortable mobility, Sat optional pain-free cycling, Sun "Gentle daily
// routine or recovery day"), the holds, and from her December: a short swim
// with lifting, dance once a week, the dance night on Sat Dec 19.
// What is Claude's: the block's name and aim, the minutes, the effort numbers,
// Wednesday's gym visit (her calendar has Mon 14 and Fri 18), and the wording
// of the purposes and the note.

import { loadCeiling, targetHighLb, addDaysISO, type BlockDraft, type BlockLift, type LiftFacts, type PlannedDay, type PlannedLift, type WeekDraft } from "@/lib/week-plan";
import { SLOTS, targetFor, type LiftInfo } from "@/lib/workouts";
import { movementOf } from "@/lib/week-plan";

export const PT_BLOCK_WEEKS = 3;

/** Her gym table's "Main objective" column, per lift. */
const OBJECTIVE: Record<string, string> = {
  p1_knee_ext_l: "Rebuild quadriceps size and strength. Your PT plan's priority lift.",
  p1_leg_press_l: "Improve left-leg loading without relying on the right leg.",
  l1_leg_curl: "Support overall knee strength.",
  c1_hip_abd: "Improve hip and pelvic stability.",
  u1_row: "Build shoulder-blade and upper-back strength.",
  u2_row: "Build shoulder-blade and upper-back strength, on the cable or machine row.",
  p1_side_er: "Build rotator cuff strength without overhead movement.",
  p1_serratus: "Strengthen shoulder-blade control. No weight to start.",
  r1_warmup: "Five easy minutes to warm the knee before the left-leg work.",
};

/** The left-leg lifts: found in week 1, held in week 2, stepped in week 3 if earned. */
const LEFT_LEG = ["p1_knee_ext_l", "p1_leg_press_l"];
const LEFT_LEG_WEEKS = [
  "Light; pick after a warm-up set",
  "Last week's weight, lowered over about three seconds",
  "One step up if every set reached the top of the range with control",
];
const LEFT_LEG_GATE = "Steps up only if the knee felt reliable and the stairs the next morning were the same or steadier.";

export type PtBlockInput = {
  /** Monday the block starts. */
  startsOn: string;
  library: Record<string, LiftFacts>;
  stairsOk: boolean;
  today: string;
};

const infoOf = (id: string, f: LiftFacts): LiftInfo => ({
  id,
  name: f.name,
  loadType: f.loadType,
  increment: f.increment,
  lastWeightLb: f.lastWeightLb ?? null,
  lastAssistLb: f.lastAssistLb ?? null,
  lastDate: f.lastDate ?? null,
});

/** Where a lift comes back: the workouts' own rule (her last load, a step
 *  lighter after six weeks away), never above what the plan check allows. */
export function startTarget(id: string, f: LiftFacts, stairsOk: boolean, today: string): string {
  const t = targetFor(infoOf(id, f), today);
  const lb = targetHighLb(t);
  const ceiling = loadCeiling(f, stairsOk);
  if (lb != null && ceiling && lb > ceiling.lb) return `${ceiling.lb} lb`;
  return t;
}

/** Which of the four workouts a lift in a rotating pool lands in. */
function workoutsFor(id: string): string {
  const slot = SLOTS.find((s) => s.pool.includes(id));
  if (!slot || slot.pool.length < 2) return "Every workout (Full Body A to D)";
  const keys = ["A", "B", "C", "D"].filter((_, i) => slot.pool[i % slot.pool.length] === id);
  return `Full Body ${keys.join(" and ")}`;
}

export function ptBlock(input: PtBlockInput): BlockDraft {
  const lifts: BlockLift[] = [];
  for (const id of LEFT_LEG) {
    const f = input.library[id];
    lifts.push({
      ...(f ? { exerciseId: id } : {}),
      name: f?.name ?? id,
      workout: workoutsFor(id),
      role: OBJECTIVE[id],
      byWeek: [...LEFT_LEG_WEEKS],
      gate: LEFT_LEG_GATE,
    });
  }
  // Every other core lift that comes back at a load gets a line, so the days
  // and the block agree on it.
  for (const slot of SLOTS.filter((s) => s.core)) {
    for (const id of slot.pool) {
      if (LEFT_LEG.includes(id)) continue;
      const f = input.library[id];
      if (!f) continue;
      const t = startTarget(id, f, input.stairsOk, input.today);
      if (targetHighLb(t) == null) continue;
      lifts.push({
        exerciseId: id,
        name: f.name,
        workout: workoutsFor(id),
        role: OBJECTIVE[id] ?? "One of your PT plan's gym additions.",
        byWeek: Array.from({ length: PT_BLOCK_WEEKS }, () => t),
        ...(f.region === "lower" ? { gate: "Holds this load through the block while the left-leg lifts come up." } : {}),
      });
    }
  }
  return {
    name: "Left quad, right foot, shoulders",
    aim: "By Dec 23: a working weight for the left single-leg knee extension and leg press, three gym visits a week, and a right ankle no worse than today.",
    startsOn: input.startsOn,
    weeks: PT_BLOCK_WEEKS,
    lifts,
    running: Array.from({ length: PT_BLOCK_WEEKS }, () => "None: on hold until the ankle is assessed."),
    aerobic: [
      "A short swim after each gym visit (15 min, 3–4/10), an optional pain-free stationary bike on Tuesday (45 min, 3–4/10), dance on Saturday (60 min, 4–6/10).",
      "As week 1 through Wed Dec 23. From Dec 24, away: walks, and pain-free cycling or swimming where you are, 45 min, 3–4/10.",
      "Away until about Jan 3: walks, and pain-free cycling or swimming where you are, 45 min, 3–4/10. The daily routine every day.",
    ],
    changes: [
      { what: "No running in the plan.", why: "Your PT plan holds running, jumping and the stair stepper until the right ankle is assessed." },
      { what: "Every workout opens with your PT plan's gym additions, the left single-leg knee extension first.", why: "Your PT plan: rebuilding the left quadriceps comes first." },
      { what: "Three gym visits a week, Monday, Wednesday and Friday, each with a short swim.", why: "Your December: the gym 3 times a week, a short swim, lifting, sauna." },
    ],
  };
}

export type MakeWorkout = (key: string, date: string) => { title: string; minutes: number | null; lifts?: PlannedLift[] };

/** One reason per lift, the first time it shows up; stand-ins that are the
 *  same movement come off (the check refuses them). */
function withReasons(lifts: PlannedLift[], seen: Set<string>): PlannedLift[] {
  return lifts.map((l) => {
    const { why: _w, standIn, ...rest } = l;
    const key = l.exerciseId ?? l.name;
    const first = !seen.has(key);
    seen.add(key);
    const keepStandIn = standIn && movementOf(standIn.name) !== movementOf(l.name) && standIn.exerciseId !== l.exerciseId;
    const why = OBJECTIVE[key] ?? `Optional, if there's time after the PT block: ${l.name}.`;
    return { ...rest, ...(keepStandIn ? { standIn } : {}), ...(first ? { why } : {}) };
  });
}

const WORKOUT_ORDER = ["A", "B", "C", "D"];

/** Dec 14–20 (or any Monday-to-Sunday week): her PT plan's week with her calendar's dance night. */
export function ptWeek(input: { from: string; firstWorkout: string; make: MakeWorkout }): WeekDraft {
  const d = (n: number) => addDaysISO(input.from, n);
  const start = Math.max(0, WORKOUT_ORDER.indexOf(input.firstWorkout));
  const seen = new Set<string>();
  const gym = (n: number, i: number, purpose: string): PlannedDay[] => {
    const w = input.make(WORKOUT_ORDER[(start + i) % 4], d(n));
    return [
      { date: d(n), discipline: "strength", title: w.title, key: true, minutes: w.minutes, purpose, lifts: withReasons(w.lifts ?? [], seen) },
      {
        date: d(n),
        discipline: "activity",
        activity: "Swim",
        title: "Short swim",
        key: false,
        minutes: 15,
        purpose: "Your December: a short swim, lifting, sauna.",
        detail: "Easy laps after lifting, 3–4/10. Then the sauna if you like.",
      },
    ];
  };
  const days: PlannedDay[] = [
    ...gym(0, 0, "Your PT plan's Monday: daily routine and gym strengthening."),
    {
      date: d(1),
      discipline: "activity",
      activity: "Zone 2 bike",
      title: "Stationary bike (optional)",
      key: false,
      minutes: 45,
      purpose: "Your PT plan's Tuesday: optional pain-free stationary bike.",
      detail: "Easy spinning, 3–4/10. Stop if the right ankle aches.",
    },
    ...gym(2, 1, "Your PT plan's Wednesday: daily routine and gym strengthening."),
    {
      date: d(3),
      discipline: "activity",
      activity: "Mobility flow",
      title: "Comfortable mobility",
      key: false,
      minutes: 30,
      purpose: "Your PT plan's Thursday: comfortable mobility.",
      detail: "Hips, upper back, and the shoulders below the painful overhead range. Comfortable range only.",
    },
    ...gym(4, 2, "Your PT plan's Friday: daily routine and gym strengthening."),
    {
      date: d(5),
      discipline: "activity",
      activity: "Dance",
      title: "Dance night",
      key: false,
      minutes: 60,
      purpose: "Your dance night, from your calendar.",
      detail: "Pain-free, 4–6/10. Skip anything that pounds the right ankle.",
    },
    { date: d(6), discipline: "rest", title: "Rest", key: false, minutes: null, purpose: "Gentle daily routine or recovery day." },
  ];
  return {
    days,
    changes: [
      { what: "Every workout opens with your PT plan's gym additions.", why: "Your PT plan, Dec 10." },
      { what: "No runs this week.", why: "Running is on hold until the right ankle is assessed." },
    ],
    note:
      "This week follows your PT plan: three gym visits led by the left-leg work, a short swim after each, an easy ride on Tuesday and dance on Saturday. " +
      "On the knee extension, start with manageable resistance, lower slowly for about three seconds, and progress when you can complete the top end of the repetition range with good control. " +
      "Stop anything that hurts directly over the right ankle bone. " +
      "Sunday is rest.",
  };
}
