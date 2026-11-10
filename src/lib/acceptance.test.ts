// Run: npm test
//
// The six checks the Nov 2026 brief asked for, against the real modules:
//   1. an old workout survives a plan change
//   2. a fallback (short / home) session counts exactly once
//   3. a missing next-morning check never triggers progression
//   4. unlike sets aren't compared (no cross-machine PRs)
//   5. the coach summary matches the logs
//   6. importing the same file twice leaves the workout count unchanged

import { test } from "node:test";
import assert from "node:assert/strict";
import { SESSIONS } from "./program.ts";
import { resolveProgram, type ProgramSessions } from "./program-resolve.ts";
import { sessionView } from "./log-view.ts";
import { formatLogAsText } from "./format.ts";
import { logsToCSV } from "./export.ts";
import { applyLadderStep, defaultPlanConfig, diffPlan, planConfigOf } from "./plan.ts";
import { decideNext } from "./decision.ts";
import { pendingStairChecks, gymSessions } from "./restart.ts";
import { nextWorkout, weeklyFloor, type ScheduleMove } from "./schedule.ts";
import { compareKey, lastComparable, sessionPRs, sessionVolumeLb } from "./sets.ts";
import { coachSummary, weekReview } from "./weekly.ts";
import { executeImport, parseUpload, planImport, type ExistingLog, type ExistingWorkout, type ImportSink } from "./hae-import.ts";
import type { LogRow, SessionLogData, SessionMode, SetEntry } from "./types.ts";

const program = resolveProgram(null);
let seq = 0;
function session(
  date: string,
  key: string,
  sets: Record<string, SetEntry>,
  extra: Partial<SessionLogData> = {},
  createdHour = 18,
): LogRow & { data: SessionLogData } {
  seq++;
  const data: SessionLogData = {
    date,
    sessionKey: key,
    kneeStart: null,
    kneeEnd: null,
    bikeMin: 0,
    ptDone: false,
    exerciseTherapyDone: false,
    sets,
    cooldownCount: 0,
    cooldownTotal: 1,
    notes: "",
    schemaVersion: 2,
    durationMin: 35,
    ...extra,
  };
  return {
    id: `s${seq}`,
    logged_at: date,
    kind: "session",
    session_key: key,
    data,
    created_at: `${date}T${String(createdHour).padStart(2, "0")}:00:00Z`,
  } as LogRow & { data: SessionLogData };
}
const r1 = (date: string, stairs?: SessionLogData["stairsNextAm"], extra: Partial<SessionLogData> = {}) =>
  session(date, "R1", { u1_row_s0: { reps: "10", weight: "60" }, r1_glute_bridge_s0: { reps: "10" } }, { mode: "full", stairsNextAm: stairs ?? null, ...extra });

// ─── 1 ────────────────────────────────────────────────────────────────────────

test("1. an old workout survives a plan change", () => {
  const old = session(
    "2026-11-11",
    "R1",
    {
      r1_tke_s0: { side: "L", reps: "10", holdSec: "2", band: "Lightest loop" },
      r1_db_bench_s0: { reps: "10", weight: "20" },
      r1_db_bench_s1: { reps: "9", weight: "20" },
      u1_row_s0: { reps: "10", weight: "60" },
      u1_row_s1: { reps: "10", weight: "60" },
      l1_leg_curl_s0: { reps: "10", weight: "40" },
    },
    {
      mode: "full",
      planName: "Strength Restart",
      sessionLabel: "Strength Restart",
      notes: "left knee fine on the TKE",
      exercises: {
        r1_db_bench: { name: "Dumbbell Bench Press (neutral grip)", position: 2, loadBasis: "per_hand", planned: { sets: 2, reps: "8–10 reps", target: "20–25 lb per hand" } },
        u1_row: { name: "Seated Machine Row", position: 3, planned: { sets: 2, reps: "8–10 reps", target: "60–70 lbs" } },
      },
    },
  );
  const snapshot = (p: ProgramSessions) => ({
    view: sessionView(old.data, p).exercises.map((e) => [e.id, e.name, e.sets.map((s) => s.text)]),
    text: formatLogAsText(old, p),
    csv: logsToCSV([old], p),
  });
  const before = snapshot(program);

  // A plan edit: cut the row to 1 set, rename the bench, retire the leg curl,
  // apply a ladder step — then switch to a different plan entirely.
  const edited = resolveProgram(null);
  edited.R1 = {
    ...edited.R1,
    label: "Restart v2",
    exercises: edited.R1.exercises
      .filter((e) => e.id !== "l1_leg_curl")
      .map((e) => (e.id === "u1_row" ? { ...e, sets: 1 } : e.id === "r1_db_bench" ? { ...e, name: "DB Bench (renamed)" } : e)),
  };
  const step = defaultPlanConfig().progression.ladder[0];
  edited.R1 = applyLadderStep(step, edited.R1, "r1_sit_to_stand")!;
  const diff = diffPlan(
    { name: "Restart", focus: null, sessions: program, config: defaultPlanConfig() },
    { name: "Restart", focus: null, sessions: edited, config: planConfigOf({ schedule: { strengthPerWeek: 3 } }) },
  );
  assert.ok(diff.some((l) => /removed Leg Curl/.test(l)), diff.join("\n"));
  assert.ok(diff.some((l) => /Weekly floor: 2 → 3/.test(l)));

  const after = snapshot(edited);
  assert.deepEqual(after.view, before.view);
  assert.equal(after.csv, before.csv);
  // The text header may show the session's own label; the sets must not move.
  assert.equal(after.text.replace(/^SESSION LOG.*\n/, ""), before.text.replace(/^SESSION LOG.*\n/, ""));
  assert.match(after.text, /Leg Curl/);
  assert.match(after.text, /L · 10 reps · 2-sec hold · Lightest loop band/);
  assert.match(after.text, /10 reps × 20 lb\/hand/);
  assert.equal((after.text.match(/Set \d/g) ?? []).length, 6);
});

