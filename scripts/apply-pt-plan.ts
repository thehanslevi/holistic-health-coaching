// Put her PT plan (2026-12-10) and her December priorities into the live
// plan. No model, no spend.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/apply-pt-plan.ts [--write]
//
// Without --write it prints every change and stores nothing. With --write, at
// Hannah's go:
//   1. The active plan's week, schedule and notes. Recorded in
//      hrl_program_changes with the config before, like an edit in the plan
//      editor.
//   2. Her profile: the knee, ankle and weekly-structure lines rewritten, a
//      shoulder line and her December added.
//   3. The rest of the current block (Dec 11–13) as one rewrite, so the red
//      pen shows each change and "put it back" undoes it: no runs, Full Body C
//      rebuilt around the PT lifts, Sunday rest.
// What it replaces is saved first to private/ (gitignored).
//
// The block ends Dec 13. The next one is a separate decision (her call): the
// block designer (a model run, --spend) or a block drafted by hand.

import { mkdirSync, writeFileSync } from "node:fs";
import { todayISO } from "@/lib/day";
import { planConfigOf, type PlanConfig } from "@/lib/plan";
import { activeBlock, applyRewrite, beginRewrite, sessionOf } from "@/lib/plan-store";
import { workoutKeyOf } from "@/lib/plan-view";
import { savePlan } from "@/lib/program-server";
import { supabase } from "@/lib/supabase";
import { addDaysISO, type PlannedDay } from "@/lib/week-plan";
import { workoutMaker } from "@/lib/workouts-store";

const write = process.argv.includes("--write");
const today = todayISO();
const db = supabase();

// ─── 1. The plan: her week, schedule and notes ───────────────────────────────

const NOTES = [
  "Her PT plan (2026-12-10) leads: rebuild the left quadriceps, improve right-foot stability without aggravating the swollen ankle, and strengthen the shoulders below the painful overhead range. Daily exercises are kept apart from heavier strengthening that needs recovery time.",
  "Daily routine, every day, 10–15 min (her Daily PT checklist on Today): quad sets, banded terminal knee extensions, seated short-foot exercise, toe yoga, unloaded ankle pumps, table slides, external rotation isometrics, seated thoracic extensions. Keep movements comfortable rather than forcing range or resistance. Offered, never policed.",
  "The gym three times a week on nonconsecutive days (Monday, Wednesday and Friday in her PT plan), at least 48 hours apart (start to start): a short swim, lifting, sauna (her December priorities). The four workouts (Full Body A–D) take turns, each led by her PT plan's gym additions: left single-leg knee extension, left single-leg leg press, seated hamstring curl, seated hip-abduction machine, seated row, side-lying shoulder external rotation, supine serratus punches. If she lifts only twice in a week, those two days stand; no third workout is added to catch up.",
  "The left single-leg knee extension is the priority lift: start with manageable resistance, lower slowly for about three seconds, and progress when she can complete the top end of the repetition range with good control.",
  "Straight sets, not a circuit, with each lift's own rest. Never shorten rest to fit the time; offer the core version (the PT lifts) instead.",
  "Start around three clean reps in reserve. Every weight is a first-session trial range: after warm-up sets, 5+ clean reps left and comfortable → small increase; fewer than 2 left → reduce.",
  "Planned and completed weights stay distinct. A machine weight never transfers to different equipment without recalibrating. Barbell weights are total; dumbbell weights are per hand.",
  "Working-set counts stay as written for the first two weeks. Progress a lift by the smallest practical weight step only after the top of its rep range at ~2–3 reps in reserve across two exposures, with no worse symptoms — and for lower-body lifts, a same or steadier next-morning stairs answer. She confirms every change. No training to failure, no automatic extra sets.",
  "If even a light leg-press warm-up feels unreliable, she skips it and records why.",
  "No loaded step-downs, and no stair stepper, while ordinary stair descent still feels shaky. Single-leg pressing is the left leg only.",
  "The shoulders train below their painful overhead range: no overhead pressing, and no pulldowns or pull-ups in the rotation for now. Press in comfortable ranges; pressing may be omitted if grip and range changes don't make it comfortable.",
  "Right ankle, until it is assessed (January 2027): posterior tibial tendinopathy is not a confirmed diagnosis. Do not use exercise to push through pain directly over the ankle bone. On hold: single-leg standing calf raises, heavy seated calf raises, jumping, running, stair-stepper workouts, and aggressive resisted ankle inversion. If symptoms stay settled, a gentle seated inward-press isometric (5 × 10 seconds, very low effort); later, once walking is comfortable and seated loading causes no pain or next-day flare, 1–2 sets of 8 unweighted seated heel raises.",
  "Aerobic work while running is on hold: the short swims at the gym, optional pain-free stationary bike or cycling (Tuesday, Saturday), walking, and dance once a week. Stretch or yoga daily; Thursday is comfortable mobility.",
  "Sunday is rest (Sabbath): a gentle daily routine or recovery day.",
  "December: Make and close Dec 14–23 in New York; away about Dec 24 to Jan 3, so plan what travel allows and ask her. January is festival season: protect bedtime.",
  "H1 (home fallback) counts once toward the week's strength sessions and never advances progression.",
];

