// Have the coach write a plan against her real data, and save nothing.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/week-dry-run.ts 2026-11-18 2026-11-29 --spend [--effort high]
//
// Costs real money on the app's API key. Needs --spend, runs one at a time,
// and stops at 70% of the month's budget (scripts/lib/spend-guard.ts).
// Effort defaults to medium.
//
// Reads from the live database (logs, plan, profile, health). Writes one file,
// private/week-dry-run-<from>.json, which is gitignored. Nothing goes to the
// database and nothing reaches the app.

import { mkdirSync, writeFileSync } from "node:fs";
import { SHEET_HOLDS, writeWeek } from "@/lib/week-writer";
import { blockText, weekText } from "@/lib/week-plan";
import { guardSpend } from "./lib/spend-guard";

// Her sheet's holds live with the week writer (src/lib/week-writer.ts), so the
// app's rewrites plan around the same list.

const [from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const effortArg = process.argv[process.argv.indexOf("--effort") + 1];
const effort = process.argv.includes("--effort") && ["low", "medium", "high"].includes(effortArg) ? (effortArg as "low" | "medium" | "high") : "medium";
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? "")) {
  console.error("Usage: week-dry-run.ts <from YYYY-MM-DD> <to YYYY-MM-DD>");
  process.exit(1);
}

const release = await guardSpend("The week dry run");
const started = Date.now();
const result = await writeWeek({ from, to, holds: SHEET_HOLDS, effort }).finally(release);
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