// ─── 2 ────────────────────────────────────────────────────────────────────────

test("2. a short or home session counts exactly once and never inflates volume or progression", () => {
  const week = "2026-11-09";
  const full = r1("2026-11-10", "same");
  const home = session("2026-11-12", "H1", { h1_wall_pushup_s0: { reps: "8" }, h1_backpack_row_s0: { side: "L", reps: "10", weight: "5" } }, { mode: "home" });
  const short = session("2026-11-14", "S1", { u1_row_s0: { reps: "10", weight: "60" } }, { mode: "short" });
  const logs = [full, home, short, home]; // the same home log twice in the cache
  const floor = weeklyFloor({
    logs,
    weekStart: week,
    // The Watch also recorded the home session: same day, so it's not a second one.
    watchStrength: [{ key: "hk-123", date: "2026-11-12" }],
  });
  assert.equal(floor.done, 3);
  assert.equal(floor.home, 1);
  assert.equal(floor.short, 1);
  assert.equal(floor.full, 1);
  assert.equal(floor.watchOnly, 0);
  assert.equal(floor.target, 2);
  // Progression sees only the full session.
  assert.deepEqual(gymSessions(logs, "2026-11-09").map((s) => s.id), [full.id]);
  // Short/home add no PRs.
  assert.deepEqual(sessionPRs([full], short), []);
  // Volume: per hand doubled on full sessions; fallbacks reported apart.
  assert.equal(sessionVolumeLb(full.data), 600);
});

test("2b. moving a workout leaves one next workout and no make-up", () => {
  const last = r1("2026-11-10", "same");
  const moves: ScheduleMove[] = [
    { id: "m1", created_at: "2026-11-11T12:00:00Z", plan_id: "p", session_key: "R1", from_date: "2026-11-12", to_date: "2026-11-13" },
    { id: "m2", created_at: "2026-11-11T13:00:00Z", plan_id: "p", session_key: "R1", from_date: "2026-11-13", to_date: "2026-11-14" },
  ];
  const n = nextWorkout({ logs: [last], sessions: program, moves, today: "2026-11-11" });
  assert.equal(n.date, "2026-11-14");
  assert.equal(n.why, "moved");
  // Moving into next week doesn't raise that week's target, or carry a debt.
  const nextWeek = weeklyFloor({ logs: [last], weekStart: "2026-11-16" });
  assert.equal(nextWeek.target, 2);
  // A session logged after the move clears it: the next one follows spacing.
  const done = r1("2026-11-14", null);
  const after = nextWorkout({ logs: [last, { ...done, created_at: "2026-11-14T18:00:00Z" }], sessions: program, moves, today: "2026-11-15" });
  assert.notEqual(after.why, "moved");
});

// ─── 3 ────────────────────────────────────────────────────────────────────────

