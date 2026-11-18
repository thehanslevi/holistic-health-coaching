// Run: npm test
//
// The coached plan as the app reads it: what a rewrite changes, how the sheet
// marks it, and the workout the logger opens.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  effortOf,
  planRewrite,
  plannedWorkout,
  redPen,
  rewriteRange,
  sessionKeyFor,
  sheetMinutes,
  sheetWeek,
  type PlanRewrite,
  type PlanSession,
  type PlanState,
} from "./plan-view.ts";
import type { PlannedDay } from "./week-plan.ts";
import type { Session } from "./program.ts";

let n = 0;
const ps = (over: Partial<PlanSession> & Pick<PlanSession, "date" | "discipline" | "title">): PlanSession => ({
  id: `s${++n}`,
  slot: 1,
  status: "planned",
  logId: null,
  rewriteId: "rw0",
  replacedBy: null,
  key: false,
  minutes: 30,
  purpose: "Why it sits here.",
  ...over,
});
const day = (over: Partial<PlannedDay> & Pick<PlannedDay, "date" | "discipline" | "title">): PlannedDay => ({ key: false, minutes: 30, purpose: "Why it sits here.", ...over });

test("a rewrite keeps what asks the same of her, and swaps what changed with its reason", () => {
  const run = ps({ date: "2026-11-27", discipline: "run", title: "Easy run", minutes: 30, detail: "30 min at effort 5/10." });
  const ride = ps({ date: "2026-11-28", discipline: "activity", activity: "Zone 2 bike", title: "Long ride", minutes: 95, detail: "95 min at effort 4/10." });
  const plan = planRewrite(
    [run, ride],
    [
      day({ date: "2026-11-27", discipline: "run", title: "Easy run", minutes: 25, detail: "25 min at effort 5/10, flat.", changeWhy: "Knee 3/10 the morning after Tuesday's run." }),
      // Same session, reworded reason: kept.
      day({ date: "2026-11-28", discipline: "activity", activity: "Zone 2 bike", title: "Long ride", minutes: 95, detail: "95 min at effort 4/10.", purpose: "Different words." }),
    ],
    "2026-11-27",
    "2026-11-29",
  );
  assert.deepEqual(plan.keep.map((s) => s.id), [ride.id]);
  assert.equal(plan.replace.length, 1);
  assert.equal(plan.replace[0].before.id, run.id);
  assert.equal(plan.replace[0].slot, 1);
  assert.equal(plan.replace[0].why, "Knee 3/10 the morning after Tuesday's run.");
});

test("a rewrite never touches what she has done, partly done or missed", () => {
  const done = ps({ date: "2026-11-25", discipline: "strength", title: "Full body B", status: "done", slot: 1 });
  const ride = ps({ date: "2026-11-25", discipline: "activity", activity: "Zone 2 bike", title: "Zone 2 ride", slot: 2, minutes: 50 });
  // The coach hands back only what's still to do that day: the ride, shorter.
  const plan = planRewrite([done, ride], [day({ date: "2026-11-25", discipline: "activity", activity: "Zone 2 bike", title: "Zone 2 ride", minutes: 45, changeWhy: "Late finish at the gym." })], "2026-11-25", "2026-11-29");
  assert.equal(plan.replace.length, 1);
  assert.equal(plan.replace[0].before.id, ride.id);
  assert.equal(plan.replace[0].slot, 2, "keeps its place after the done session");
  assert.ok(!plan.remove.some((r) => r.before.id === done.id));
});

test("a session added to a day goes after what's there; one taken away carries the day's reason", () => {
  const run = ps({ date: "2026-11-29", discipline: "run", title: "Easy run", minutes: 35 });
  const add = planRewrite([run], [day({ date: "2026-11-29", discipline: "run", title: "Easy run", minutes: 35 }), day({ date: "2026-11-29", discipline: "activity", activity: "Swim", title: "Swim", minutes: 45, changeWhy: "Wednesday's swim moves here." })], "2026-11-29", "2026-11-29");
  assert.equal(add.add.length, 1);
  assert.equal(add.add[0].slot, 2);
  const ride = ps({ date: "2026-11-25", discipline: "activity", activity: "Zone 2 bike", title: "Zone 2 ride", slot: 2 });
  const lift = ps({ date: "2026-11-25", discipline: "strength", title: "Full body B", slot: 1 });
  const cut = planRewrite([lift, ride], [{ ...day({ date: "2026-11-25", discipline: "strength", title: "Full body B" }), changeWhy: "One session today: the ride comes out." }], "2026-11-25", "2026-11-25");
  assert.equal(cut.remove.length, 1);
  assert.equal(cut.remove[0].why, "One session today: the ride comes out.");
});