const phaseRes = await db.from("hrl_phases").select("id, name, focus, program_snapshot, config, phase_number").eq("status", "active").single();
if (phaseRes.error) throw new Error(phaseRes.error.message);
const phase = phaseRes.data;
const beforeConfig = planConfigOf(phase.config, phase.phase_number as number | null);
const config: PlanConfig = {
  ...beforeConfig,
  notes: NOTES,
  week: {
    ...(beforeConfig.week ?? { countsAs: { strength: [], rideOrSwim: [], onTop: [] } }),
    runs: 0,
    // One pain-free ride, or dance in its place (her countsAs); no long ride.
    bike: 1,
    longBikeMin: 0,
    // A short swim with each gym visit.
    swim: [2, 3],
    restDays: 1,
    hours: [4, 7],
  },
  schedule: {
    ...beforeConfig.schedule,
    strengthPerWeek: 3,
    minHoursBetween: 48,
    preferredDays: [0, 2, 4], // Mon, Wed, Fri (0 = Mon … 6 = Sun)
    targetMinutes: [30, 45],
  },
};
const rationale = "Her PT plan (2026-12-10) and December priorities: running on hold until the right ankle is assessed, the PT lifts lead, a short swim with each gym visit, Sunday rest.";
const planResult = await savePlan(
  phase.id as string,
  { name: phase.name as string, focus: (phase.focus as string | null) ?? null, sessions: phase.program_snapshot, config },
  { dryRun: true, rationale },
);
if (!planResult.ok) throw new Error(planResult.error);
console.log(`\n1. Plan "${phase.name}": ${planResult.changes.length} change(s)`);
for (const c of planResult.changes) console.log(`   ${c}`);

// ─── 2. Her profile ──────────────────────────────────────────────────────────

const PROFILE_EDITS: { id: string; text: string }[] = [
  {
    id: "a262aa3f-5a4c-4eb7-b7e5-0f5abae5abdd",
    text: "Left knee / quad: rebuilding the left quadriceps comes first (her PT plan, 2026-12-10): the left single-leg knee extension leads, with the left single-leg leg press beside it. Stop any exercise that causes knee pain or makes the leg feel less reliable. Keep the stair stepper and loaded lateral step-downs out while ordinary stair descent still feels shaky.",
  },
  {
    id: "5fc01001-0aac-4c73-ac31-d4cf7546bc78",
    text: "Right ankle: recurring, fluid-like swelling and tenderness directly over the ankle bone, to be assessed in January 2027. Posterior tibial tendinopathy is not a confirmed diagnosis (her PT plan, 2026-12-10). Until the exam: seated, low-load foot work only; no running, jumping, stair stepper, standing or heavy calf raises, or resisted inversion. Related to the left knee and to her very flat feet (her words, Nov 18, 2026).",
  },
  {
    id: "3cd5a2f7-3127-41de-8f0d-fba6bacf657f",
    text: "Her week (from Dec 14, 2026; her PT plan and December priorities): the daily PT routine every day; the gym 3 times a week on nonconsecutive days (Mon, Wed, Fri): a short swim, lifting, sauna; optional pain-free stationary bike or cycling (Tue, Sat); dance once a week; stretch or yoga daily; Sunday rest (Sabbath). Running is on hold until the right ankle is assessed.",
  },
];
const PROFILE_NEW: { kind: "constraint" | "priority"; text: string }[] = [
  {
    kind: "constraint",
    text: "Both shoulders: train below the painful overhead range (her PT plan, 2026-12-10). No overhead pressing; stop before the familiar pain at the very top of the shoulders.",
  },
  {
    kind: "priority",
    text: "December 2026 (her Daily practice page): Land Dec 8–13; Make and close Dec 14–23 in New York; away about Dec 24 to Jan 3. By Dec 31: the gym 3 times a week (a short swim, lifting, sauna), stretch or yoga daily, dance once a week. January is festival season: protect bedtime.",
  },
];
const profRes = await db.from("hrl_profile").select("*").in("id", PROFILE_EDITS.map((e) => e.id));
if (profRes.error) throw new Error(profRes.error.message);
const profileBefore = profRes.data;
const existing = await db.from("hrl_profile").select("text").eq("status", "active");
if (existing.error) throw new Error(existing.error.message);
const newRows = PROFILE_NEW.filter((n) => !existing.data.some((r) => r.text === n.text));
console.log(`\n2. Profile: ${PROFILE_EDITS.length} rewritten, ${newRows.length} added`);
for (const e of PROFILE_EDITS) {
  const row = profileBefore.find((r) => r.id === e.id);
  if (!row) throw new Error(`Profile line ${e.id} is gone; nothing changed.`);
  console.log(`   ${row.kind}: ${row.text}\n     → ${e.text}`);
}
for (const n of newRows) console.log(`   + ${n.kind}: ${n.text}`);

// ─── 3. The rest of the current block (Dec 11–13) ────────────────────────────

