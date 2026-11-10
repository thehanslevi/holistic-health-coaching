// Health Auto Export → Volt workout import.
//
// Reads the workout-summary CSV (on its own or inside the ZIP the app shares),
// and only that: GPX routes, heart-rate detail and health-metric files in the
// ZIP are listed as skipped and never read. Parsing runs in the browser, so
// none of that leaves the phone.
//
// HOW VOLT IDENTIFIES A WORKOUT (audited Nov 2026, the rule this file follows):
//   - hrl_workouts is the workout store, keyed by `uuid` (text primary key).
//     The native shell writes HealthKit's workout UUID there.
//   - An import row's key is the CSV's own id column when it has one (checked
//     against existing uuids too, in case it IS the HealthKit UUID), otherwise
//     a fingerprint: hae:<kind>:<start, to the minute, UTC>:<minutes>. The same
//     file always yields the same keys, so importing it twice adds nothing.
//   - Two workouts on the same day have different start times, so they keep
//     different keys: distinct sessions are never merged.
//   - A row that isn't the same key but starts within 3 minutes of an existing
//     workout of the same kind with a similar length is a LIKELY duplicate
//     (the same session synced by the Watch app) and is skipped by default.
//
// Help-center docs (healthyapps.dev) document only the JSON format, so CSV
// columns are matched by name with aliases and units read from the header. Any
// row that can't be read is shown in the preview, never guessed.

export type WorkoutKind = "running" | "walking" | "cycling" | "swimming" | "strength" | "hiit" | "yoga" | "other";

export type ParsedWorkout = {
  key: string;
  sourceId: string | null;
  type: string;
  kind: WorkoutKind;
  /** UTC ISO instant. */
  start: string;
  end: string;
  /** Calendar date as written in the file (her local date). */
  localDate: string;
  durationS: number;
  distanceMi: number | null;
  activeKcal: number | null;
  avgHr: number | null;
  file: string;
  line: number;
};

export type ParseProblem = { file: string; line: number; reason: string; raw: string };
export type SkippedFile = { name: string; reason: string };

export type ParseResult = {
  workouts: ParsedWorkout[];
  problems: ParseProblem[];
  skippedFiles: SkippedFile[];
  /** Same key twice in what was uploaded. */
  repeatedInFile: number;
};

// ─── CSV ──────────────────────────────────────────────────────────────────────

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const t = text.replace(/^\uFEFF/, "");
  // Semicolon-separated only when the first line has no commas (some locales).
  const nl = t.search(/\r?\n/);
  const firstLine = nl >= 0 ? t.slice(0, nl) : t;
  const semi = !firstLine.includes(",") && firstLine.includes(";");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === "," || (semi && c === ";")) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    if (row.some((x) => x.trim() !== "")) rows.push(row);
  }
  return rows;
}

const headerName = (h: string) => h.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z]+/g, " ").trim();
const headerUnit = (h: string) => (h.match(/\(([^)]+)\)/)?.[1] ?? "").toLowerCase().trim();

const ALIASES: Record<string, string[]> = {
  type: ["workout type", "type", "workout", "activity", "activity type", "name", "workout name"],
  start: ["start", "start date", "start time", "startdate", "start date time", "date", "began"],
  end: ["end", "end date", "end time", "enddate", "end date time", "ended"],
  duration: ["duration", "total duration", "workout duration", "elapsed time"],
  distance: ["distance", "total distance", "walking running distance", "distance walking running"],
  energy: ["active energy", "active energy burned", "active calories", "energy"],
  hr: ["avg heart rate", "average heart rate", "heart rate avg", "avg hr", "heart rate average"],
  id: ["id", "uuid", "workout id", "workout uuid"],
};

function findCol(headers: string[], field: keyof typeof ALIASES): number {
  const names = headers.map(headerName);
  for (const alias of ALIASES[field]) {
    const i = names.indexOf(alias);
    if (i >= 0) return i;
  }
  return -1;
}

// ─── Values ───────────────────────────────────────────────────────────────────

