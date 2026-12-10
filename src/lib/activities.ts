import { SHEET_HOLDS, heldBy } from "@/lib/holds";
import { EXERCISE_THERAPY, PT_ANKLE_STAGES, PT_CIRCUIT, PT_DAILY, RUN_COOLDOWN_STEPS, RUN_WARMUP, XTRAIN_MODALITIES, type PtArea } from "@/lib/program";
import type { Hold } from "@/lib/week-plan";

// Everything she does that isn't lifting or running, and the joint work that
// had no home.
//
// Two shelves beside the lift library (src/lib/library.ts):
//   ACTIVITIES — what a non-strength, non-run day can be. The nine types the
//     cross-training logger has always offered, plus a wider list, the same way
//     the lift library widened the eleven lifts in the rotation.
//   CARE — ankle work, knee PT, run prep and cool-down. These were scattered
//     through program.ts as five separate lists with nothing that could
//     schedule them. Here they are one shelf the coach can put on a day.
//
// `legs` and `impact` are Claude's draft, there so the coach can place an
// activity around leg days and runs. Hers to correct.

export type Activity = {
  name: string;
  group: "aerobic" | "studio" | "sport" | "recovery" | "other";
  /** How much it asks of the legs. */
  legs: "easy" | "moderate" | "hard";
  /** Jumping or pounding. */
  impact: boolean;
  /** One she does: named by her on 2026-11-18. */
  hers?: boolean;
};

/** What she does besides lifting and running, in her words (2026-11-18):
 *  "yoga, dance, rowing, climbing, hiking, walking, swimming, tabata,
 *  Crossfit, just to name a few", then "cycling needs to be on the list too".
 *  Matched to the shelf names below. */
export const HER_ACTIVITIES = [
  "Yoga",
  "Dance",
  "Rowing machine",
  "Climbing",
  "Hike",
  "Walk",
  "Swim",
  "Tabata",
  "CrossFit",
  "Zone 2 bike",
  "Bike commute",
  "Bike (other)",
  "Spin class",
];

const a = (name: string, group: Activity["group"], legs: Activity["legs"], impact = false): Activity => ({ name, group, legs, impact });

export const ACTIVITIES: Activity[] = [
  // The nine the logger already has, names unchanged so old logs still match.
  a("Zone 2 bike", "aerobic", "moderate"),
  a("Bike commute", "aerobic", "moderate"),
  a("Swim", "aerobic", "easy"),
  a("Sauna", "recovery", "easy"),
  a("Dance", "studio", "moderate", true),
  a("Yoga", "studio", "easy"),
  a("Walk", "aerobic", "easy"),
  a("Bike (other)", "aerobic", "moderate"),
  a("Other", "other", "moderate"),
  // Aerobic
  a("Spin class", "aerobic", "hard"),
  a("Hike", "aerobic", "moderate"),
  a("Incline treadmill walk", "aerobic", "moderate"),
  a("Elliptical", "aerobic", "moderate"),
  a("Rowing machine", "aerobic", "moderate"),
  a("Ski erg", "aerobic", "easy"),
  a("Stair stepper", "aerobic", "hard"),
  a("Aqua jog", "aerobic", "easy"),
  a("Jump rope", "aerobic", "hard", true),
  // Studio and classes
  a("Pilates (mat)", "studio", "easy"),
  a("Pilates (reformer)", "studio", "moderate"),
  a("Barre", "studio", "moderate"),
  a("Yoga (restorative)", "studio", "easy"),
  a("Mobility flow", "studio", "easy"),
  a("Stretching", "studio", "easy"),
  a("Tai chi", "studio", "easy"),
  a("HIIT class", "studio", "hard", true),
  a("Tabata", "studio", "hard", true),
  a("CrossFit", "studio", "hard", true),
  a("Boxing", "studio", "moderate", true),
  // Sport and outdoors
  a("Climbing", "sport", "moderate"),
  a("Tennis", "sport", "hard", true),
  a("Pickleball", "sport", "moderate", true),
  a("Skiing", "sport", "hard"),
  a("Snowboarding", "sport", "hard"),
  a("Ice skating", "sport", "moderate"),
  a("Paddling", "sport", "easy"),
  a("Surfing", "sport", "moderate"),
  a("Golf", "sport", "easy"),
  a("Soccer", "sport", "hard", true),
  a("Basketball", "sport", "hard", true),
  a("Volleyball", "sport", "moderate", true),
  // Recovery
  a("Cold plunge", "recovery", "easy"),
  a("Massage", "recovery", "easy"),
  a("Foam rolling", "recovery", "easy"),
];

for (const name of HER_ACTIVITIES) {
  const found = ACTIVITIES.find((x) => x.name === name);
  if (found) found.hers = true;
}

// Every type the logger offers must be on the shelf.
for (const m of XTRAIN_MODALITIES) {
  if (!ACTIVITIES.some((x) => x.name === m)) ACTIVITIES.push(a(m, "other", "moderate"));
}

export function activitiesText(list: Activity[] = ACTIVITIES, holds: Hold[] = SHEET_HOLDS): string {
  const groups: Activity["group"][] = ["aerobic", "studio", "sport", "recovery", "other"];
  return [
    "HER ACTIVITIES (what a day that isn't strength, a run or rest can be; use the name as written).",
    `What she does, in her own words: ${list.filter((x) => x.hers).map((x) => x.name).join(", ")}, "just to name a few". Build the week from these first; the rest of the list is there when one of hers doesn't fit.`,
    ...groups.map((g) => {
      const items = list
        .filter((x) => x.group === g)
        .map((x) => `${x.name}${x.hers ? " [hers]" : ""}${x.legs === "hard" ? " (hard on legs)" : ""}${x.impact ? " (impact)" : ""}${heldBy(x.name, holds) ? " (on hold)" : ""}`);
      return `- ${g}: ${items.join(", ")}`;
    }),
  ].join("\n");
}

