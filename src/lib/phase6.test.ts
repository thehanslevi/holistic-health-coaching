// Run: npm test
//
// Phase 6 — full-body A/B (Nov 10, 2026). Checks the prescription exactly as
// written: order, sets, reps, weight units, rest timers, optional labels,
// substitutions and progression rules; and that it can't disturb history.

import { test } from "node:test";
import assert from "node:assert/strict";
import { AB_SESSIONS, SESSIONS, restRange, tierLabel, type Session } from "./program.ts";
import { resolveProgram } from "./program-resolve.ts";
import { phase6Config, planConfigOf, planSessions } from "./plan.ts";
import { liftCall, repTop } from "./progress.ts";
import { decideNext } from "./decision.ts";
import { nextWorkout, weeklyFloor } from "./schedule.ts";
import { sessionView } from "./log-view.ts";
import { lastComparable, sessionPRs, sessionVolumeLb } from "./sets.ts";
import { logsToCSV } from "./export.ts";
import { weeklyVolume, sessionVolume } from "./analytics.ts";
import type { LogRow, SessionLogData, SetEntry, ExerciseRecord, SessionMode } from "./types.ts";

const A = AB_SESSIONS.A;
const B = AB_SESSIONS.B;
const lifts = (s: Session) => s.exercises.filter((e) => !["r1_warmup", "r1_tke"].includes(e.id));
const cfg = phase6Config();

// ─── The prescription as written ─────────────────────────────────────────────

test("Workout A: order, sets × reps, trial weights and units, rests, optional labels", () => {
  assert.deepEqual(A.exercises.slice(0, 2).map((e) => e.id), ["r1_warmup", "r1_tke"], "warm-up then left TKE first");
  const rows = lifts(A).map((e) => [e.name, e.sets, e.reps, e.target, e.rest, tierLabel(e.tier)]);
  assert.deepEqual(rows, [
    ["Bilateral Leg Press", 2, "8–10 reps", "155–175 lb", "2–3 min", "Essential"],
    ["Barbell Bench Press", 2, "6–8 reps", "65–70 lb total", "2–3 min", "Essential"],
    ["Barbell Romanian Deadlift", 2, "8 reps", "95–105 lb total", "2–3 min", "Essential"],
    ["Seated Machine Row", 2, "10–12 reps", "75–85 lb", "90–120 sec", "Essential"],
    ["Calf Raise", 2, "10–15 reps", "90–100 lb", "60–90 sec", "Optional"],
    ["Dead Bug", 1, "6–8 per side", "Bodyweight", "60–90 sec", "Optional"],
  ]);
  // Same lift ids as before, so history and bests stay attached.
  assert.deepEqual(lifts(A).map((e) => e.id), ["l1_leg_press", "u1_bench", "l2_rdl", "u1_row", "l1_calf_raise", "l2_dead_bug"]);
  assert.ok(lifts(A).slice(0, 4).every((e) => e.trial), "core weights are first-session trial ranges");
  assert.match(lifts(A)[0].note!, /recently logged 175/);
  assert.match(lifts(A)[4].note!, /previously used 120/);
  assert.equal(lifts(A)[5].side, "each");
});

test("Workout B: order, sets × reps, trial weights and units, rests, optional labels", () => {
  const rows = lifts(B).map((e) => [e.name, e.sets, e.reps, e.target, e.rest, tierLabel(e.tier)]);
  assert.deepEqual(rows, [
    ["Bilateral Leg Press", 2, "8–10 reps", "Repeat the load tolerated in A", "2–3 min", "Essential"],
    ["Neutral-Grip Dumbbell Bench Press", 2, "8–12 reps", "25 lb per hand", "90–120 sec", "Essential"],
    ["Neutral-Grip Lat Pulldown", 2, "8–12 reps", "70–80 lb", "90–120 sec", "Essential"],
    ["Leg Curl", 2, "10–12 reps", "55–60 lb", "90–120 sec", "Essential"],
    ["Hip Thrust", 2, "8–12 reps", "60 lb", "90–120 sec", "Optional"],
    ["Pallof Press", 1, "10 per side", "Light cable", "60–90 sec", "Optional"],
  ]);
  assert.deepEqual(lifts(B).map((e) => e.id), ["l1_leg_press", "r1_db_bench", "u2_lat_pull", "l1_leg_curl", "l2_hip_thrust", "l1_pallof"]);
  assert.equal(lifts(B)[1].loadBasis, "per_hand", "dumbbell weight is per hand");
  assert.equal(lifts(A)[1].loadBasis, "total", "barbell weight is total");
  assert.match(lifts(B)[4].note!, /October/);
});