test("3. a missing check never triggers progression, and blanks stay distinct", () => {
  const logs = [r1("2026-11-02", "same"), r1("2026-11-04", "steadier"), r1("2026-11-06", "same"), r1("2026-11-09", null)];
  const d = decideNext({ logs, full: SESSIONS.R1, today: "2026-11-10", since: "2026-11-01" });
  assert.equal(d.verdict, "hold");
  assert.equal(d.change, null);
  assert.equal(d.missing?.date, "2026-11-09");
  assert.match(d.reason, /missing/);
  assert.deepEqual(pendingStairChecks(logs, "2026-11-10").map((p) => p.date), ["2026-11-09", "2026-11-06"].filter((x) => x === "2026-11-09"));

  // Same history with the check answered: the earned step is offered (one).
  const answered = [...logs.slice(0, 3), r1("2026-11-09", "same")];
  const p = decideNext({ logs: answered, full: SESSIONS.R1, today: "2026-11-10", since: "2026-11-01" });
  assert.equal(p.verdict, "progress");
  assert.equal(p.change?.kind, "ladder");

  // "Didn't use stairs" is an answer but not evidence → repeat, not hold.
  const nostairs = decideNext({ logs: [...logs.slice(0, 3), r1("2026-11-09", "no_stairs")], full: SESSIONS.R1, today: "2026-11-10", since: "2026-11-01" });
  assert.equal(nostairs.verdict, "repeat");
  // More than mild symptoms block a step even with good stairs.
  const sym = decideNext({ logs: [...logs.slice(0, 3), r1("2026-11-09", "same", { symptomsNextAm: "more" })], full: SESSIONS.R1, today: "2026-11-10", since: "2026-11-01" });
  assert.equal(sym.verdict, "repeat");
  // Shakier → reduce, undoing the last step when there is one.
  const shaky = decideNext({
    logs: [...logs.slice(0, 3), r1("2026-11-09", "shakier")],
    full: SESSIONS.R1,
    today: "2026-11-10",
    since: "2026-11-01",
    lastLadderChange: { id: "chg1", summary: "Added sit-to-stand" },
  });
  assert.equal(shaky.verdict, "reduce");
  assert.equal(shaky.change?.kind, "undo");
  // A short session doesn't count as the comparable session.
  const withShort = [...answered, session("2026-11-10", "R1", { u1_row_s0: { reps: "8", weight: "60" } }, { mode: "short" as SessionMode })];
  assert.equal(decideNext({ logs: withShort, full: SESSIONS.R1, today: "2026-11-11", since: "2026-11-01" }).lastComparable?.date, "2026-11-09");
});

// ─── 4 ────────────────────────────────────────────────────────────────────────

test("4. unlike sets aren't compared, and a different machine is never a PR", () => {
  const legacy = session("2026-09-07", "U1", { u1_row_s0: { reps: "10", weight: "85" } }, { schemaVersion: undefined, kneeStart: 0, kneeEnd: 0 });
  const otherMachine = r1("2026-11-10", "same", {
    sets: { u1_row_s0: { reps: "10", weight: "90" } },
    exercises: { u1_row: { name: "Seated Machine Row", equipment: "Hotel gym cable row" } },
  });
  // 90 on a hotel cable row vs 85 on the old machine: no PR.
  assert.deepEqual(sessionPRs([legacy], otherMachine), []);
  // The last comparable set on the hotel machine: none — legacy is reference only.
  const lc = lastComparable([legacy], { exerciseId: "u1_row", equipment: "Hotel gym cable row" });
  assert.equal(lc.sets.length, 0);
  assert.equal(lc.reference?.date, "2026-09-07");
  // Same (unrecorded) setup as before DOES compare, and a heavier set is a PR.
  const same = r1("2026-11-12", "same", { sets: { u1_row_s0: { reps: "10", weight: "90" } } });
  assert.equal(sessionPRs([legacy], same).length, 1);
  // Per hand vs total, left vs right, and drill versions never share a key.
  assert.notEqual(compareKey({ exerciseId: "x", loadBasis: "per_hand" }), compareKey({ exerciseId: "x", loadBasis: "total" }));
  assert.notEqual(compareKey({ exerciseId: "x", side: "L" }), compareKey({ exerciseId: "x", side: "R" }));
  assert.notEqual(compareKey({ exerciseId: "r1_tke", variant: "band_tke" }), compareKey({ exerciseId: "r1_tke", variant: "quad_set" }));
  // A first time on a new machine is a baseline, not a record.
  assert.deepEqual(sessionPRs([], otherMachine), []);
});

// ─── 5 ────────────────────────────────────────────────────────────────────────

