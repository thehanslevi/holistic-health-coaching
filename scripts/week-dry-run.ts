// Have the coach write a plan against her real data, and save nothing.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/week-dry-run.ts 2026-11-18 2026-11-29
//
// Reads from the live database (logs, plan, profile, health). Writes one file,
// private/week-dry-run-<from>.json, which is gitignored. Nothing goes to the
// database and nothing reaches the app.

import { mkdirSync, writeFileSync } from "node:fs";
import { writeWeek } from "@/lib/week-writer";
import { blockText, weekText, type Hold } from "@/lib/week-plan";

// DRAFT holds, for this dry run only. Taken from her profile's knee constraint
// and the current plan's own design notes. These belong in her sheet, where she
// can change them; they are here until that exists. Running came off this list
// on 2026-11-18, by her decision.
const DRAFT_HOLDS: Hold[] = [
  { label: "The stair stepper", pattern: "stair.?(stepper|master|climber|mill)", reason: "out while ordinary stair descent still feels shaky" },
  { label: "Loaded step-downs", pattern: "step.?downs?", reason: "out while ordinary stair descent still feels shaky" },
  { label: "Single-leg pressing", pattern: "single.?leg (leg )?press", reason: "the current plan keeps leg pressing on both legs for the left quad" },
  { label: "Overhead pressing", pattern: "overhead press|\\bohp\\b|shoulder press|military press", reason: "the current plan has no overhead pressing while the shoulder is a question" },
];

const [from, to] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? "")) {
  console.error("Usage: week-dry-run.ts <from YYYY-MM-DD> <to YYYY-MM-DD>");
  process.exit(1);
}

const started = Date.now();
const result = await writeWeek({ from, to, holds: DRAFT_HOLDS });
const seconds = Math.round((Date.now() - started) / 1000);

mkdirSync("private", { recursive: true });
const file = `private/week-dry-run-${from}.json`;
writeFileSync(
  file,
  JSON.stringify(
    {
      from,
      to,
      seconds,
      attempts: result.attempts,
      sentBack: result.sentBack,
      block: result.block,
      accepted: result.accepted,
      last: result.last,
      problems: result.problems,
      note: result.note,
      check: { ...result.ctx, library: undefined, block: undefined },
      lookups: result.run.lookups.map((l) => ({ name: l.name, input: l.name.startsWith("submit_") ? "(plan)" : l.input })),
      model: result.run.model,
      stops: result.run.stops,
    },
    null,
    2,
  ),
);

const plan = result.accepted ?? result.last;
console.log(
  `${seconds}s · block handed in ${result.attempts.block}×, days ${result.attempts.week}× · ${result.accepted ? "accepted" : "NOT accepted"} · ${result.run.lookups.length} tool calls · turns ended: ${result.run.stops.join(", ")} · saved ${file}\n`,
);
if (result.sentBack.length) console.log(`SENT BACK BY THE CHECK:\n${result.sentBack.join("\n")}\n`);
if (result.block) console.log(`${blockText(result.block)}\n`);
if (plan) console.log(weekText(plan));
if (result.problems.length) console.log(`\nSTILL WRONG:\n${result.problems.map((p) => `- ${p.message}`).join("\n")}`);
console.log(`\nCOACH: ${result.note}`);