test("warm-up and left TKE before both workouts; quad-set alternative only if comfortable", () => {
  for (const s of [A, B]) {
    const [warm, tke] = s.exercises;
    assert.equal(warm.reps, "5 min");
    assert.match(warm.name, /Bike or Flat Treadmill Walk/);
    assert.equal(tke.sets, 1);
    assert.equal(tke.side, "L");
    assert.equal(tke.holdSec, "2");
    assert.equal(tke.loadType, "band");
    assert.match(tke.note!, /both feet planted/);
    assert.deepEqual(tke.variants?.map((v) => [v.key, v.reps]), [
      ["band_tke", "1 × 10, left only, 2-sec hold"],
      ["quad_set", "6 × 5-sec holds"],
    ]);
    assert.match(tke.variants![1].note!, /Only if comfortable/);
    // One or two warm-up sets before the main lifts.
    for (const e of s.exercises.filter((x) => x.tier === "A" && x.trial !== undefined)) {
      assert.ok((e.warmupSets ?? 0) >= 1 && (e.warmupSets ?? 0) <= 2, `${e.name} warm-up sets`);
    }
  }
});

test("rest timers run to the low end of each prescribed range", () => {
  assert.deepEqual(restRange("2–3 min"), { min: 120, max: 180, label: "2–3 min" });
  assert.deepEqual(restRange("90–120 sec"), { min: 90, max: 120, label: "90–120 sec" });
  assert.deepEqual(restRange("60–90 sec"), { min: 60, max: 90, label: "60–90 sec" });
  assert.equal(restRange("—"), null);
});

test("substitutions and knee/shoulder modifications", () => {
  const pulldown = B.exercises.find((e) => e.id === "u2_lat_pull")!;
  assert.deepEqual(pulldown.alternatives?.map((a) => [a.id, a.name]), [["u1_row", "Seated Machine Row"]]);
  for (const id of ["u1_bench", "r1_db_bench"]) {
    const ex = [...A.exercises, ...B.exercises].find((e) => e.id === id)!;
    assert.ok(ex.skipReasons?.some((r) => /Shoulder/.test(r)), `${id} can be omitted for the shoulder`);
  }
  const lp = A.exercises.find((e) => e.id === "l1_leg_press")!;
  assert.ok(lp.skipReasons?.some((r) => /warm-up felt unreliable/i.test(r)));
  // No overhead pressing, no step-downs, no single-leg pressing anywhere in A/B.
  const names = [...A.exercises, ...B.exercises].map((e) => e.name).join(" | ");
  assert.doesNotMatch(names, /overhead|OHP|shoulder press|step-?down|split squat|single-?leg press/i);
});

test("plan rules: A → B, two a week, 48h apart, 45–60 min, core-only short, home fallback, stairs after both", () => {
  const c = planConfigOf(cfg);
  assert.deepEqual(c, cfg, "the config survives storage unchanged");
  assert.deepEqual(c.sequence, ["A", "B"]);
  assert.equal(c.schedule.strengthPerWeek, 2);
  assert.equal(c.schedule.minHoursBetween, 48);
  assert.deepEqual(c.schedule.targetMinutes, [45, 60]);
  assert.equal(c.shortCoreOnly, true);
  assert.equal(c.homeSession, "H1");
  assert.deepEqual(c.check.sessions, ["A", "B"]);
  assert.equal(c.progression.mode, "double");
  assert.deepEqual(planSessions(c), ["A", "B", "H1"], "the restart (R1/S1) is not part of it");
});

// ─── Logs ─────────────────────────────────────────────────────────────────────

let n = 0;
function log(date: string, key: "A" | "B" | "H1", sets: Record<string, SetEntry>, ex: Record<string, Partial<ExerciseRecord>> = {}, extra: Partial<SessionLogData> = {}): LogRow & { data: SessionLogData } {
  n++;
  return {
    id: `p6-${n}`,
    logged_at: date,
    kind: "session",
    session_key: key,
    created_at: `${date}T18:00:00Z`,
    data: {
      date,
      sessionKey: key,
      kneeStart: null,
      kneeEnd: null,
      bikeMin: 0,
      ptDone: false,
      exerciseTherapyDone: false,
      cooldownCount: 0,
      cooldownTotal: 0,
      notes: "",
      schemaVersion: 2,
      mode: "full" as SessionMode,
      sets,
      exercises: Object.fromEntries(Object.entries(ex).map(([id, r]) => [id, { name: id, ...r }])),
      ...extra,
    },
  } as LogRow & { data: SessionLogData };
}
const lp = (w: string, reps = "10") => ({ l1_leg_press_s0: { reps, weight: w }, l1_leg_press_s1: { reps, weight: w } });
const bench = (w: string, reps = "8") => ({ u1_bench_s0: { reps, weight: w }, u1_bench_s1: { reps, weight: w } });
const legPress = A.exercises.find((e) => e.id === "l1_leg_press")!;
const benchEx = A.exercises.find((e) => e.id === "u1_bench")!;