export function normalizeKind(type: string): WorkoutKind {
  const t = type.toLowerCase();
  if (/run|jog/.test(t)) return "running";
  if (/walk|hik/.test(t)) return "walking";
  if (/cycl|bike|biking|spin/.test(t)) return "cycling";
  if (/swim/.test(t)) return "swimming";
  if (/strength|weight|functional|core training|traditional/.test(t)) return "strength";
  if (/hiit|interval|cross ?training/.test(t)) return "hiit";
  if (/yoga|pilates|flexib|mind/.test(t)) return "yoga";
  return "other";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Wall-clock time in New York (her home zone) → UTC ms. */
function nyWallToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number): number {
  let guess = Date.UTC(y, mo - 1, d, h, mi, s) + 5 * 3_600_000;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(guess));
    const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const shown = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
    const want = Date.UTC(y, mo - 1, d, h, mi, s);
    guess += want - shown;
  }
  return guess;
}

/** Parse the timestamp shapes Health Auto Export and spreadsheets produce.
 *  Returns the UTC instant and the calendar date AS WRITTEN. */
export function parseWhen(raw: string): { utc: number; localDate: string } | null {
  const v = raw.trim();
  if (!v) return null;
  // 2024-02-06 14:30:00 -0800 | 2024-02-06T14:30:00-08:00 | ...Z | no zone
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (m) {
    const [, y, mo, d, h, mi, s = "0", z] = m;
    const localDate = `${y}-${mo}-${d}`;
    if (z) {
      const off = z.toUpperCase() === "Z" ? "+00:00" : z.includes(":") ? z : `${z.slice(0, 3)}:${z.slice(3)}`;
      const utc = Date.parse(`${y}-${mo}-${d}T${pad(+h)}:${mi}:${pad(+s)}${off}`);
      return Number.isNaN(utc) ? null : { utc, localDate };
    }
    return { utc: nyWallToUtc(+y, +mo, +d, +h, +mi, +s), localDate };
  }
  // 2/6/24, 2:30 PM | 2/6/2024 14:30
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?$/i);
  if (m) {
    const [, mo, d, yRaw, hRaw, mi, s = "0", ap] = m;
    const y = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
    let h = Number(hRaw);
    if (ap) h = (h % 12) + (ap.toUpperCase() === "PM" ? 12 : 0);
    return { utc: nyWallToUtc(y, +mo, +d, h, +mi, +s), localDate: `${y}-${pad(+mo)}-${pad(+d)}` };
  }
  return null;
}

/** Duration in seconds from "1:02:03", "45:12", "2723", "45 min", with the
 *  header unit when it gives one. `hint` (end − start) breaks a tie on a bare
 *  number. */
export function parseDuration(raw: string, unit: string, hintS: number | null): number | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  const hms = v.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (hms) {
    const [, a, b, c] = hms;
    return c != null ? +a * 3600 + +b * 60 + +c : +a * 60 + +b;
  }
  const n = Number(v.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/min/.test(v) || /^min/.test(unit)) return n * 60;
  if (/\bh|hr|hour/.test(v) || /^(h|hr|hour)/.test(unit)) return n * 3600;
  if (/sec|\bs\b/.test(v) || /^(s|sec)/.test(unit)) return n;
  if (hintS) return Math.abs(n - hintS) <= Math.abs(n * 60 - hintS) ? n : n * 60;
  return n >= 300 ? n : n * 60;
}

function toMiles(n: number, unit: string): number {
  if (/^km/.test(unit)) return n * 0.621371;
  if (/^m$|^meter/.test(unit)) return n / 1609.344;
  if (/^yd/.test(unit)) return n / 1760;
  return n; // mi, or unstated (her exports are set to miles)
}

const numOrNull = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};

export function fingerprint(kind: WorkoutKind, startUtc: number, durationS: number): string {
  const minute = new Date(Math.floor(startUtc / 60_000) * 60_000).toISOString().slice(0, 16);
  return `hae:${kind}:${minute}Z:${Math.round(durationS / 60)}`;
}