test("the red pen shows what a rewrite changed, and drops a change she put back", () => {
  const before = ps({ date: "2026-11-27", discipline: "run", title: "Easy run", minutes: 30, status: "replaced" });
  const after = ps({ date: "2026-11-27", discipline: "run", title: "Easy run", minutes: 25, rewriteId: "rw1" });
  const rewrite: PlanRewrite = {
    id: "rw1",
    createdAt: "2026-11-25T23:42:00Z",
    trigger: "logged",
    triggerRef: "log1",
    status: "applied",
    from: "2026-11-25",
    to: "2026-11-29",
    note: "The runs come down this week.",
    changes: [{ before: before.id, after: after.id, date: "2026-11-27", why: "Knee 3/10." }],
    error: null,
    finishedAt: "2026-11-25T23:44:00Z",
  };
  const state: PlanState = { block: null, sessions: [after], replaced: [before], rewrites: [rewrite] };
  const marks = redPen(state);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].kind, "changed");
  assert.equal(marks[0].before?.minutes, 30);
  assert.equal(marks[0].after?.minutes, 25);
  const week = sheetWeek(state, "2026-11-25");
  assert.equal(week.length, 7);
  assert.equal(week[0].date, "2026-11-23");
  assert.equal(week.find((d) => d.date === "2026-11-27")?.marks.length, 1);
  const undone: PlanState = { ...state, rewrites: [{ ...rewrite, changes: [{ ...rewrite.changes[0], undone: true }] }] };
  assert.equal(redPen(undone).length, 0);
});

test("the first week's write is the plan, not a change", () => {
  const s = ps({ date: "2026-11-23", discipline: "rest", title: "Rest", minutes: null });
  const first: PlanRewrite = { id: "rw0", createdAt: "2026-11-19T00:00:00Z", trigger: "first", triggerRef: null, status: "applied", from: "2026-11-19", to: "2026-11-29", note: null, changes: [{ before: null, after: s.id, date: s.date, why: "" }], error: null, finishedAt: null };
  assert.equal(redPen({ block: null, sessions: [s], replaced: [], rewrites: [first] }).length, 0);
});

test("the week's minutes leave rest out", () => {
  const state: PlanState = {
    block: null,
    replaced: [],
    rewrites: [],
    sessions: [
      ps({ date: "2026-11-23", discipline: "strength", title: "Full body A", minutes: 55 }),
      ps({ date: "2026-11-23", discipline: "activity", activity: "Swim", title: "Swim", minutes: 40, slot: 2 }),
      ps({ date: "2026-11-26", discipline: "rest", title: "Rest", minutes: null }),
    ],
  };
  assert.equal(sheetMinutes(sheetWeek(state, "2026-11-23")), 95);
});

test("a rewrite starts today only when something today is still to do", () => {
  const done = ps({ date: "2026-11-25", discipline: "strength", title: "Full body B", status: "done" });
  const ride = ps({ date: "2026-11-25", discipline: "activity", title: "Zone 2 ride", slot: 2 });
  assert.deepEqual(rewriteRange([done, ride], "2026-11-25"), { from: "2026-11-25", to: "2026-11-29" });
  assert.deepEqual(rewriteRange([done], "2026-11-25"), { from: "2026-11-26", to: "2026-11-29" });
  assert.equal(rewriteRange([], "2026-11-29"), null, "Sunday evening: nothing left this week");
});

test("a planned strength session opens in the logger as the coach wrote it", () => {
  const program: Partial<Record<"A" | "B", Session>> = {
    B: {
      label: "Full Body B",
      subtitle: "",
      cooldown: [],
      exercises: [
        { id: "u1_pullup", name: "Assisted Pull-Up", sets: 3, reps: "6–8", target: "44 lb assist", loadType: "assistance", region: "upper", tier: "A" },
        { id: "l1_leg_press", name: "Bilateral Leg Press", sets: 3, reps: "8–10", target: "150 lb", region: "lower", increment: 10, tier: "A" },
      ],
    },
  };
  const w = plannedWorkout(
    {
      title: "Full body B",
      purpose: "Two days after Monday's A.",
      care: [{ name: "Ankle routine", when: "after" }, { name: "Run warm-up", when: "before" }],
      lifts: [
        { exerciseId: "l1_leg_press", name: "Bilateral Leg Press", sets: 2, reps: "8–10", target: "160–180 lb", core: true, why: "Week 2 range." },
        { exerciseId: "u1_pullup", name: "Assisted Pull-Up", sets: 2, reps: "4–6", target: "55 lb assist", core: true, standIn: { name: "Neutral-Grip Lat Pulldown", exerciseId: "u1_pulldown" } },
        { name: "Goblet Squat", sets: 2, reps: "10", target: "25 lb per hand", core: false },
      ],
    },
    program,
  );
  assert.deepEqual(w.exercises.map((e) => e.id), ["l1_leg_press", "u1_pullup", "x_goblet_squat"], "the coach's order");
  const press = w.exercises[0];
  assert.equal(press.target, "160–180 lb");
  assert.equal(press.sets, 2);
  assert.equal(press.increment, 10, "keeps what the program knows");
  assert.equal(press.note, "Week 2 range.");
  assert.equal(w.exercises[1].loadType, "assistance");
  assert.deepEqual(w.exercises[1].alternatives?.map((a) => a.id), ["u1_pulldown"]);
  assert.equal(w.exercises[2].tier, "C", "not core: dropped first when short on time");
  assert.equal(w.exercises[2].loadBasis, "per_hand");
  assert.deepEqual(w.cooldown, ["Ankle routine"]);
});

test("a planned session logs under its rotation workout, and effort reads out of 10", () => {
  assert.equal(sessionKeyFor("Full body B", ["A", "B"], "A"), "B");
  assert.equal(sessionKeyFor("Upper and core", ["A", "B"], "A"), "A");
  assert.equal(effortOf({ title: "Easy run", detail: "30 minutes at effort 5 out of 10." }), "5/10");
  assert.equal(effortOf({ title: "Long ride", detail: "95 min, 3–4/10, conversational." }), "3–4/10");
  assert.equal(effortOf({ title: "Rest", detail: undefined }), null);
});
