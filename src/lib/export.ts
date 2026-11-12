import type { SessionKey } from "@/lib/program";
import { getResolvedProgram } from "@/lib/program-server";
import type { ProgramSessions } from "@/lib/program-resolve";
import { supabase } from "@/lib/supabase";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow } from "@/lib/types";
import { plannedText, sessionView } from "@/lib/log-view";
import { isWatchOnlyStrength } from "@/lib/format";

// Getting her data back out.
//
// Her training doesn't live in the app — it lives in Postgres, and the PWA is
// just a window onto it. But there was an import path and no export, so there
// was no copy she actually held. If that project were paused, deleted, or her
// access lapsed, years of logs would be somewhere she couldn't reach. Data she
// can't get out isn't really hers.
//
// Two formats, because they answer different fears:
//   json — everything, exactly as stored, and re-importable through
//          /api/logs/import. This is the backup.
//   csv  — one row per set, openable in Numbers or Sheets. This is the one she
//          can actually read, sort, and plot without any of this code existing.

export type ExportBundle = {
  exported_at: string;
  schema: string;
  note: string;
  counts: Record<string, number>;
  logs: LogRow[];
  health: unknown[];
  checkins: unknown[];
  recovery: unknown[];
  cycle: unknown[];
  profile: unknown[];
  program_overrides: unknown[];
  phases: unknown[];
  decisions: unknown[];
};

/** Everything of hers, exactly as stored. */
export async function buildExportJSON(): Promise<ExportBundle> {
  const db = supabase();
  const [logs, health, checkins, recovery, cycle, profile, overrides, phases, decisions] =
    await Promise.all([
      db.from("hrl_logs").select("*").order("logged_at", { ascending: true }),
      db.from("hrl_health").select("*").order("date", { ascending: true }),
      db.from("hrl_checkins").select("*").order("date", { ascending: true }),
      db.from("hrl_recovery").select("*").order("date", { ascending: true }),
      db.from("hrl_cycle").select("*").order("date", { ascending: true }),
      db.from("hrl_profile").select("*").order("created_at", { ascending: true }),
      db.from("hrl_program_overrides").select("*"),
      db.from("hrl_phases").select("*").order("phase_number", { ascending: true }),
      db.from("hrl_decisions").select("*").order("created_at", { ascending: true }),
    ]);

  const rows = (logs.data ?? []) as LogRow[];

  return {
    exported_at: new Date().toISOString(),
    schema: "volt-export-1",
    note:
      "Complete export of your training data. `logs` is the record of everything you did. " +
      "To restore into a fresh instance, POST { logs: <this file>.logs.map(l => l.data) } to /api/logs/import. " +
      "Every timestamp is as stored; dates are calendar dates in your own timezone.",
    counts: {
      logs: rows.length,
      health: (health.data ?? []).length,
      checkins: (checkins.data ?? []).length,
      recovery: (recovery.data ?? []).length,
      cycle: (cycle.data ?? []).length,
      profile: (profile.data ?? []).length,
      program_overrides: (overrides.data ?? []).length,
      phases: (phases.data ?? []).length,
      decisions: (decisions.data ?? []).length,
    },
    logs: rows,
    health: health.data ?? [],
    checkins: checkins.data ?? [],
    recovery: recovery.data ?? [],
    cycle: cycle.data ?? [],
    profile: profile.data ?? [],
    program_overrides: overrides.data ?? [],
    phases: phases.data ?? [],
    // The coach's reasoning is part of her record too — what it decided, why,
    // and how it turned out.
    decisions: decisions.data ?? [],
  };
}

// ─── CSV ──────────────────────────────────────────────────────────────────────

const COLUMNS = [
  "date",
  "type",
  "session",
  "plan",
  "mode",
  "exercise",
  "planned",
  "set",
  "set_type",
  "extra_set",
  "side",
  "reps",
  "weight",
  "unit",
  "load_basis",
  "assist",
  "duration",
  "hold_sec",
  "band",
  "equipment",
  "skipped",
  "substituted_for",
  "next_am_stairs",
  "next_am_symptoms",
  "session_rpe",
  "last_set_rir",
  "duration_min",
  "pre_fuel",
  "pre_fuel_timing",
  "run_type",
  "run_surface",
  "run_am_stiffness",
  "run_gait_change",
  "run_protocol_done",
  "distance_mi",
  "run_time",
  "knee_during",
  "ankle_during",
  "knee_next_am",
  "ankle_next_am",
  "modality",
  "intensity",
  "notes",
] as const;

type Row = Partial<Record<(typeof COLUMNS)[number], string | number>>;

