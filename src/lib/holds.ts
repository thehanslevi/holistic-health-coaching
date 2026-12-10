// What's on hold, in one list. The plan check refuses a day, a lift or a
// stand-in that matches one; the four workouts leave them out of their pools;
// the care shelf leaves them off. Pure and client-safe.
//
// DRAFT holds, from her sheet (the knee constraint, the plan's design notes)
// and, since 2026-12-10, her PT plan, which says to start rehab now and not
// wait for the right-ankle assessment in January 2027, and to hold until then:
// single-leg standing calf raises, heavy seated calf raises, jumping, running,
// stair-stepper workouts and aggressive resisted ankle inversion. The same plan
// prescribes a left single-leg leg press and a left single-leg knee extension,
// so single-leg pressing came off this list. They belong in her sheet, where
// she can change them; they live here until that exists.
//
// A pattern is matched, case-insensitive, against a lift's name and against a
// day as "<discipline> <title> <activity> <detail>", so "^run\b" is a run day
// (and the run warm-up and cool-down on the care shelf), and nothing else.

import type { Hold } from "@/lib/week-plan";

const UNTIL_EXAM = "on hold until the right ankle is assessed (January 2027), from her PT plan";

export const SHEET_HOLDS: Hold[] = [
  { label: "Running", pattern: "^run\\b|\\bwalk-to-jog\\b", reason: UNTIL_EXAM },
  {
    label: "Jumping and impact sports",
    pattern: "\\b(jump\\w*|plyo\\w*|burpees?|bounding|a-skip|tabata|crossfit|hiit|tennis|pickleball|basketball|volleyball|soccer)\\b",
    reason: UNTIL_EXAM,
  },
  { label: "The stair stepper", pattern: "stair.?(stepper|master|climber|mill)", reason: `${UNTIL_EXAM}; stair descent has also felt shaky` },
  {
    label: "Calf raises (standing, single-leg or loaded)",
    pattern: "calf.?raises?|standing heel.?raises?|single.?leg heel.?raises?",
    reason: `${UNTIL_EXAM}; unweighted seated heel raises come first, once walking is comfortable`,
  },
  {
    label: "Resisted ankle inversion",
    pattern: "inversion|foot adduction",
    reason: `${UNTIL_EXAM}; an easy seated inward-press hold comes first, if the ankle stays settled`,
  },
  { label: "Loaded step-downs", pattern: "step.?downs?", reason: "out while ordinary stair descent still feels shaky" },
  {
    label: "Overhead pressing",
    pattern: "overhead press|\\bohp\\b|shoulder press|military press",
    reason: "the shoulders train below their painful overhead range",
  },
];

const compiled = (holds: Hold[]) => holds.map((h) => ({ hold: h, re: new RegExp(h.pattern, "i") }));

/** The hold a name falls under, if any. */
export function heldBy(text: string, holds: Hold[] = SHEET_HOLDS): Hold | null {
  return compiled(holds).find((c) => c.re.test(text.trim()))?.hold ?? null;
}

/** Running is on hold: no run days, no run warm-up or cool-down. */
export const runningOnHold = (holds: Hold[] = SHEET_HOLDS) => !!heldBy("run", holds);

export function holdsText(holds: Hold[]): string {
  if (!holds.length) return "HER SHEET, ON HOLD: nothing.";
  return ["HER SHEET, ON HOLD (the check refuses a plan that includes any of these):", ...holds.map((h) => `- ${h.label}: ${h.reason}`)].join("\n");
}