test("warm-up sets are logged apart and never count as working sets, volume or PRs", () => {
  const old = log("2026-09-08", "A", { l1_leg_press_s0: { reps: "10", weight: "150" } });
  const today = log("2026-11-12", "A", {
    l1_leg_press_w0: { reps: "8", weight: "90" },
    l1_leg_press_w1: { reps: "5", weight: "200" },
    ...lp("160"),
  });
  const v = sessionView(today.data).exercises.find((e) => e.id === "l1_leg_press")!;
  assert.equal(v.warmups.length, 2);
  assert.equal(v.sets.length, 2);
  assert.equal(sessionVolumeLb(today.data), 2 * 10 * 160);
  assert.equal(sessionVolume(today.data), 2 * 10 * 160);
  assert.equal(weeklyVolume([today])[0].value, 2 * 10 * 160);
  // A 200 lb warm-up single is not a PR over the old 150.
  assert.deepEqual(sessionPRs([old], today).map((p) => p.top), [160]);
  assert.deepEqual(lastComparable([today], { exerciseId: "l1_leg_press" }).sets.map((s) => s.entry.weight), ["160", "160"]);
  const csv = logsToCSV([today], resolveProgram(null));
  assert.equal((csv.match(/,warm-up,/g) ?? []).length, 2);
  assert.equal((csv.match(/,working,/g) ?? []).length, 2);
});

// ─── Progression ──────────────────────────────────────────────────────────────

const call = (logs: LogRow[], ex = legPress, today = "2026-11-20") => liftCall({ logs, exercise: ex, config: cfg, since: "2026-11-10", today });

test("top of range at 2–3 RIR across two exposures → smallest step up (confirmed later)", () => {
  const logs = [
    log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" }),
    log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 2 } }, { stairsNextAm: "steadier" }),
  ];
  const c = call(logs);
  assert.equal(c.change?.direction, "up");
  assert.equal(c.change?.toLb, 175, "leg press step is its smallest practical increment (10)");
  assert.equal(c.change?.toTarget, "175 lb");
  // Bench: barbell total; per-hand DB keeps "per hand".
  const b = call([log("2026-11-12", "A", bench("65"), { u1_bench: { rir: 3 } }), log("2026-11-15", "A", bench("65"), { u1_bench: { rir: 3 } })], benchEx);
  assert.equal(b.change?.toTarget, "70 lb total");
});

test("one exposure is not enough unless it was obviously easy", () => {
  assert.equal(call([log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" })]).change, null);
  const easy = call([log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 5 } }, { stairsNextAm: "same" })]);
  assert.equal(easy.change?.direction, "up");
});

test("missing responses stay missing and hold: RIR not recorded, stairs not answered", () => {
  const noRir = call([log("2026-11-12", "A", lp("165"), {}, { stairsNextAm: "same" }), log("2026-11-15", "B", lp("165"), {}, { stairsNextAm: "same" })]);
  assert.equal(noRir.change, null);
  assert.match(noRir.hold!, /weren't recorded/);
  const noStairs = call([
    log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" }),
    log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 3 } }),
  ]);
  assert.equal(noStairs.change, null);
  assert.match(noStairs.hold!, /stairs check after .* is missing/);
  // Upper body doesn't wait on the stairs answer.
  const up = call([log("2026-11-12", "A", bench("65"), { u1_bench: { rir: 3 } }), log("2026-11-15", "A", bench("65"), { u1_bench: { rir: 3 } })], benchEx);
  assert.equal(up.change?.direction, "up");
  // Shakier or didn't-use-stairs hold lower-body steps too.
  for (const st of ["shakier", "no_stairs"] as const) {
    const c = call([
      log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" }),
      log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: st }),
    ]);
    assert.equal(c.change, null, st);
  }
});

test("fewer than two clean reps left → one step down; worse symptoms hold a step up", () => {
  const down = call([log("2026-11-12", "A", lp("175", "9"), { l1_leg_press: { rir: 1 } }, { stairsNextAm: "same" })]);
  assert.equal(down.change?.direction, "down");
  assert.equal(down.change?.toLb, 165);
  const worse = call([
    log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same", symptomsNextAm: "none" }),
    log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same", symptomsNextAm: "mild" }),
  ]);
  assert.equal(worse.change, null);
  assert.match(worse.hold!, /symptoms were worse/);
});

