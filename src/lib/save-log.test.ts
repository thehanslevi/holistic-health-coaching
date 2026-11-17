// Run: npm test
//
// The save that sat on "Saving…" (2026-11-16): a time limit per try, one
// repeat, then a plain message. The same clientId goes out on every try.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SAVE_FAILED_MESSAGE, saveLog } from "./save-log.ts";
import { ApiError } from "./client.ts";

const body = { logged_at: "2026-11-16", kind: "session", session_key: "A", data: { date: "2026-11-16", clientId: "id-1" } };
const ok = (row: object, status = 201) => new Response(JSON.stringify(row), { status });
/** A fetch that never answers until its signal aborts, like a dead socket. */
const hang = (_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });

test("a save that answers goes through on the first try", async () => {
  let calls = 0;
  const row = await saveLog(body, {
    fetchImpl: (async () => {
      calls++;
      return ok({ id: "row-1" });
    }) as typeof fetch,
  });
  assert.equal(calls, 1);
  assert.equal(row.id, "row-1");
});

test("a stalled first try is given up on and repeated with the same clientId", async () => {
  const sent: string[] = [];
  let retried = 0;
  const row = await saveLog(body, {
    timeouts: [20, 200],
    onRetry: () => retried++,
    fetchImpl: ((url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)).data.clientId);
      return sent.length === 1 ? hang(url, init) : Promise.resolve(ok({ id: "row-1" }, 200));
    }) as typeof fetch,
  });
  assert.equal(row.id, "row-1");
  assert.equal(retried, 1);
  assert.deepEqual(sent, ["id-1", "id-1"]);
});

test("two stalled tries end with the message, not an endless wait", async () => {
  let calls = 0;
  const started = Date.now();
  await assert.rejects(
    saveLog(body, {
      timeouts: [20, 30],
      fetchImpl: ((url: unknown, init?: RequestInit) => {
        calls++;
        return hang(url, init);
      }) as typeof fetch,
    }),
    { message: SAVE_FAILED_MESSAGE },
  );
  assert.equal(calls, 2);
  assert.ok(Date.now() - started < 1000);
});

test("a dropped connection is repeated too", async () => {
  let calls = 0;
  const row = await saveLog(body, {
    fetchImpl: (async () => {
      calls++;
      if (calls === 1) throw new TypeError("Load failed");
      return ok({ id: "row-1" });
    }) as typeof fetch,
  });
  assert.equal(calls, 2);
  assert.equal(row.id, "row-1");
});

test("a request the server refuses is not repeated", async () => {
  let calls = 0;
  await assert.rejects(
    saveLog(body, {
      fetchImpl: (async () => {
        calls++;
        return ok({ error: "logged_at, kind, and data are required" }, 400);
      }) as typeof fetch,
    }),
    (e: unknown) => e instanceof ApiError && e.status === 400 && e.message === "logged_at, kind, and data are required",
  );
  assert.equal(calls, 1);
});

test("a server error is repeated once, then reported as the server said it", async () => {
  let calls = 0;
  await assert.rejects(
    saveLog(body, {
      fetchImpl: (async () => {
        calls++;
        return ok({ error: "db down" }, 500);
      }) as typeof fetch,
    }),
    (e: unknown) => e instanceof ApiError && e.status === 500 && e.message === "db down",
  );
  assert.equal(calls, 2);
});
