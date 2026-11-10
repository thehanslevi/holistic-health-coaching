// Prove old workouts still read and export exactly as recorded.
//
//   node --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/verify-history.ts private/backups/<dir> [--live]
//
// Against the backup's hrl_logs (her real data):
//   1. every non-empty logged set renders in the session view, in the coach
//      text, and in the CSV export — under today's plan AND under a hostile plan
//      (every session cut to one lift with one set, everything renamed);
//   2. reports how many sets the OLD template-walking renderer hid.
// With --live, also re-reads hrl_logs from the database and checks every log's
// hash against the backup manifest: a migration must not have touched one.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { SESSIONS, SESSION_ORDER } from "@/lib/program";
import { resolveProgram, type ProgramSessions } from "@/lib/program-resolve";
import { isFilled, sessionView } from "@/lib/log-view";
import { formatLogAsText } from "@/lib/format";
import { logsToCSV } from "@/lib/export";
import { isSessionLog, type LogRow } from "@/lib/types";

/** Minimal RFC4180 parser — quoted fields may hold commas, quotes, newlines. */
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const dir = process.argv[2];
if (!dir) throw new Error("usage: verify-history.ts <backup dir> [--live]");
const logs = JSON.parse(readFileSync(join(dir, "hrl_logs.json"), "utf8")) as LogRow[];
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { logs: Record<string, string> };

const hostile: ProgramSessions = (() => {
  const snap: Record<string, unknown> = {};
  for (const k of SESSION_ORDER) {
    const first = SESSIONS[k].exercises[0];
    snap[k] = {
      label: `Renamed ${k}`,
      subtitle: "hostile plan",
      exercises: first ? [{ ...first, name: `${first.name} (renamed)`, sets: 1 }] : [],
      cooldown: [],
    };
  }
  return resolveProgram(snap);
})();
const current = resolveProgram(null);

let failures = 0;
let filledTotal = 0;
let hiddenByOld = 0;
const hiddenExamples = new Set<string>();

for (const row of logs.filter(isSessionLog)) {
  const filled = Object.values(row.data.sets ?? {}).filter(isFilled).length;
  filledTotal += filled;

  // What the pre-Nov renderer showed: the template's exercises, up to its set count.
  const tmpl = SESSIONS[row.data.sessionKey as keyof typeof SESSIONS];
  let oldShown = 0;
  for (const ex of tmpl?.exercises ?? []) {
    for (let i = 0; i < ex.sets; i++) if (isFilled(row.data.sets[`${ex.id}_s${i}`])) oldShown++;
  }
  if (oldShown < filled) {
    hiddenByOld += filled - oldShown;
    for (const k of Object.keys(row.data.sets)) {
      const id = k.replace(/_s\d+$/, "");
      const i = Number(k.match(/_s(\d+)$/)?.[1] ?? 0);
      const ex = tmpl?.exercises.find((e) => e.id === id);
      if (isFilled(row.data.sets[k]) && (!ex || i >= ex.sets)) hiddenExamples.add(`${row.data.sessionKey}:${id}`);
    }
  }

  for (const [name, program] of [["current plan", current], ["hostile plan", hostile]] as const) {
    const v = sessionView(row.data, program);
    const rendered = v.exercises.reduce((n, e) => n + e.sets.length + e.warmups.length, 0);
    const text = formatLogAsText(row, program);
    const textSets = (text.match(/Set \d+|W\d+:/g) ?? []).length;
    const csvRows = parseCSV(logsToCSV([row], program));
    const setCol = csvRows[0].indexOf("set");
    const csvSets = csvRows.slice(1).filter((r) => r[1] === "strength" && r[setCol] !== "").length;
    const unnamed = v.exercises.filter((e) => e.nameSource === "id").map((e) => e.id);
    if (rendered !== filled || textSets !== filled || csvSets !== filled || unnamed.length) {
      failures++;
      console.log(
        `FAIL ${row.logged_at} ${row.data.sessionKey} (${name}): filled ${filled}, view ${rendered}, text ${textSets}, csv ${csvSets}${unnamed.length ? `, unnamed ${unnamed}` : ""}`,
      );
    }
  }
}

const sessions = logs.filter(isSessionLog).length;
console.log(`sessions checked: ${sessions} · filled sets: ${filledTotal}`);
console.log(`old renderer hid ${hiddenByOld} sets (${[...hiddenExamples].sort().join(", ")})`);
console.log(failures ? `HISTORY CHECK FAILED: ${failures}` : "history check: every logged set renders and exports (current + hostile plan)");

if (process.argv.includes("--live")) {
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from("hrl_logs").select("*");
  if (error) throw new Error(error.message);
  const stable = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(stable).join(",")}]`
      : v && typeof v === "object"
        ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`
        : JSON.stringify(v);
  const live = new Map((data as LogRow[]).map((r) => [r.id, r]));
  let changed = 0;
  let missing = 0;
  for (const [id, hash] of Object.entries(manifest.logs)) {
    const r = live.get(id);
    if (!r) {
      missing++;
      console.log(`MISSING ${id}`);
      continue;
    }
    const h = createHash("sha256").update(stable({ logged_at: r.logged_at, kind: r.kind, session_key: r.session_key, data: r.data })).digest("hex");
    if (h !== hash) {
      changed++;
      console.log(`CHANGED ${id} ${r.logged_at}`);
    }
  }
  console.log(`live check: ${Object.keys(manifest.logs).length} backed-up logs · ${missing} missing · ${changed} changed · ${live.size - Object.keys(manifest.logs).length + missing} new since backup`);
  if (missing || changed) process.exitCode = 1;
}
if (failures) process.exitCode = 1;