test("short, home and other-setup sessions are not exposures; set counts never change", () => {
  const short = log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same", mode: "short" });
  const full = log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" });
  assert.equal(call([short, full]).change, null, "the short session didn't count as the first exposure");
  const otherMachine = log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3, equipment: "Hotel sled" } }, { stairsNextAm: "same" });
  assert.equal(call([otherMachine, full]).change, null, "a different machine isn't the same exposure");
  // Decision → one weight change; nothing else about the plan moves.
  const logs = [
    log("2026-11-12", "A", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" }),
    log("2026-11-15", "B", lp("165"), { l1_leg_press: { rir: 3 } }, { stairsNextAm: "same" }),
  ];
  const d = decideNext({ logs, full: A, config: cfg, since: "2026-11-10", today: "2026-11-17", next: A });
  assert.equal(d.verdict, "progress");
  assert.equal(d.change?.kind, "weight");
  assert.equal(d.change?.kind === "weight" && d.change.exerciseId, "l1_leg_press");
});

test("first time through: trial ranges, no invented change", () => {
  const d = decideNext({ logs: [], full: A, config: cfg, since: "2026-11-10", today: "2026-11-10", next: A });
  assert.equal(d.verdict, "repeat");
  assert.equal(d.change, null);
  assert.match(d.reason, /trial ranges/);
  assert.equal(repTop("6–8 per side"), 8);
});

// ─── Schedule ─────────────────────────────────────────────────────────────────

test("A → B → A, 48h apart; full, core-only and home each count once", () => {
  const program = resolveProgram(null);
  const a = log("2026-11-10", "A", lp("165"));
  const next = nextWorkout({ logs: [a], sessions: program, config: cfg, today: "2026-11-11", now: new Date("2026-11-11T09:00:00") });
  assert.equal(next.sessionKey, "B");
  assert.equal(next.date, "2026-11-12", "48 hours after Tuesday's session");
  const b = log("2026-11-12", "B", lp("165"));
  assert.equal(nextWorkout({ logs: [a, b], sessions: program, config: cfg, today: "2026-11-14" }).sessionKey, "A");
  const core = log("2026-11-14", "A", lp("165"), {}, { mode: "short" });
  const home = log("2026-11-15", "H1", { h1_wall_pushup_s0: { reps: "8" } }, {}, { mode: "home" });
  const f = weeklyFloor({ logs: [a, b, core, home], config: cfg, weekStart: "2026-11-09" });
  assert.deepEqual([f.done, f.full, f.short, f.home, f.target], [4, 2, 1, 1, 2]);
  // A core-only A doesn't advance the rotation: the next full workout is still A.
  assert.equal(nextWorkout({ logs: [a, b, core], sessions: program, config: cfg, today: "2026-11-16" }).sessionKey, "A");
});

test("activating A/B can't relabel or hide old sessions", () => {
  const oldL1 = log("2026-09-08", "A", {}, {}, {});
  oldL1.data.sessionKey = "L1";
  oldL1.data.schemaVersion = undefined;
  oldL1.data.sets = { l1_leg_press_s0: { reps: "12", weight: "210" }, l1_hip_thrust_s0: { reps: "12", weight: "95" } };
  oldL1.data.exercises = undefined;
  // A plan that renames L1 must not change how the September session reads.
  const edited = resolveProgram({ L1: { label: "Something else", subtitle: "", exercises: [], cooldown: [] } });
  const before = sessionView(oldL1.data);
  const after = sessionView(oldL1.data, edited);
  assert.equal(after.label, "Lower Strength");
  assert.deepEqual(after.exercises.map((e) => [e.name, e.sets.map((s) => s.text)]), before.exercises.map((e) => [e.name, e.sets.map((s) => s.text)]));
  assert.equal(SESSIONS.L1.label, "Lower Strength");
});

test("a stated total compares with old sets (bests carry over); per hand never does", () => {
  const old = log("2026-09-07", "A", { u1_bench_s0: { reps: "8", weight: "75" } });
  const now = log("2026-11-12", "A", bench("80"), { u1_bench: { loadBasis: "total", rir: 3 } });
  assert.deepEqual(sessionPRs([old], now).map((p) => [p.previous, p.top]), [[75, 80]]);
  assert.equal(lastComparable([old], { exerciseId: "u1_bench", loadBasis: "total" }).sets.length, 1);
  assert.equal(lastComparable([old], { exerciseId: "u1_bench", loadBasis: "per_hand" }).sets.length, 0);
});
