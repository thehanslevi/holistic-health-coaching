// The morning push must go out with something useful whether or not the coach
// can be reached. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { coachFailureReason, composeMorningPush, dayWord } from "./morning-push.ts";

const TODAY = "2026-11-12"; // a Thursday

test("coach offline: the push still goes out, with the plan's next workout", () => {
  const p = composeMorningPush({
    today: TODAY,
    brief: null,
    next: { label: "Full Body A", date: TODAY, minutes: "45–60" },
    stairs: null,
    run: null,
  });
  assert.equal(p.title, "Volt · Thu morning");
  assert.equal(p.body, "Full Body A is up today, about 45–60 min.");
});

test("a rest day names when the next workout opens", () => {
  const p = composeMorningPush({
    today: TODAY,
    brief: null,
    next: { label: "Full Body B", date: "2026-11-14", minutes: "45–60" },
    stairs: null,
    run: null,
  });
  assert.equal(p.body, "Full Body B opens Saturday.");
});

test("a due stairs check leads, ahead of the brief", () => {
  const p = composeMorningPush({
    today: TODAY,
    brief: "Leg press holds at 165 until the stairs answer is in.",
    next: { label: "Full Body B", date: "2026-11-13", minutes: "45–60" },
    stairs: { date: "2026-11-11", label: "Full Body A" },
    run: null,
  });
  assert.equal(p.title, "Coach · Thu morning");
  const [first, second] = p.body.split("\n\n");
  assert.match(first, /^Stairs check after yesterday's Full Body A/);
  assert.equal(second, "Leg press holds at 165 until the stairs answer is in.");
});

test("with the brief present, the computed plan line isn't repeated", () => {
  const p = composeMorningPush({
    today: TODAY,
    brief: "Short night; A is still fine at the planned weights.",
    next: { label: "Full Body A", date: TODAY, minutes: "45–60" },
    stairs: null,
    run: { dist: "2.1" },
  });
  assert.doesNotMatch(p.body, /is up today/);
  assert.match(p.body, /2\.1 mi run/);
});

test("day words: today, tomorrow, weekday within a week, date beyond", () => {
  assert.equal(dayWord(TODAY, TODAY), "today");
  assert.equal(dayWord("2026-11-13", TODAY), "tomorrow");
  assert.equal(dayWord("2026-11-16", TODAY), "Monday");
  assert.equal(dayWord("2026-11-25", TODAY), "Wed, Nov 25");
});

test("coach failures read in plain words", () => {
  assert.equal(
    coachFailureReason(new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}')),
    "The Anthropic account is out of credits.",
  );
  assert.equal(coachFailureReason(new Error("socket hang up")), "It can't reach its model.");
});