/** Parse one CSV. Files that aren't a workout summary come back as skipped. */
export function parseWorkoutsCSV(text: string, file: string): ParseResult {
  const res: ParseResult = { workouts: [], problems: [], skippedFiles: [], repeatedInFile: 0 };
  const rows = parseCSV(text);
  if (!rows.length) {
    res.skippedFiles.push({ name: file, reason: "empty file" });
    return res;
  }
  const headers = rows[0];
  const col = {
    type: findCol(headers, "type"),
    start: findCol(headers, "start"),
    end: findCol(headers, "end"),
    duration: findCol(headers, "duration"),
    distance: findCol(headers, "distance"),
    energy: findCol(headers, "energy"),
    hr: findCol(headers, "hr"),
    id: findCol(headers, "id"),
  };
  if (col.type < 0 || col.start < 0 || /latitude|longitude/i.test(headers.join(","))) {
    res.skippedFiles.push({
      name: file,
      reason: /latitude|longitude/i.test(headers.join(",")) ? "GPS route data — not imported" : "not a workout summary (no workout type and start columns)",
    });
    return res;
  }
  const distUnit = col.distance >= 0 ? headerUnit(headers[col.distance]) : "";
  const durUnit = col.duration >= 0 ? headerUnit(headers[col.duration]) : "";
  const seen = new Set<string>();

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const raw = r.join(",").slice(0, 160);
    const type = (r[col.type] ?? "").trim();
    if (!type) return res.problems.push({ file, line, reason: "no workout type", raw });
    const start = parseWhen(r[col.start] ?? "");
    if (!start) return res.problems.push({ file, line, reason: `couldn't read the start time "${(r[col.start] ?? "").trim()}"`, raw });
    const end = col.end >= 0 ? parseWhen(r[col.end] ?? "") : null;
    const hint = end ? Math.round((end.utc - start.utc) / 1000) : null;
    const dur = col.duration >= 0 ? parseDuration(r[col.duration] ?? "", durUnit, hint) : hint;
    if (!dur || dur <= 0) return res.problems.push({ file, line, reason: "no usable duration (and no end time)", raw });
    const kind = normalizeKind(type);
    const dist = col.distance >= 0 ? numOrNull(r[col.distance]) : null;
    const id = col.id >= 0 ? (r[col.id] ?? "").trim() || null : null;
    const key = id ? `hae:${id}` : fingerprint(kind, start.utc, dur);
    if (seen.has(key)) {
      res.repeatedInFile++;
      return;
    }
    seen.add(key);
    res.workouts.push({
      key,
      sourceId: id,
      type,
      kind,
      start: new Date(start.utc).toISOString(),
      end: new Date(end?.utc ?? start.utc + dur * 1000).toISOString(),
      localDate: start.localDate,
      durationS: Math.round(dur),
      distanceMi: dist != null && dist > 0 ? Math.round(toMiles(dist, distUnit) * 100) / 100 : null,
      activeKcal: col.energy >= 0 ? numOrNull(r[col.energy]) : null,
      avgHr: col.hr >= 0 ? numOrNull(r[col.hr]) : null,
      file,
      line,
    });
  });
  return res;
}

// ─── ZIP (stored or deflated entries; enough for an exported ZIP) ─────────────

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZip(bytes: Uint8Array): Promise<{ files: { name: string; text: string }[]; skipped: SkippedFile[] }> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66_000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That file isn't a readable ZIP.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files: { name: string; text: string }[] = [];
  const skipped: SkippedFile[] = [];
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOff = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const base = name.split("/").pop() ?? name;
    if (name.endsWith("/") || base.startsWith(".") || name.startsWith("__MACOSX")) continue;
    if (!/\.csv$/i.test(base)) {
      skipped.push({ name, reason: /\.gpx$/i.test(base) ? "GPS route — not imported" : "not a CSV — not read" });
      continue;
    }
    const lnameLen = dv.getUint16(localOff + 26, true);
    const lextraLen = dv.getUint16(localOff + 28, true);
    const start = localOff + 30 + lnameLen + lextraLen;
    const data = bytes.subarray(start, start + csize);
    if (method !== 0 && method !== 8) {
      skipped.push({ name, reason: "compressed in a way this reader doesn't support" });
      continue;
    }
    const raw = method === 0 ? data : await inflateRaw(data);
    files.push({ name, text: dec.decode(raw) });
  }
  return { files, skipped };
}

/** One upload (CSV or ZIP) → workouts, problems and skipped files. */
export async function parseUpload(name: string, bytes: Uint8Array): Promise<ParseResult> {
  const isZip = /\.zip$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b);
  const out: ParseResult = { workouts: [], problems: [], skippedFiles: [], repeatedInFile: 0 };
  const inputs = isZip ? await readZip(bytes) : { files: [{ name, text: new TextDecoder().decode(bytes) }], skipped: [] };
  out.skippedFiles.push(...inputs.skipped);
  const keys = new Set<string>();
  for (const f of inputs.files) {
    const r = parseWorkoutsCSV(f.text, f.name);
    out.problems.push(...r.problems);
    out.skippedFiles.push(...r.skippedFiles);
    out.repeatedInFile += r.repeatedInFile;
    for (const w of r.workouts) {
      if (keys.has(w.key)) {
        out.repeatedInFile++;
        continue;
      }
      keys.add(w.key);
      out.workouts.push(w);
    }
  }
  return out;
}