test("5. the coach summary matches the logs", () => {
  const today = "2026-11-12";
  const a = r1("2026-11-03", "same", {
    sets: { u1_row_s0: { reps: "10", weight: "60" }, u1_row_s1: { reps: "9", weight: "60" }, r1_tke_s0: { side: "L", reps: "10", holdSec: "2", band: "Lightest loop" } },
    symptomsNextAm: "none",
  });
  const b = r1("2026-11-10", null, { sets: { u1_row_s0: { reps: "10", weight: "65" }, u1_row_s1: { reps: "10", weight: "65" } }, notes: "felt good" });
  const home = session("2026-11-05", "H1", { h1_wall_pushup_s0: { reps: "8" } }, { mode: "home" });
  const run: LogRow = {
    id: "run1",
    logged_at: "2026-11-04",
    kind: "run",
    session_key: null,
    created_at: "2026-11-04T20:00:00Z",
    data: { type: "run", date: "2026-11-04", run_date: "2026-11-04", run_dist: "4", run_time: "44:52", run_knee_end: "", run_ankle: "", run_am_knee: "", run_am_ankle: "", run_notes: "" },
  };
  const logs = [a, b, home, run];
  const decision = decideNext({ logs, full: SESSIONS.R1, today, since: "2026-11-01" });
  const text = coachSummary({ logs, sessions: program, planName: "Strength Restart", planSince: "2026-11-01", today, decision });

  // Every logged set, as recorded.
  for (const s of ["10 reps × 60 lb", "9 reps × 60 lb", "10 reps × 65 lb", "L · 10 reps · 2-sec hold · Lightest loop band", "8 reps (bodyweight)"]) {
    assert.ok(text.includes(s), `missing "${s}"\n${text}`);
  }
  // Counts per week, from the floor.
  assert.match(text, /Week of Mon, Nov 2: 2 of 2 strength sessions \(1 full, 1 home\)/);
  assert.match(text, /Week of Mon, Nov 9: 1 of 2 strength sessions \(1 full\)/);
  // Responses: answered, and the missing ones called missing.
  assert.match(text, /Tue, Nov 3 .*\n(.*\n)*?\s+Next morning: stairs same, no symptoms/);
  assert.match(text, /stairs check NOT ANSWERED/);
  assert.match(text, /Run 4 mi in 44:52 · next morning NOT RECORDED/);
  assert.match(text, /Notes: felt good/);
  // The suggested step is the decision's — here a hold for the missing check.
  assert.match(text, /SUGGESTED NEXT STEP\nHold: The stairs check after Tue, Nov 10 is missing/);
  // The weekly review agrees with the summary.
  const wk = weekReview({ logs, sessions: program, weekStart: "2026-11-02", today });
  assert.equal(wk.floor.done, 2);
  assert.equal(wk.runMiles, 4);
  assert.equal(wk.runDays, 1);
  assert.ok(wk.missing.some((m) => /Run 4 mi/.test(m)));
});

// ─── 6 ────────────────────────────────────────────────────────────────────────

function memoryStore(workouts: ExistingWorkout[] = [], logs: ExistingLog[] = []) {
  const store = { workouts: [...workouts], logs: [...logs], linkedLogs: new Map<string, unknown>() };
  const sink: ImportSink = {
    async insertWorkout(w) {
      if (store.workouts.some((x) => x.uuid === w.uuid)) return false; // primary key
      store.workouts.push({ uuid: w.uuid, type: w.type, started_at: w.started_at, duration_s: w.duration_s, log_id: w.log_id });
      return true;
    },
    async insertLog(row) {
      const id = `log${store.logs.length + 1}`;
      store.logs.push({ id, logged_at: row.logged_at, kind: row.kind, runMiles: Number(row.data.run_dist) || null, linked: true });
      return id;
    },
    async linkLog(id, linked) {
      store.linkedLogs.set(id, linked);
      const l = store.logs.find((x) => x.id === id);
      if (l) l.linked = true;
    },
  };
  return { store, sink };
}

const CSV = [
  "Workout Type,Start,End,Duration,Active Energy (kcal),Avg. Heart Rate (bpm),Distance (mi)",
  "Outdoor Run,2026-11-04 15:20:00 -0500,2026-11-04 16:04:52 -0500,0:44:52,410,173,4.01",
  "Outdoor Run,2026-11-04 19:00:00 -0500,2026-11-04 19:20:00 -0500,0:20:00,180,150,2",
  "Traditional Strength Training,2026-11-10 18:00:00 -0500,2026-11-10 18:40:00 -0500,0:40:00,220,118,",
  "Outdoor Walk,2026-11-11 08:00:00 -0500,2026-11-11 08:45:00 -0500,0:45:00,150,100,2.1",
  "Elliptical,not a date,,,,,",
].join("\n");

