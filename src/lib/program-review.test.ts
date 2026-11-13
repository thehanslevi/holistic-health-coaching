// The program design review: what the coach is shown about the live plan, the
// prompt's first-weeks rule, the guard filter and the cache check. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REVIEW_RULES,
  buildReviewPrompt,
  cacheMatches,
  countRotationSessions,
  exerciseLine,
  firstWeeksLine,
  formatPlanForReview,
  guardReview,
  pickBetter,
  retryPrompt,
  sessionRole,
  workoutChoices,
} from "./program-review.ts";
import { AB_SESSIONS } from "./program.ts";
import { baseSessions, phase6Config } from "./plan.ts";
import type { LogRow, SessionLogData, SessionMode } from "./types.ts";

const cfg = phase6Config();
const sessions = baseSessions();

const log = (date: string, sessionKey: string, mode?: SessionMode, kind: LogRow["kind"] = "session"): LogRow => ({
  id: `${date}-${sessionKey}-${mode ?? "x"}`,
  logged_at: date,
  kind,
  session_key: sessionKey,
  created_at: `${date}T18:00:00Z`,
  data: { date, sessionKey, kneeStart: null, kneeEnd: null, sets: {}, ...(mode ? { mode } : {}) } as unknown as SessionLogData,
});

// ─── Formatting ──────────────────────────────────────────────────────────────

test("an exercise line carries everything the plan says, note in full", () => {
  const pulldown = AB_SESSIONS.B.exercises.find((e) => e.id === "u2_lat_pull")!;
  const line = exerciseLine(pulldown);
  assert.match(line, /^- Neutral-Grip Lat Pulldown \[u2_lat_pull\]: 2×8–12 reps @ 70–80 lb · core · rest 90–120 sec · 1 warm-up set · trial range · step 5 lb$/m);
  assert.match(line, /Swap: Seated Machine Row \(If the overhead reach hurts\)/);
  assert.ok(line.includes(`Note: ${pulldown.note}`), "the whole note, not a slice");

  const db = AB_SESSIONS.B.exercises.find((e) => e.id === "r1_db_bench")!;
  assert.match(exerciseLine(db), /step 5 lb per hand/);
  const calf = AB_SESSIONS.A.exercises.find((e) => e.id === "l1_calf_raise")!;
  assert.match(exerciseLine(calf), / · optional · /);
  assert.doesNotMatch(exerciseLine(calf), /warm-up/);
});

test("a long note is never cut", () => {
  const note = "x".repeat(600);
  assert.ok(exerciseLine({ id: "e", name: "E", sets: 1, reps: "5 reps", target: "Bodyweight", note }).includes(note));
});

test("variants are listed; a rest of — is left out", () => {
  const tke = AB_SESSIONS.A.exercises.find((e) => e.id === "r1_tke")!;
  assert.match(exerciseLine(tke), /Versions: Standing band TKE \(1 × 10, left only, 2-sec hold\); Left quad set \(towel\)/);
  const warm = AB_SESSIONS.A.exercises.find((e) => e.id === "r1_warmup")!;
  assert.doesNotMatch(exerciseLine({ ...warm, rest: "—" }), /rest/);
});

test("each workout is labelled by its role in the plan", () => {
  assert.equal(sessionRole("A", cfg), "full gym workout in the A → B rotation.");
  assert.equal(sessionRole("B", cfg), "full gym workout in the A → B rotation.");
  assert.equal(sessionRole("H1", cfg), "the home fallback. Counts once toward the weekly 2 and never advances progression.");
});

