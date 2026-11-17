// Run: npm test
//
// "Talk to log a set": the transcriber returned "Twelve reps at sixty-five"
// (2026-11-17 test against production) and the digits-only parser filled nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSetSpeech, wordsToDigits } from "./set-speech.ts";

test("digits still parse as before", () => {
  assert.deepEqual(parseSetSpeech("70 for 8"), { reps: "8", weight: "70" });
  assert.deepEqual(parseSetSpeech("8 reps at 70 pounds"), { reps: "8", weight: "70" });
  assert.deepEqual(parseSetSpeech("12 reps"), { reps: "12", weight: undefined });
  assert.deepEqual(parseSetSpeech("12 reps at 65"), { reps: "12", weight: "65" });
});

test("spelled-out numbers parse the same as digits", () => {
  assert.deepEqual(parseSetSpeech("Twelve reps at sixty-five"), { reps: "12", weight: "65" });
  assert.deepEqual(parseSetSpeech("seventy for eight"), { reps: "8", weight: "70" });
  assert.deepEqual(parseSetSpeech("Ten reps at one hundred and thirty five pounds."), { reps: "10", weight: "135" });
  assert.deepEqual(parseSetSpeech("fifteen reps"), { reps: "15", weight: undefined });
});

test("two numbers said back to back stay two numbers", () => {
  assert.equal(wordsToDigits("twelve sixty five"), "12 65");
  assert.equal(wordsToDigits("eight seventy"), "8 70");
  assert.equal(wordsToDigits("two hundred twenty"), "220");
});

test("half weights", () => {
  assert.deepEqual(parseSetSpeech("eight reps at sixty two and a half"), { reps: "8", weight: "62.5" });
  assert.deepEqual(parseSetSpeech("eight reps at 62 point 5 pounds"), { reps: "8", weight: "62.5" });
});

test("no numbers, nothing filled", () => {
  assert.deepEqual(parseSetSpeech("that felt heavy"), { reps: undefined, weight: undefined });
});
