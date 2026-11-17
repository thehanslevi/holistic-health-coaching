// A spoken set ("70 for 8", "8 reps at 70 pounds", "twelve reps at sixty-five")
// turned into reps and weight for the logger's "Talk to log a set" button.
//
// The transcriber sometimes writes numbers as words ("Twelve reps at
// sixty-five"). The parser used to read digits only, so those filled nothing
// and said nothing. Words are turned into digits first.

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const WORD = [...Object.keys(UNITS), ...Object.keys(TEENS), ...Object.keys(TENS), "hundred"].join("|");
const RUN = new RegExp(`\\b(?:${WORD})(?:(?:[\\s-]+and)?[\\s-]+(?:${WORD}))*\\b`, "g");

/** "one hundred and thirty five" → "135"; "twelve sixty five" → "12 65". */
function runToDigits(run: string): string {
  const out: number[] = [];
  let cur: number | null = null;
  // What may follow the last word without starting a new number.
  let after: "start" | "unit" | "tens" | "hundred" = "start";
  const push = () => {
    if (cur != null) out.push(cur);
    cur = null;
  };
  for (const w of run.split(/[\s-]+/)) {
    if (w === "and") continue;
    if (w === "hundred") {
      if (after === "unit" && cur != null && cur < 10) cur *= 100;
      else {
        push();
        cur = 100;
      }
      after = "hundred";
    } else if (w in TENS) {
      if (after !== "hundred") push();
      cur = (cur ?? 0) + TENS[w];
      after = "tens";
    } else if (w in TEENS) {
      if (after !== "hundred") push();
      cur = (cur ?? 0) + TEENS[w];
      after = "unit";
    } else {
      if (after !== "hundred" && after !== "tens") push();
      cur = (cur ?? 0) + UNITS[w];
      after = "unit";
    }
  }
  push();
  return out.join(" ");
}

/** Number words to digits; everything else untouched. Lower-cases the text. */
export function wordsToDigits(text: string): string {
  return text
    .toLowerCase()
    .replace(RUN, runToDigits)
    .replace(/(\d+) and a half\b/g, "$1.5")
    .replace(/(\d+) point (\d)\b/g, "$1.$2");
}

export function parseSetSpeech(text: string): { reps?: string; weight?: string } {
  const lower = wordsToDigits(text);
  let reps: string | undefined;
  let weight: string | undefined;
  const repM = lower.match(/(\d+(?:\.\d+)?)\s*reps?\b/);
  if (repM) reps = repM[1];
  const wM = lower.match(/(\d+(?:\.\d+)?)\s*(?:pounds?|lbs?)\b/);
  if (wM) weight = wM[1];
  if (!reps || !weight) {
    const nums = lower.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 2) {
      const a = Number(nums[0]);
      const b = Number(nums[1]);
      weight = weight ?? String(Math.max(a, b));
      reps = reps ?? String(Math.min(a, b));
    } else if (nums && nums.length === 1) {
      reps = reps ?? nums[0];
    }
  }
  return { reps, weight };
}
