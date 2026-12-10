// The block from Monday Dec 14, 2026, drafted by hand from her PT plan and her
// December (src/lib/pt-block.ts), checked against her record with the same
// checks the coach's plans pass. No model, no spend. Stores nothing: it writes
// private/pt-block-<monday>.json, which scripts/save-plan.ts stores at her go.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/draft-pt-block.ts
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/save-plan.ts private/pt-block-2026-12-14.json [--write]
//
// Run scripts/apply-pt-plan.ts --write first: the week check reads her week's
// settings (no runs, 3 strength sessions), which that script sets.

import { mkdirSync, writeFileSync } from "node:fs";
import { todayISO } from "@/lib/day";
import { activeBlock, sessionOf } from "@/lib/plan-store";
import { workoutKeyOf, type PlanBlock } from "@/lib/plan-view";
import { ptBlock, ptWeek } from "@/lib/pt-block";
import { supabase } from "@/lib/supabase";
import { addDaysISO, blockText, checkBlock, checkWeek, mondayOfISO, problemsText, weekText } from "@/lib/week-plan";
import { SHEET_HOLDS, loadCheckContext } from "@/lib/week-writer";
import { WORKOUT_KEYS, nextWorkout } from "@/lib/workouts";
import { workoutMaker } from "@/lib/workouts-store";

const today = todayISO();
const from = process.argv[2] ?? (mondayOfISO(today) === today ? today : addDaysISO(mondayOfISO(today), 7));
const to = addDaysISO(from, 6);
const ctx = await loadCheckContext({ from, to, holds: SHEET_HOLDS });

// The rotation picks up after the last strength session the current block has
// (planned or done), else her last logged workout.
const current = await activeBlock();
let last: string | null = null;
if (current) {
  const res = await supabase().from("hrl_plan_sessions").select("*").eq("block_id", current.id).neq("status", "replaced").lt("date", from).order("date").order("slot");
  if (res.error) throw new Error(res.error.message);
  last = res.data.map(sessionOf).filter((s) => s.discipline === "strength").map((s) => workoutKeyOf(s.title)).filter((k): k is string => !!k && (WORKOUT_KEYS as readonly string[]).includes(k)).pop() ?? null;
}
if (!last) {
  const res = await supabase().from("hrl_logs").select("data").eq("kind", "session").order("logged_at", { ascending: false }).limit(10);
  if (res.error) throw new Error(res.error.message);
  last = res.data.map((r) => String((r.data as { sessionKey?: string }).sessionKey ?? "")).find((k) => (WORKOUT_KEYS as readonly string[]).includes(k)) ?? "D";
}
const firstWorkout = nextWorkout(last);

const block = ptBlock({ startsOn: ctx.blockStart, library: ctx.library, stairsOk: ctx.stairsOk, today });
const make = await workoutMaker({ ...block, id: "draft", status: "active" } satisfies PlanBlock, [], today);
const week = ptWeek({ from, firstWorkout, make });

const blockProblems = checkBlock(block, ctx);
ctx.block = block;
const weekProblems = checkWeek(week, ctx);

console.log(blockText(block));
console.log(`\n${weekText(week)}`);
console.log(`\nRotation: the last workout before ${from} was ${last}, so this week starts with ${firstWorkout}.`);

mkdirSync("private", { recursive: true });
const file = `private/pt-block-${from}.json`;
const ok = !blockProblems.length && !weekProblems.length;
writeFileSync(file, JSON.stringify({ from, to, seconds: 0, model: "none (Claude's hand draft from her PT plan)", block, accepted: ok ? week : null, problems: [...blockProblems, ...weekProblems] }, null, 2));
if (!ok) {
  console.log(`\nThe check sent it back; nothing to store:\n${problemsText([...blockProblems, ...weekProblems])}`);
  process.exit(1);
}
console.log(`\nPasses the plan check. Saved ${file}. To store it: scripts/save-plan.ts ${file} (dry run), then add --write.`);