// ─── Plan: what importing would do, given what Volt already has ───────────────

export type ExistingWorkout = {
  uuid: string;
  type: string;
  started_at: string;
  duration_s: number;
  log_id: string | null;
};

export type ExistingLog = {
  id: string;
  logged_at: string;
  kind: "session" | "run" | "xtrain";
  sessionKey?: string | null;
  label?: string;
  runMiles?: number | null;
  linked: boolean;
};

export type RowAction =
  | { action: "already-imported" }
  | { action: "likely-duplicate"; of: string }
  | { action: "link-run"; logId: string; note: string }
  | { action: "new-run" }
  | { action: "link-session"; logId: string; note: string }
  | { action: "watch-only-strength" }
  | { action: "store" };

export type PlannedRow = ParsedWorkout & RowAction;

const STRENGTH_KEYS = new Set(["A", "B", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "G1", "C1"]);

export function planImport(
  workouts: ParsedWorkout[],
  existing: { workouts: ExistingWorkout[]; logs: ExistingLog[] },
): PlannedRow[] {
  const byUuid = new Set(existing.workouts.map((w) => w.uuid));
  const usedLogs = new Set(existing.logs.filter((l) => l.linked).map((l) => l.id));
  const out: PlannedRow[] = [];
  for (const w of [...workouts].sort((a, b) => a.start.localeCompare(b.start))) {
    if (byUuid.has(w.key) || (w.sourceId && byUuid.has(w.sourceId))) {
      out.push({ ...w, action: "already-imported" });
      continue;
    }
    const t = Date.parse(w.start);
    const twin = existing.workouts.find((e) => {
      if (normalizeKind(e.type) !== w.kind) return false;
      const dt = Math.abs(Date.parse(e.started_at) - t) / 60_000;
      const dd = Math.abs(e.duration_s - w.durationS);
      return dt <= 3 && dd <= Math.max(180, w.durationS * 0.1);
    });
    if (twin) {
      out.push({ ...w, action: "likely-duplicate", of: twin.uuid });
      continue;
    }
    if (w.kind === "running") {
      const typed = existing.logs.find(
        (l) =>
          l.kind === "run" &&
          l.logged_at === w.localDate &&
          !usedLogs.has(l.id) &&
          (l.runMiles == null || w.distanceMi == null || Math.abs(l.runMiles - w.distanceMi) <= Math.max(0.2, w.distanceMi * 0.15)),
      );
      if (typed) {
        usedLogs.add(typed.id);
        out.push({ ...w, action: "link-run", logId: typed.id, note: `matches the ${typed.runMiles ?? "?"} mi run you logged` });
      } else out.push({ ...w, action: "new-run" });
      continue;
    }
    if (w.kind === "strength") {
      const session = existing.logs.find(
        (l) => l.kind === "session" && l.logged_at === w.localDate && STRENGTH_KEYS.has(l.sessionKey ?? "") && !usedLogs.has(l.id),
      );
      if (session) {
        usedLogs.add(session.id);
        out.push({ ...w, action: "link-session", logId: session.id, note: `same day as your ${session.label ?? session.sessionKey} log` });
      } else out.push({ ...w, action: "watch-only-strength" });
      continue;
    }
    out.push({ ...w, action: "store" });
  }
  return out;
}

export const ACTION_LABEL: Record<RowAction["action"], string> = {
  "already-imported": "Already in Volt",
  "likely-duplicate": "Likely duplicate — skipped",
  "link-run": "Links to your logged run",
  "new-run": "New run",
  "link-session": "Links to your lift log",
  "watch-only-strength": "Watch-only strength",
  store: "Other activity",
};

/** Rows that would create or change something. */
export const WILL_WRITE = new Set<RowAction["action"]>(["link-run", "new-run", "link-session", "watch-only-strength", "store"]);

// ─── Executing a plan (shared by the API route and the tests) ─────────────────