/** RFC4180: quote everything with a comma, quote, or newline; double inner quotes. */
function cell(v: string | number | undefined): string {
  if (v === undefined || v === null) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * One row per set of strength work, one per run, one per cross-training session.
 * Columns are the union across types, so it's sparse — but it's a single file
 * that sorts, filters and pivots in any spreadsheet, which beats three files
 * she has to join by hand.
 */
export async function buildExportCSV(): Promise<string> {
  const db = supabase();
  const [logsRes, program] = await Promise.all([
    db.from("hrl_logs").select("*").order("logged_at", { ascending: true }),
    // Resolved, so exercises the coach added or swapped in are named properly
    // rather than showing up as bare ids.
    getResolvedProgram(),
  ]);
  return logsToCSV((logsRes.data ?? []) as LogRow[], program);
}

/** The CSV body for a set of logs. Pure — the post-migration check runs it
 *  against the backup to prove nothing logged goes missing from the export. */
export function logsToCSV(logs: LogRow[], program: ProgramSessions): string {
  const rows: Row[] = [];

  for (const log of logs) {
    if (isSessionLog(log)) {
      // Every set the log holds, from the log itself (log-view.ts) — a retired
      // lift, a set above today's set count, or a lift from another plan is
      // exported exactly as recorded. The plan only supplies names old logs
      // didn't keep.
      const key = log.data.sessionKey as SessionKey;
      const view = sessionView(log.data, program);
      const base: Row = {
        date: log.logged_at,
        type: "strength",
        session: key,
        plan: log.data.planName ?? "",
        mode: view.mode,
        session_rpe: log.data.sessionRPE ?? "",
        last_set_rir: log.data.lastSetRIR ?? "",
        duration_min: log.data.durationMin ?? "",
        pre_fuel: log.data.preFuel?.status ?? "",
        pre_fuel_timing: log.data.preFuel?.timing ?? "",
        next_am_stairs: log.data.stairsNextAm ?? "",
        next_am_symptoms: log.data.symptomsNextAm ?? "",
      };
      let wroteAny = false;

      for (const ex of view.exercises) {
        const exBase: Row = {
          ...base,
          exercise: ex.variantName ? `${ex.name} (${ex.variantName})` : ex.name,
          planned: plannedText(ex.planned) ?? "",
          equipment: ex.record?.equipment ?? "",
          load_basis: ex.record?.loadBasis ?? "",
          substituted_for: ex.substitutedFor?.name ?? "",
          // Per lift since 2026-11-12; older logs kept one answer per session.
          last_set_rir: ex.record?.rir ?? log.data.lastSetRIR ?? "",
        };
        if (ex.skipped) {
          rows.push({ ...exBase, skipped: ex.skipReason ? `yes: ${ex.skipReason}` : "yes" });
          wroteAny = true;
          continue;
        }
        for (const st of [...ex.warmups.map((w) => ({ ...w, warm: true })), ...ex.sets.map((w) => ({ ...w, warm: false }))]) {
          wroteAny = true;
          const s = st.entry;
          rows.push({
            ...exBase,
            set: st.warm ? `W${st.n}` : st.n,
            set_type: st.warm ? "warm-up" : "working",
            extra_set: st.extra ? "yes" : "",
            side: s.side ?? "",
            reps: s.reps ?? "",
            weight: s.weight ?? "",
            unit: s.weight || s.assistWeight ? (s.unit ?? "lb") : "",
            // Assistance keeps its own column so nothing ever sums it together
            // with weight lifted.
            assist: s.assistWeight ?? "",
            duration: s.duration ?? "",
            hold_sec: s.holdSec ?? "",
            band: s.band ?? "",
          });
        }
      }

      // A session with notes but no logged sets would otherwise vanish from the
      // export entirely.
      if (!wroteAny || log.data.notes) {
        rows.push({ ...base, notes: log.data.notes ?? "" });
      }
    } else if (isRunLog(log)) {
      const d = log.data;
      rows.push({
        date: log.logged_at,
        type: "run",
        distance_mi: d.run_dist ?? "",
        run_time: d.run_time ?? "",
        knee_during: d.run_knee_end ?? "",
        ankle_during: d.run_ankle ?? "",
        knee_next_am: d.run_am_knee ?? "",
        ankle_next_am: d.run_am_ankle ?? "",
        run_type: d.run_type ?? "",
        run_surface: [d.run_surface, d.run_terrain].filter(Boolean).join(" / "),
        run_am_stiffness: d.run_am_stiffness ?? "",
        run_gait_change: d.run_gait_change == null ? "" : d.run_gait_change ? "yes" : "no",
        run_protocol_done: d.run_protocol_done == null ? "" : d.run_protocol_done ? "yes" : "no",
        pre_fuel: d.preFuel?.status ?? "",
        pre_fuel_timing: d.preFuel?.timing ?? "",
        notes: d.run_notes ?? "",
      });
    } else if (isXtrainLog(log)) {
      const d = log.data;
      rows.push({
        date: log.logged_at,
        type: "cross-training",
        modality: isWatchOnlyStrength(d) ? `${d.modality} (watch only, no lift detail)` : (d.modality ?? ""),
        duration: d.duration ?? "",
        intensity: d.intensity ?? "",
        pre_fuel: d.preFuel?.status ?? "",
        notes: d.notes ?? "",
      });
    }
  }

  const header = COLUMNS.join(",");
  const body = rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(",")).join("\n");
  return `${header}\n${body}\n`;
}
