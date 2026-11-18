import { SESSIONS, STAIRS_CHECK_SESSIONS, STAIRS_OPTIONS, parseScore, runTraffic, type SessionKey } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { MODE_LABEL, kneeScores, plannedText, sessionView } from "@/lib/log-view";
import {
  isRunLog,
  isSessionLog,
  isXtrainLog,
  type LogRow,
  type PreFuel,
  type SessionLogData,
} from "@/lib/types";

// `sessions` defaults to the code template so existing callers are unaffected.
// Pass the RESOLVED program wherever it's available — otherwise sets she logged
// against a coach-added exercise render as nothing at all, because the template
// has no such exercise to iterate.
const FUEL_LABEL: Record<string, string> = {
  protein_carbs: "protein + carbs",
  protein: "protein only",
  carbs: "carbs only",
  nothing: "nothing",
  unsure: "not sure",
};
const TIMING_LABEL: Record<string, string> = {
  "0-30min": "under 30 min before",
  "30-60min": "30–60 min before",
  "60-120min": "1–2 hr before",
  "2h+": "2+ hr before",
};

/** "protein + carbs, 1–2 hr before" — or nothing at all when unrecorded. */
function fuelLine(f: PreFuel | undefined): string | null {
  if (!f?.status) return null;
  const s = FUEL_LABEL[f.status] ?? f.status;
  const t = f.timing ? TIMING_LABEL[f.timing] : null;
  return t ? `${s}, ${t}` : s;
}

const SYMPTOM_LABEL: Record<string, string> = {
  none: "no symptoms",
  mild: "mild symptoms",
  more: "more than mild symptoms",
};

/** Watch-only strength: a Health/Watch workout with no lift detail behind it. */
export function isWatchOnlyStrength(d: { modality?: string; source_workout?: string }): boolean {
  return !!d.source_workout && /strength|functional|core|cross ?training/i.test(d.modality ?? "");
}

function formatSessionLog(data: SessionLogData, sessions: ProgramSessions = SESSIONS): string {
  // Built from the log itself (log-view.ts), so retired lifts, trimmed set
  // counts and plan changes never hide what was recorded.
  const view = sessionView(data, sessions);
  const session = sessions[data.sessionKey as SessionKey];
  const sessionLabel = session && !data.sessionLabel ? `${view.label}: ${session.subtitle}` : view.label;
  const rirLabel = (v: number) =>
    v < 0 ? "failed / form broke" : v === 0 ? "0 — nothing left" : `${v}`;
  const fuel = fuelLine(data.preFuel);
  const knee = kneeScores(data);
  const kneeLine = knee.legacyDefault
    ? "Knee: not recorded"
    : `Knee: ${knee.start ?? "—"}/10 → ${knee.end ?? "—"}/10${knee.start == null || knee.end == null ? " (— = not recorded)" : ""}`;
  const asksStairs = STAIRS_CHECK_SESSIONS.includes(data.sessionKey as SessionKey) || (data.schemaVersion === 2 && data.mode === "full");
  const lines = [
    `SESSION LOG — ${sessionLabel}`,
    `Date: ${data.date}`,
    view.planName || data.mode ? `Plan: ${view.planName ?? "—"} · ${MODE_LABEL[view.mode]}` : null,
    data.durationMin != null ? `Duration: ${data.durationMin} min` : null,
    fuel ? `Pre-training fuel: ${fuel}` : null,
    kneeLine,
    data.stairsNextAm
      ? `Left knee on stairs next morning: ${STAIRS_OPTIONS.find((o) => o.value === data.stairsNextAm)?.label ?? data.stairsNextAm}`
      : asksStairs
        ? "Left knee on stairs next morning: not answered yet"
        : null,
    data.symptomsNextAm
      ? `Next-morning knee symptoms: ${SYMPTOM_LABEL[data.symptomsNextAm] ?? data.symptomsNextAm}`
      : data.stairsNextAm
        ? "Next-morning knee symptoms: not answered"
        : null,
    data.bikeMin ? `Bike warm-up: ${data.bikeMin} min` : null,
    data.sessionRPE != null ? `Session RPE: ${data.sessionRPE}/10` : null,
    data.lastSetRIR != null ? `Last hard set — reps in reserve: ${rirLabel(data.lastSetRIR)}` : null,
    data.schemaVersion === 2 ? null : `PT Circuit: ${data.ptDone ? "Done" : "Not logged"}`,
    data.schemaVersion === 2 ? null : `Exercise Therapy: ${data.exerciseTherapyDone ? "Done" : "Not logged"}`,
    data.linkedWorkout
      ? `Watch: ${data.linkedWorkout.durationMin ?? "?"} min${data.linkedWorkout.avgHr ? ` · avg HR ${data.linkedWorkout.avgHr}` : ""} (linked)`
      : null,
    "---",
  ].filter(Boolean) as string[];
  for (const ex of view.exercises) {
    const planned = plannedText(ex.planned);
    const tags = [
      ex.variantName ? `version done: ${ex.variantName}` : null,
      ex.record?.equipment ? `on: ${ex.record.equipment}` : null,
      ex.substitutedFor ? `in place of ${ex.substitutedFor.name}` : null,
      ex.added ? "added by her, not in the plan" : null,
    ].filter(Boolean);
    const head = `${ex.name}${tags.length ? ` [${tags.join("; ")}]` : ""}`;
    if (ex.skipped) {
      lines.push(`${head}: SKIPPED${ex.skipReason ? ` (${ex.skipReason})` : ""}${planned ? ` — planned ${planned}` : ""}`);
      continue;
    }
    if (!ex.sets.length && !ex.warmups.length) {
      if (planned) lines.push(`${head}: not done — planned ${planned}`);
      continue;
    }
    const warm = ex.warmups.length ? `warm-up ${ex.warmups.map((w) => `W${w.n}: ${w.text}`).join(", ")} | ` : "";
    const done = warm + (ex.sets.length ? ex.sets.map((st) => `Set ${st.n}${st.extra ? " (extra)" : ""}: ${st.text}`).join(" | ") : "no working sets");
    // Reps left on the last working set, per lift: what decides its next
    // weight. Unanswered on a loaded lift says so rather than vanishing.
    const loaded = ex.record && ["external", "assistance"].includes(ex.record.loadType ?? "external");
    const rir =
      ex.record?.rir != null
        ? ` · reps left on last set: ${rirLabel(ex.record.rir)}`
        : loaded && ex.sets.length
          ? " · reps left: not recorded"
          : "";
    lines.push(`${head}: ${done}${rir}${planned ? `  ‹planned ${planned}›` : ""}`);
  }
  lines.push("---");
  if (data.cooldownCount)
    lines.push(`Cooldown: ${data.cooldownCount}/${data.cooldownTotal} done`);
  if (data.notes) lines.push(`Notes: ${data.notes}`);
  return lines.join("\n");
}

