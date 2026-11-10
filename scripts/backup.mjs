// Full backup of every hrl_ table, taken before any migration.
//
//   node --env-file=.env.local scripts/backup.mjs [label]
//
// Writes private/backups/<stamp>-<label>/ (gitignored — this is her health and
// training data): one JSON file per table, exactly as stored, plus a manifest
// with row counts and a SHA-256 per table and per workout log. The manifest is
// what the post-migration check compares against: if a single logged set changed,
// that log's hash changes.

import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TABLES = [
  "hrl_logs",
  "hrl_phases",
  "hrl_program_overrides",
  "hrl_program_changes",
  "hrl_proposals",
  "hrl_checkins",
  "hrl_recovery",
  "hrl_health",
  "hrl_cycle",
  "hrl_profile",
  "hrl_decisions",
  "hrl_workouts",
  "hrl_briefs",
  "hrl_evals",
  "hrl_push_subs",
  "hrl_memory",
  "hrl_conversations",
  "hrl_messages",
  "hrl_sync_events",
];

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (run with --env-file=.env.local)");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

/** Stable JSON: sorted keys, so the same row always hashes the same. */
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}
const sha = (s) => createHash("sha256").update(s).digest("hex");

async function dumpTable(table) {
  const rows = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await db.from(table).select("*").range(from, from + page - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < page) break;
  }
  return rows;
}

const label = process.argv[2] ?? "manual";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = join("private", "backups", `${stamp}-${label}`);
mkdirSync(dir, { recursive: true });

const manifest = { taken_at: new Date().toISOString(), label, tables: {}, logs: {} };
for (const t of TABLES) {
  const rows = await dumpTable(t);
  writeFileSync(join(dir, `${t}.json`), JSON.stringify(rows, null, 2));
  const sorted = [...rows].sort((a, b) => stable(a).localeCompare(stable(b)));
  manifest.tables[t] = { rows: rows.length, sha256: sha(stable(sorted)) };
  if (t === "hrl_logs") {
    for (const r of rows) manifest.logs[r.id] = sha(stable({ logged_at: r.logged_at, kind: r.kind, session_key: r.session_key, data: r.data }));
  }
}
writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(dir);
for (const [t, m] of Object.entries(manifest.tables)) console.log(`${t.padEnd(24)} ${String(m.rows).padStart(5)}  ${m.sha256.slice(0, 12)}`);