export type ImportSink = {
  insertWorkout: (w: {
    uuid: string;
    type: string;
    started_at: string;
    ended_at: string;
    duration_s: number;
    distance_mi: number | null;
    avg_hr: number | null;
    energy_kcal: number | null;
    status: "detected" | "logged";
    log_id: string | null;
    source: string;
    local_date: string;
    raw: unknown;
  }) => Promise<boolean>;
  insertLog: (row: { logged_at: string; kind: "run" | "xtrain"; data: Record<string, unknown> }) => Promise<string | null>;
  /** Merge watch facts into an existing log WITHOUT touching its sets. */
  linkLog: (logId: string, linked: { key: string; source: string; durationMin: number; avgHr?: number; kcal?: number }) => Promise<void>;
  /** Point a stored workout at the log created for it. */
  linkWorkout?: (key: string, logId: string) => Promise<void>;
};

export type ImportResult = { workoutsAdded: number; logsCreated: number; linked: number; skipped: number };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * Apply a planned import. Only rows the preview marked as writes are written;
 * `exclude` holds keys she unticked. The workout row is written first and is
 * the idempotency guard — if it already exists (insert returns false), nothing
 * else is created for that row.
 */
export async function executeImport(rows: PlannedRow[], sink: ImportSink, exclude: Set<string> = new Set()): Promise<ImportResult> {
  const res: ImportResult = { workoutsAdded: 0, logsCreated: 0, linked: 0, skipped: 0 };
  for (const r of rows) {
    if (!WILL_WRITE.has(r.action) || exclude.has(r.key)) {
      res.skipped++;
      continue;
    }
    const linkTo = r.action === "link-run" || r.action === "link-session" ? r.logId : null;
    const base = {
      uuid: r.key,
      type: r.kind,
      started_at: r.start,
      ended_at: r.end,
      duration_s: r.durationS,
      distance_mi: r.distanceMi,
      avg_hr: r.avgHr != null ? Math.round(r.avgHr) : null,
      energy_kcal: r.activeKcal != null ? Math.round(r.activeKcal) : null,
      source: "hae_csv",
      local_date: r.localDate,
      raw: { type: r.type, file: r.file, line: r.line, sourceId: r.sourceId },
    };
    let logId: string | null = linkTo;
    if (r.action === "new-run" || r.action === "watch-only-strength") {
      // Reserve the workout key first so a repeat can never create a second log.
      const ok = await sink.insertWorkout({ ...base, status: "detected", log_id: null });
      if (!ok) {
        res.skipped++;
        continue;
      }
      res.workoutsAdded++;
      const hr = r.avgHr ? ` · avg HR ${Math.round(r.avgHr)}` : "";
      const data =
        r.action === "new-run"
          ? {
              type: "run",
              date: r.localDate,
              run_date: r.localDate,
              run_dist: r.distanceMi != null ? String(r.distanceMi) : "",
              run_time: mmss(r.durationS),
              run_knee_end: "",
              run_ankle: "",
              run_am_knee: "",
              run_am_ankle: "",
              run_notes: `From Apple Watch (Health Auto Export import)${hr}`,
              run_type: null,
              source_workout: r.key,
              source: "hae_csv",
            }
          : {
              type: "xtrain",
              date: r.localDate,
              modality: "Strength training",
              duration: String(Math.round(r.durationS / 60)),
              intensity: "",
              notes: `From Apple Watch (Health Auto Export import)${hr}${r.activeKcal ? ` · ~${Math.round(r.activeKcal)} kcal` : ""} · exercises and weights not recorded`,
              source_workout: r.key,
              source: "hae_csv",
            };
      logId = await sink.insertLog({ logged_at: r.localDate, kind: r.action === "new-run" ? "run" : "xtrain", data });
      if (logId) {
        res.logsCreated++;
        await sink.linkWorkout?.(r.key, logId);
      }
      continue;
    }
    const ok = await sink.insertWorkout({ ...base, status: linkTo ? "logged" : "detected", log_id: linkTo });
    if (!ok) {
      res.skipped++;
      continue;
    }
    res.workoutsAdded++;
    if (linkTo) {
      await sink.linkLog(linkTo, {
        key: r.key,
        source: "hae_csv",
        durationMin: Math.round(r.durationS / 60),
        ...(r.avgHr ? { avgHr: Math.round(r.avgHr) } : {}),
        ...(r.activeKcal ? { kcal: Math.round(r.activeKcal) } : {}),
      });
      res.linked++;
    }
  }
  return res;
}