/** "3/10", or "not recorded" for a blank — never a silent 0. */
function scoreText(v: string | number | null | undefined): string {
  const n = parseScore(v);
  return n == null ? "not recorded" : `${n}/10`;
}

export function formatLogAsText(row: LogRow, sessions: ProgramSessions = SESSIONS): string {
  if (isXtrainLog(row)) {
    const d = row.data;
    return [
      isWatchOnlyStrength(d)
        ? `WATCH-ONLY STRENGTH — ${d.modality} (Apple Watch; no exercises, sets or weights recorded)`
        : `CROSS-TRAINING LOG — ${d.modality}`,
      `Date: ${d.date}`,
      d.duration ? `Duration: ${d.duration} min` : null,
      d.intensity ? `Intensity: ${d.intensity}` : null,
      fuelLine(d.preFuel) ? `Pre-training fuel: ${fuelLine(d.preFuel)}` : null,
      d.notes ? `Notes: ${d.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (isRunLog(row)) {
    const d = row.data;
    const traffic = runTraffic(d.run_am_knee, d.run_am_ankle);
    const fuel = fuelLine(d.preFuel);
    const surface = [d.run_surface, d.run_terrain].filter(Boolean).join(", ");
    return [
      "RUN LOG",
      `Date: ${d.run_date}`,
      d.run_type ? `Run type: ${d.run_type}` : null,
      `Distance: ${d.run_dist} miles | Time: ${d.run_time}`,
      surface ? `Surface: ${surface}` : null,
      fuel ? `Pre-run fuel: ${fuel}` : null,
      `During — Left knee: ${scoreText(d.run_knee_end)} | Right ankle: ${scoreText(d.run_ankle)}`,
      d.run_gait_change != null
        ? `Gait change mid-run: ${d.run_gait_change ? "YES" : "no"}`
        : null,
      `Next AM — Left knee: ${scoreText(d.run_am_knee)} | Right ankle: ${scoreText(d.run_am_ankle)}`,
      d.run_am_stiffness ? `Next-AM ankle stiffness: ${d.run_am_stiffness}` : null,
      d.run_protocol_done != null
        ? `Post-run protocol: ${d.run_protocol_done ? "done" : "not done"}`
        : null,
      `Status: ${traffic.label}`,
      d.run_notes ? `Notes: ${d.run_notes}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (isSessionLog(row)) return formatSessionLog(row.data, sessions);
  return JSON.stringify(row.data);
}
