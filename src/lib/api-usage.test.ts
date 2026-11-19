// Run: npm test
//
// What a call costs, from the usage the API reports.

import { test } from "node:test";
import assert from "node:assert/strict";
import { ZERO_USAGE, addUsage, costUSD, monthStartISO } from "./api-usage.ts";

test("usage adds up across turns, cache tokens included", () => {
  const t = addUsage(addUsage(ZERO_USAGE, { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 8000, cache_read_input_tokens: 0 }), {
    input_tokens: 300,
    output_tokens: 500,
    cache_creation_input_tokens: null,
    cache_read_input_tokens: 8000,
  });
  assert.deepEqual(t, { input: 1300, output: 700, cacheWrite: 8000, cacheRead: 8000 });
});

test("cost: Opus input $5 and output $25 a million; a cache write is 1.25x input, a read 0.1x", () => {
  assert.equal(costUSD("claude-opus-4-8", { input: 1_000_000, output: 0, cacheWrite: 0, cacheRead: 0 }), 5);
  assert.equal(costUSD("claude-opus-4-8", { input: 0, output: 1_000_000, cacheWrite: 0, cacheRead: 0 }), 25);
  assert.equal(costUSD("claude-opus-4-8", { input: 0, output: 0, cacheWrite: 1_000_000, cacheRead: 0 }), 6.25);
  assert.equal(Math.round(costUSD("claude-opus-4-8", { input: 0, output: 0, cacheWrite: 0, cacheRead: 1_000_000 }) * 100) / 100, 0.5);
  assert.equal(costUSD("claude-haiku-4-5-20251001", { input: 1_000_000, output: 1_000_000, cacheWrite: 0, cacheRead: 0 }), 6);
});

test("the month starts on the 1st, UTC", () => {
  assert.equal(monthStartISO(new Date("2026-11-18T23:00:00Z")), "2026-11-01T00:00:00.000Z");
});