test("the plan block: header, start date and count, every workout in plan order", () => {
  const text = formatPlanForReview({
    name: "Full-Body A/B Strength",
    focus: "Rebuild full-body strength",
    startedOn: "2026-11-10",
    sessions,
    config: cfg,
    rotationLogged: 1,
  });
  assert.match(text, /^THE PLAN UNDER REVIEW: "Full-Body A\/B Strength"/);
  assert.match(text, /Focus: Rebuild full-body strength/);
  assert.match(text, /Plan started 2026-11-10; 1 A\/B session logged since\./);
  assert.match(text, /Schedule: 2 strength sessions a week, at least 48h apart \(start to start\), full workouts 45–60 min\./);
  assert.match(text, /Short version: the next workout's core lifts only\./);
  const order = [...text.matchAll(/^WORKOUT (\w+):/gm)].map((m) => m[1]);
  assert.deepEqual(order, ["A", "B", "H1"], "only the plan's workouts, rotation first, home last");
  assert.match(text, /WORKOUT H1: Home Fallback[^\n]*\nRole: the home fallback\./);
  assert.ok(text.includes("- Hip Thrust [l2_hip_thrust]: 2×8–12 reps @ 60 lb · optional"));
  assert.match(
    formatPlanForReview({ name: "P", focus: null, startedOn: "2026-11-10", sessions, config: cfg, rotationLogged: 3 }),
    /Focus: none written\nPlan started 2026-11-10; 3 A\/B sessions logged since\./,
  );
});

test("the count is full A/B sessions since the plan started, nothing else", () => {
  const logs = [
    log("2026-11-09", "A"), // before the plan
    log("2026-11-10", "A"),
    log("2026-11-11", "H1"), // home: never counts
    log("2026-11-12", "B", "short"), // short: never counts
    log("2026-11-12", "B", "full"),
    log("2026-11-12", "R1"), // not in this rotation
    log("2026-11-12", "A", undefined, "run"),
  ];
  assert.equal(countRotationSessions(logs, cfg, "2026-11-10"), 2);
});

// ─── The prompt ──────────────────────────────────────────────────────────────

test("first two weeks: until the date, and until two full sessions are logged", () => {
  const inWeeks = firstWeeksLine({ today: "2026-11-12", startedOn: "2026-11-10", rotationLogged: 5, config: cfg });
  assert.equal(
    inWeeks,
    "The plan is in its first two weeks (until November 24): set counts on the current exercises stay as written: no added or removed sets and no cut-backs. Swapping or adding an exercise is fine; also tell me what to watch for in the first sessions.",
  );
  const slow = firstWeeksLine({ today: "2026-11-30", startedOn: "2026-11-10", rotationLogged: 1, config: cfg });
  assert.match(slow, /^Fewer than two full A\/B sessions are logged on this plan so far: set counts on the current exercises stay as written/);
  assert.equal(
    firstWeeksLine({ today: "2026-11-24", startedOn: "2026-11-10", rotationLogged: 2, config: cfg }),
    "Set counts can change now, one change at a time; I confirm each one.",
  );
});

test("the prompt fits the plan it's given", () => {
  assert.equal(workoutChoices(cfg), "A, B or the home fallback");
  const p = buildReviewPrompt(cfg, "FIRST WEEKS LINE");
  assert.ok(p.includes("which workout it goes in (A, B or the home fallback) and whether it's core or optional"));
  assert.ok(p.includes("keep a workout within 45–60 minutes."));
  assert.ok(p.includes("\n- FIRST WEEKS LINE\n"));
  assert.ok(p.includes("my next-morning answers"));
  assert.ok(p.includes("Name workouts, never weekdays."));
  // The plan's own rules reach the coach through buildCoachCore; the prompt
  // names no joint and asks for no lean-mass flag.
  assert.doesNotMatch(p, /knee|shoulder|ankle|lean-mass/i);
  assert.doesNotMatch(p, /—|\bhonest|\bactually\b/i);

  const noLength = { ...cfg, check: { ...cfg.check, enabled: false }, schedule: { ...cfg.schedule, targetMinutes: null } };
  const q = buildReviewPrompt(noLength, "x");
  assert.ok(q.includes("keep a workout about as long as it is now."));
  assert.doesNotMatch(q, /next-morning/);
});

// ─── Guard ───────────────────────────────────────────────────────────────────

test("the guard keeps only the weekday rule; rep milestones in structural advice pass", () => {
  assert.deepEqual([...REVIEW_RULES], ["weekday"]);
  const rules = (t: string) => guardReview(t).map((v) => v.rule);
  assert.deepEqual(rules("Add a third set of rows on Monday."), ["weekday"]);
  assert.deepEqual(rules("Add a third set of band-assisted pull-ups once you can do 5+ reps."), []);
});

test("a cached review is stale once the plan's name, focus or start date changes", async () => {
  const { cacheMatches } = await import("./program-review.ts");
  const inputs = { phase_id: "p", change_id: null, plan_meta: "Full-Body|Alternate|2026-11-10|2026-11-10" };
  assert.equal(cacheMatches(inputs, "p", null, "Full-Body|Alternate|2026-11-10|2026-11-10"), true);
  assert.equal(cacheMatches(inputs, "p", null, "Full-Body|New focus|2026-11-10|2026-11-10"), false);
  assert.equal(cacheMatches({ phase_id: "p", change_id: null }, "p", null, "x"), false); // written before plan_meta
});

test("brief-only rules don't reject a sound review", () => {
  const review = [
    "1. Add a chin-up negative to B as an optional finisher: 2×3, 5-second lower. It serves the first strict pull-up.",
    "2. Skip nothing in A; the hinge, press and row already cover the build.",
    "If you're short on time, the core-only version is already in the plan.",
    "Stop short of failure on every set; the leg press at 175 lb already covers the quads.",
    "This review runs well past forty words, which would break the lock-screen cap on a brief but is fine here.",
  ].join("\n");
  assert.deepEqual(guardReview(review), []);
});

test("the retry names what broke in words the coach can act on", () => {
  const v = guardReview("Move B to Thursday.");
  const p = retryPrompt("PROMPT", "Move B to Thursday.", v);
  assert.ok(p.startsWith("PROMPT\n\nYOUR PREVIOUS DRAFT WAS REJECTED."));
  assert.ok(p.includes('It read: "Move B to Thursday."'));
  assert.ok(p.includes('named a weekday; name workouts, never weekdays ("Thursday")'));
});

test("the better draft is kept: never an empty one, then fewer violations, the retry on a tie", () => {
  const w = { rule: "weekday", detail: '"Monday"' };
  const a = { text: "first", violations: [w] };
  const b = { text: "retry", violations: [w, w] };
  assert.equal(pickBetter(a, b), a);
  assert.equal(pickBetter(b, a), a);
  assert.equal(pickBetter(a, { text: "retry", violations: [w] }).text, "retry");
  assert.equal(pickBetter(a, { text: "  ", violations: [] }), a);
  assert.equal(pickBetter({ text: "", violations: [] }, b), b);
});

// ─── Cache ───────────────────────────────────────────────────────────────────

test("a cached review only serves the plan it was written for", () => {
  const inputs = { phase_id: "p6", change_id: "c2" };
  assert.ok(cacheMatches(inputs, "p6", "c2"));
  assert.ok(!cacheMatches(inputs, "p6", "c3"), "an edit since");
  assert.ok(!cacheMatches(inputs, "p7", "c2"), "a different plan");
  assert.ok(cacheMatches({ phase_id: "p6", change_id: null }, "p6", null));
  assert.ok(!cacheMatches({ phase_id: "p6" }, "p6", null), "old rows without the ids never match");
  assert.ok(!cacheMatches(null, "p6", null));
});