test("6. importing the same file twice leaves the workout count unchanged", async () => {
  const bytes = new TextEncoder().encode(CSV);
  const parsed = await parseUpload("Workouts.csv", bytes);
  assert.equal(parsed.workouts.length, 4);
  assert.equal(parsed.problems.length, 1, "the unreadable row is reported, not guessed");
  // Two runs the same day stay two workouts.
  assert.equal(new Set(parsed.workouts.filter((w) => w.kind === "running").map((w) => w.key)).size, 2);

  const typedRun: ExistingLog = { id: "typed", logged_at: "2026-11-04", kind: "run", runMiles: 4, linked: false };
  const lift: ExistingLog = { id: "r1-log", logged_at: "2026-11-10", kind: "session", sessionKey: "R1", label: "Strength Restart", linked: false };
  const { store, sink } = memoryStore([], [typedRun, lift]);

  const plan1 = planImport(parsed.workouts, { workouts: store.workouts, logs: store.logs });
  assert.deepEqual(
    plan1.map((r) => r.action),
    ["link-run", "new-run", "link-session", "store"],
  );
  await executeImport(plan1, sink);
  const workoutsAfterFirst = store.workouts.length;
  const logsAfterFirst = store.logs.length;
  assert.equal(workoutsAfterFirst, 4);
  assert.equal(logsAfterFirst, 3, "only the second run creates a log");
  assert.ok(store.linkedLogs.has("r1-log"), "the lift log gets the watch link, not new sets");

  // Again — same file.
  const plan2 = planImport((await parseUpload("Workouts.csv", bytes)).workouts, { workouts: store.workouts, logs: store.logs });
  assert.ok(plan2.every((r) => r.action === "already-imported"));
  const res2 = await executeImport(plan2, sink);
  assert.equal(res2.workoutsAdded, 0);
  assert.equal(store.workouts.length, workoutsAfterFirst);
  assert.equal(store.logs.length, logsAfterFirst);
});

test("6b. a ZIP: only the workout CSV is read; routes and metrics are skipped; Watch-app twins flagged", async () => {
  const zip = await makeZip([
    { name: "Export/Workouts-2026-11-04.csv", text: CSV, deflate: true },
    { name: "Export/Routes/Outdoor Run-2026-11-04.gpx", text: "<gpx/>" },
    { name: "Export/HealthMetrics-2026-11-04.csv", text: "Date/Time,Step Count (count)\n2026-11-04 00:00:00,9000" },
    { name: "Export/Route-2026-11-04.csv", text: "Workout Type,Start,Latitude,Longitude\nRun,2026-11-04 15:20:00,40.7,-73.9" },
  ]);
  const parsed = await parseUpload("HealthAutoExport.zip", zip);
  assert.equal(parsed.workouts.length, 4);
  assert.equal(parsed.skippedFiles.length, 3, JSON.stringify(parsed.skippedFiles));
  assert.ok(parsed.skippedFiles.some((f) => /GPS/.test(f.reason)));
  // The native Watch sync already has the first run (other key, same session).
  const plan = planImport(parsed.workouts, {
    workouts: [{ uuid: "HK-UUID-1", type: "running", started_at: "2026-11-04T20:21:00Z", duration_s: 2690, log_id: "x" }],
    logs: [],
  });
  assert.equal(plan[0].action, "likely-duplicate");
});

async function makeZip(files: { name: string; text: string; deflate?: boolean }[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const raw = enc.encode(f.text);
    const data = f.deflate
      ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer())
      : raw;
    const name = enc.encode(f.name);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, f.deflate ? 8 : 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, f.deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    chunks.push(local, data);
    central.push(cen);
    offset += local.length + data.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, eocd];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

test("older plans read with the rules they ran on, and a rotation advances", () => {
  const legacy = planConfigOf(null, 4);
  assert.deepEqual(legacy.sequence, ["L1", "U1", "L2", "U2"]);
  assert.equal(legacy.schedule.strengthPerWeek, 4);
  assert.equal(legacy.check.enabled, false);
  assert.equal(planConfigOf(null, 5).fullSession, "R1");
  const l1 = session("2026-08-24", "L1", { l1_rdl_s0: { reps: "6", weight: "150" } });
  assert.equal(nextWorkout({ logs: [l1], sessions: program, config: legacy, today: "2026-08-25" }).sessionKey, "U1");
});