const block = await activeBlock();
const blockEnd = block ? addDaysISO(block.startsOn, block.weeks * 7 - 1) : null;
const from = today > "2026-12-11" ? today : "2026-12-11";
const to = blockEnd && blockEnd < "2026-12-13" ? blockEnd : "2026-12-13";
let days: PlannedDay[] = [];
let sessionsBefore: unknown[] = [];
if (block && from <= to) {
  const res = await db.from("hrl_plan_sessions").select("*").eq("block_id", block.id).neq("status", "replaced").order("date").order("slot");
  if (res.error) throw new Error(res.error.message);
  const all = res.data.map(sessionOf);
  const range = all.filter((s) => s.date >= from && s.date <= to);
  sessionsBefore = res.data.filter((r) => r.date >= from && r.date <= to);
  const make = await workoutMaker(block, all, today);
  const held = "Running is on hold until your right ankle is assessed (your PT plan, Dec 10).";
  days = range.flatMap((s): PlannedDay[] => {
    const { id: _i, slot: _s, status: _st, logId: _l, rewriteId: _r, replacedBy: _b, ...day } = s;
    if (s.status !== "planned") return [day];
    if (s.date === "2026-12-11" && s.discipline === "run")
      return [{ date: s.date, discipline: "activity", title: "Park walk", activity: "Walk", key: false, minutes: null, purpose: "Your park walk at 7:30, from your calendar.", changeWhy: held }];
    const workout = s.discipline === "strength" ? workoutKeyOf(s.title) : null;
    if (workout) {
      // The same workout in the rotation (the plan keeps that order), rebuilt.
      const w = make(workout, s.date);
      const why = "Rebuilt around your PT plan's gym additions, the left single-leg knee extension first. Banded inversion is on hold until your right ankle is assessed.";
      return [{ ...w, key: s.key, purpose: "The next workout, led by your PT plan's lifts.", changeWhy: why }];
    }
    if (s.date === "2026-12-13") {
      // Sunday: one rest day in place of the run and the ride.
      return s.slot === Math.min(...range.filter((x) => x.date === s.date).map((x) => x.slot))
        ? [{ date: s.date, discipline: "rest", title: "Rest", key: false, minutes: null, purpose: "Gentle daily routine or recovery day.", changeWhy: `Sunday is your rest day. ${held}` }]
        : [];
    }
    return [day];
  });
  console.log(`\n3. Plan ${from} to ${to} (block "${block.name}", ends ${blockEnd})`);
  for (const s of range) console.log(`   ${s.date} ${s.slot} ${s.status.padEnd(8)} ${s.discipline.padEnd(9)} ${s.title}${s.minutes ? ` ${s.minutes} min` : ""}`);
  console.log("   becomes");
  for (const d of days) {
    console.log(`   ${d.date}   ${d.discipline.padEnd(18)} ${d.title}${d.minutes ? ` ${d.minutes} min` : ""}${d.changeWhy ? `  (${d.changeWhy})` : ""}`);
    for (const l of d.lifts ?? []) console.log(`        ${l.core ? "■" : " "} ${l.name.padEnd(42)} ${l.sets}×${l.reps.padEnd(12)} ${l.target}`);
  }
} else {
  console.log("\n3. Plan: no planned days left in the current block; nothing to rewrite.");
}

if (!write) {
  console.log("\nDry run: nothing stored. Add --write to apply.");
  process.exit(0);
}

// ─── Write, after saving what it replaces ────────────────────────────────────

mkdirSync("private", { recursive: true });
const backup = `private/pt-plan-before-${today}-${Date.now()}.json`;
writeFileSync(backup, JSON.stringify({ phaseId: phase.id, config: phase.config, profile: profileBefore, sessions: sessionsBefore }, null, 2));
console.log(`\nSaved what it replaces to ${backup}.`);

const saved = await savePlan(
  phase.id as string,
  { name: phase.name as string, focus: (phase.focus as string | null) ?? null, sessions: phase.program_snapshot, config },
  { rationale },
);
if (!saved.ok) throw new Error(saved.error);
console.log(`1. Plan: ${saved.changes.length} change(s) stored.`);

const now = new Date().toISOString();
for (const e of PROFILE_EDITS) {
  const up = await db.from("hrl_profile").update({ text: e.text, updated_at: now }).eq("id", e.id);
  if (up.error) throw new Error(up.error.message);
}
if (newRows.length) {
  const ins = await db.from("hrl_profile").insert(newRows.map((n) => ({ kind: n.kind, text: n.text, status: "active" })));
  if (ins.error) throw new Error(ins.error.message);
}
console.log(`2. Profile: ${PROFILE_EDITS.length} rewritten, ${newRows.length} added.`);

if (days.length) {
  const id = await beginRewrite({ trigger: "her_change", ref: "PT plan", from, to });
  if (!id) throw new Error("Another plan change is running; the plan and profile are stored. Run again in a few minutes for the days.");
  const changes = await applyRewrite(id, { days, changes: [], note: "Your PT plan (Dec 10): no runs while the right ankle waits on its exam, Full Body C rebuilt around the PT lifts, and Sunday as rest." }, { seconds: 0, model: "none (PT plan)" });
  console.log(`3. Plan days: ${changes.length} change(s) stored.`);
}