// ─── Care ─────────────────────────────────────────────────────────────────────

export type CareArea = "knee" | "ankle" | "shoulder" | "hip" | "run prep" | "run cool-down";
export type CareItem = { name: string; area: CareArea; dose: string; note?: string };
export type CareRoutine = { name: string; area: CareArea; items: string[] };

const areaOf = (name: string): CareArea =>
  /ankle|foot|tibialis|toe raise|calf|heel|soleus|plantar|balance/i.test(name)
    ? "ankle"
    : /knee|tke|quad|step up/i.test(name)
      ? "knee"
      : "hip";

const plain = (name: string) => name.replace(/\s+—\s+(Left|Right)$/i, "").trim();
const PT_AREA: Record<PtArea, CareArea> = { knee: "knee", foot: "ankle", shoulder: "shoulder" };

// Off the shelf while the right ankle waits on its assessment (her PT plan,
// 2026-12-10: for now the foot is worked seated, in a comfortable range). These
// take it to the end of its range or load it standing on one leg. The old
// knee-circuit TKE, the towel quad set and the standing short-foot drill gave
// way to the daily routine's own.
const OFF_SHELF = /^(ankle cars|banded ankle distraction|single-leg balance|toe raises( \(tibialis anterior\))?|tibialis raises?|forward step up|resisted tke|left quad set \(towel\)|short-foot exercise)$/i;

export function careShelf(holds: Hold[] = SHEET_HOLDS): { items: CareItem[]; routines: CareRoutine[] } {
  const items = new Map<string, CareItem>();
  const put = (name: string, dose: string, note?: string, area?: CareArea) => {
    const n = plain(name);
    if (OFF_SHELF.test(n) || heldBy(n, holds)) return;
    if (!items.has(n.toLowerCase())) items.set(n.toLowerCase(), { name: n, area: area ?? areaOf(n), dose, ...(note ? { note } : {}) });
  };
  // Her PT plan first, in its words.
  for (const e of PT_DAILY) put(e.name, e.dose, e.cue, PT_AREA[e.area]);
  put(PT_ANKLE_STAGES.ifSettled.name, PT_ANKLE_STAGES.ifSettled.dose, PT_ANKLE_STAGES.ifSettled.cue, "ankle");
  for (const e of PT_CIRCUIT) put(e.name, `${e.sets} × ${e.reps}`, e.note);
  for (const e of EXERCISE_THERAPY) put(e.name, e.duration, e.note);
  for (const e of RUN_WARMUP.steps) put(e.name, e.dose, e.note, areaOf(e.name) === "ankle" ? "ankle" : "run prep");
  for (const e of RUN_WARMUP.ifStiff) put(e.name, e.dose, e.note);
  for (const e of RUN_COOLDOWN_STEPS) put(e.name, e.dose, e.note, areaOf(e.name) === "ankle" ? "ankle" : "run cool-down");

  const on = (names: string[]) => names.map(plain).filter((n, i, all) => items.has(n.toLowerCase()) && all.indexOf(n) === i);
  const daily = (area: PtArea) => PT_DAILY.filter((e) => e.area === area).map((e) => e.name);
  const all: CareRoutine[] = [
    { name: "Daily PT", area: "knee", items: on(PT_DAILY.map((e) => e.name)) },
    // Old names, new contents, so days already planned with them still read.
    { name: "Knee PT circuit", area: "knee", items: on(daily("knee")) },
    { name: "Ankle routine", area: "ankle", items: on(daily("foot")) },
    { name: "Shoulder routine", area: "shoulder", items: on(daily("shoulder")) },
    { name: "Run warm-up", area: "run prep", items: on(RUN_WARMUP.steps.map((s) => s.name)) },
    { name: "Run cool-down", area: "run cool-down", items: on(RUN_COOLDOWN_STEPS.map((s) => s.name)) },
  ];
  const routines = all.filter((r) => r.items.length && !heldBy(r.name, holds));
  return { items: [...items.values()], routines };
}

/** Names a plan may use for care: every item and every routine. */
export function careNames(holds: Hold[] = SHEET_HOLDS): string[] {
  const { items, routines } = careShelf(holds);
  return [...routines.map((r) => r.name), ...items.map((i) => i.name)];
}

export function careText(holds: Hold[] = SHEET_HOLDS): string {
  const { items, routines } = careShelf(holds);
  const areas: CareArea[] = ["knee", "ankle", "shoulder", "hip", "run prep", "run cool-down"];
  return [
    "HER CARE SHELF (knee, foot and shoulder work from her PT plan, hip work, run prep and cool-down; attach to a day by name):",
    "Routines:",
    ...routines.map((r) => `- ${r.name}: ${r.items.join(", ")}`),
    "Single items:",
    ...areas
      .map((area) => [area, items.filter((i) => i.area === area)] as const)
      .filter(([, list]) => list.length)
      .map(([area, list]) => `- ${area}: ${list.map((i) => `${i.name} (${i.dose})`).join("; ")}`),
  ].join("\n");
}
