// Put the four rotating workouts (A–D) into her plan, no model (2026-11-23).
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/apply-workouts.ts [--write]
//
// Without --write it prints the four workouts as they'd be today and what each
// planned strength session from today on would become, and stores nothing.
// With --write the change goes in as a rewrite (red pen, "put it back").

import { todayISO } from "@/lib/day";
import { activeBlock, applyRewrite, beginRewrite, sessionOf } from "@/lib/plan-store";
import { workoutKeyOf } from "@/lib/plan-view";
import { supabase } from "@/lib/supabase";
import { WORKOUT_KEYS, nextWorkout } from "@/lib/workouts";
import { workoutMaker } from "@/lib/workouts-store";
import type { PlannedDay } from "@/lib/week-plan";

const write = process.argv.includes("--write");
const today = todayISO();
const block = await activeBlock();
if (!block) throw new Error("No active block.");
const db = supabase();
const res = await db.from("hrl_plan_sessions").select("*").eq("block_id", block.id).neq("status", "replaced").order("date").order("slot");
if (res.error) throw new Error(res.error.message);
const sessions = res.data.map(sessionOf);
const make = await workoutMaker(block, sessions, today);

for (const key of WORKOUT_KEYS) {
  const w = make(key, today);
  console.log(`\n${w.title}`);
  for (const l of w.lifts ?? []) console.log(`  ${l.core ? "■" : " "} ${l.name.padEnd(46)} ${l.sets}×${l.reps.padEnd(16)} ${l.target}${l.why ? `   (${l.why})` : ""}`);
}

// The last workout she did, by name; the order runs from there.
const logs = await db.from("hrl_logs").select("logged_at, session_key, label:data->>sessionLabel").eq("kind", "session").lte("logged_at", today).order("logged_at", { ascending: false }).limit(20);
if (logs.error) throw new Error(logs.error.message);
const last = logs.data.map((r) => ({ key: workoutKeyOf(String(r.label ?? "")) ?? String(r.session_key ?? ""), date: String(r.logged_at).slice(0, 10) })).find((r) => (WORKOUT_KEYS as readonly string[]).includes(r.key));
console.log(`\nLast workout: ${last ? `${last.key} on ${last.date}` : "none"}`);

let key = last?.key ?? "D";
const upcoming = sessions.filter((s) => s.status === "planned" && s.date >= today);
const days: PlannedDay[] = upcoming.map((s) => {
  const { id: _i, slot: _s, status: _st, logId: _l, rewriteId: _r, replacedBy: _b, ...day } = s;
  if (s.discipline !== "strength" || !workoutKeyOf(s.title)) return day;
  key = nextWorkout(key);
  const w = make(key, s.date);
  const why = `Four workouts now, in turn: ${key} is next.`;
  console.log(`${s.date}: ${s.title} → ${w.title}`);
  return { ...day, title: w.title, lifts: w.lifts, purpose: why, changeWhy: why };
});

if (!write) {
  console.log("\nDry run: nothing stored. Add --write to put these in her plan.");
  process.exit(0);
}
const to = upcoming.reduce((m, s) => (s.date > m ? s.date : m), today);
const id = await beginRewrite({ trigger: "her_change", ref: "four workouts", from: today, to });
if (!id) throw new Error("Another plan change is running; try again in a few minutes.");
const changes = await applyRewrite(id, { days, changes: [], note: "Four strength workouts now, A to D in turn, each with the leg press and a different lift for every other job. They shift every two weeks, sooner for a lift that stalls." }, { seconds: 0, model: "none (four workouts)" });
console.log(`Stored: ${changes.length} change(s).`);
