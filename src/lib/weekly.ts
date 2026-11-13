import { watchKind, watchLabel, watchNotLogged } from "@/lib/analytics";
import { STAIRS_OPTIONS, parseScore, type SessionKey } from "@/lib/program";
import type { ProgramSessions } from "@/lib/program-resolve";
import { MODE_LABEL, kneeScores, plannedText, sessionView } from "@/lib/log-view";
import { defaultPlanConfig, planSessions, type PlanConfig } from "@/lib/plan";
import { addDays, isStrengthLog, mondayOf, weeklyFloor, type WeeklyFloor } from "@/lib/schedule";
import { compareKey, pastSets } from "@/lib/sets";
import { isWatchOnlyStrength } from "@/lib/format";
import type { Decision } from "@/lib/decision";
import { VERDICT_LABEL } from "@/lib/decision";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow, type SessionLogData } from "@/lib/types";

// The weekly loop, from the logs and nothing else:
//   What did I do?  How did I respond?  What should I repeat or change?
//
// Deterministic on purpose (no model writes this), so the numbers on the screen
// and in the copied coach summary are the logs, counted. Anything not recorded
// shows as missing — never as zero, never as fine.

/** A Watch workout with no log behind it (from hrl_workouts). */
export type LooseWorkout = {
  key: string;
  date: string;
  type: string;
  minutes: number;
  /** The Watch's own name for it, when the app sent one. */
  activity?: string | null;
  distanceMi: number | null;
  source: string;
};

export type ResponseRow = {
  date: string;
  what: string;
  answer: string;
  missing: boolean;
};

export type LiftTrend = {
  exerciseId: string;
  name: string;
  /** Newest first: date + that session's sets, comparable with each other. */
  entries: { date: string; sets: string }[];
  /** Older history that exists but doesn't compare (other machine/setup). */
  otherSetup: { date: string; sets: string } | null;
};

export type WeekReview = {
  weekStart: string;
  weekEnd: string;
  floor: WeeklyFloor;
  strength: { id: string; date: string; label: string; mode: string; minutes: number | null }[];
  runs: { date: string; miles: number | null; time: string; nextAm: string; missingAm: boolean }[];
  runDays: number;
  runMiles: number;
  other: { date: string; what: string; minutes: number | null; source: "logged" | "watch" }[];
  responses: ResponseRow[];
  missing: string[];
};

const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const stairsWord = (v: string | null | undefined) => STAIRS_OPTIONS.find((o) => o.value === v)?.label ?? null;
const SYMPTOM: Record<string, string> = { none: "no symptoms", mild: "mild symptoms", more: "more than mild symptoms" };

export function weekReview(input: {
  logs: LogRow[];
  sessions: ProgramSessions;
  config?: PlanConfig;
  weekStart: string;
  today: string;
  looseWorkouts?: LooseWorkout[];
  /** When the active plan started; its floor isn't applied to earlier weeks. */
  planSince?: string | null;
}): WeekReview {
  const config = input.config ?? defaultPlanConfig();
  const start = input.weekStart;
  const end = addDays(start, 6);
  const inWeek = (d: string) => d >= start && d <= end;
  const logs = input.logs.filter((l) => inWeek(l.logged_at)).sort((a, b) => a.logged_at.localeCompare(b.logged_at) || a.created_at.localeCompare(b.created_at));
  const loose = watchNotLogged(input.logs, (input.looseWorkouts ?? []).filter((w) => inWeek(w.date)));
  const labels = Object.fromEntries(Object.entries(input.sessions).map(([k, s]) => [k, s.label]));

  const floor = weeklyFloor({
    logs: input.logs,
    config,
    weekStart: start,
    watchStrength: loose.filter((w) => watchKind(w) === "strength").map((w) => ({ key: w.key, date: w.date })),
    labels,
  });

  const strength = logs.filter(isStrengthLog).map((r) => {
    const d = r.data as SessionLogData;
    const v = sessionView(d, input.sessions);
    return { id: r.id, date: r.logged_at, label: v.label, mode: MODE_LABEL[v.mode], minutes: d.durationMin ?? null };
  });

  const runs = logs.filter(isRunLog).map((r) => {
    const k = parseScore(r.data.run_am_knee);
    const a = parseScore(r.data.run_am_ankle);
    const miles = Number(r.data.run_dist);
    return {
      date: r.logged_at,
      miles: Number.isFinite(miles) && miles > 0 ? miles : null,
      time: r.data.run_time || "",
      nextAm: k == null && a == null ? "not recorded" : `knee ${k ?? "—"}/10, ankle ${a ?? "—"}/10`,
      missingAm: k == null && a == null,
    };
  });
  const runDays = new Set(runs.map((r) => r.date)).size;
  const runMiles = Math.round(runs.reduce((s, r) => s + (r.miles ?? 0), 0) * 100) / 100;

  const other = [
    ...logs
      .filter(isXtrainLog)
      .filter((r) => !isWatchOnlyStrength(r.data))
      .map((r) => ({ date: r.logged_at, what: r.data.modality, minutes: Number(r.data.duration) || null, source: "logged" as const })),
    ...loose
      .filter((w) => {
        const kind = watchKind(w);
        return kind !== "strength" && kind !== "run";
      })
      .map((w) => ({ date: w.date, what: `${watchLabel(w)} (watch)`, minutes: Math.round(w.minutes) || null, source: "watch" as const })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Next-morning responses: every gym session the plan checks, and every run.
  const responses: ResponseRow[] = [];
  for (const r of logs) {
    if (isSessionLog(r) && config.check.enabled && config.check.sessions.includes(r.data.sessionKey as SessionKey)) {
      const d = r.data as SessionLogData;
      const s = stairsWord(d.stairsNextAm);
      const due = r.logged_at < input.today;
      responses.push({
        date: r.logged_at,
        what: `${labels[d.sessionKey] ?? d.sessionKey} → next-morning stairs`,
        answer: s
          ? `${s}${d.symptomsNextAm ? ` · ${SYMPTOM[d.symptomsNextAm]}` : " · symptoms not answered"}`
          : due
            ? "not answered"
            : "due tomorrow morning",
        missing: !s && due,
      });
    }
  }
  for (const run of runs) {
    responses.push({ date: run.date, what: `Run ${run.miles ?? "?"} mi → next-morning knee/ankle`, answer: run.nextAm, missing: run.missingAm });
  }
  responses.sort((a, b) => a.date.localeCompare(b.date));

  const missing: string[] = [];
  for (const r of responses) if (r.missing) missing.push(`${fmt(r.date)}: ${r.what.replace(" → ", ", ")} not answered`);
  for (const s of logs.filter(isStrengthLog)) {
    const d = s.data as SessionLogData;
    const knee = kneeScores(d);
    if (d.schemaVersion === 2 && knee.end == null) missing.push(`${fmt(s.logged_at)}: knee score at the end of the session not recorded`);
    if (d.schemaVersion === 2 && d.durationMin == null) missing.push(`${fmt(s.logged_at)}: session length not recorded`);
  }
  const beforePlan = !!input.planSince && end < input.planSince;
  if (!floor.met && !beforePlan && end < input.today) {
    missing.push(`Weekly floor not met: ${floor.done} of ${floor.target} strength sessions`);
  }

  return {
    weekStart: start,
    weekEnd: end,
    floor,
    strength,
    runs,
    runDays,
    runMiles,
    other,
    responses,
    missing,
  };
}

/** Recent comparable sets for the plan's lifts: the latest session's setup,
 *  and the sessions before it on the SAME setup. */
export function liftTrends(logs: LogRow[], sessions: ProgramSessions, config: PlanConfig = defaultPlanConfig(), perLift = 3): LiftTrend[] {
  const out: LiftTrend[] = [];
  const seen = new Set<string>();
  for (const key of planSessions(config)) {
    for (const ex of sessions[key]?.exercises ?? []) {
      if (seen.has(ex.id) || /_warmup$/.test(ex.id)) continue;
      seen.add(ex.id);
      const all = pastSets(logs, ex.id);
      if (!all.length) continue;
      const latestKey = all[0].key;
      const byLog = new Map<string, { date: string; sets: string[] }>();
      for (const s of all) {
        if (s.key !== latestKey) continue;
        const e = byLog.get(s.logId) ?? { date: s.date, sets: [] };
        e.sets.push(setShort(s.entry, s.record?.loadBasis));
        byLog.set(s.logId, e);
      }
      const entries = [...byLog.values()].slice(0, perLift).map((e) => ({ date: e.date, sets: e.sets.join(", ") }));
      const other = all.find((s) => s.key !== latestKey);
      let otherSetup: LiftTrend["otherSetup"] = null;
      if (other) {
        const sameLog = all.filter((s) => s.logId === other.logId && s.key === other.key);
        otherSetup = { date: other.date, sets: sameLog.map((s) => setShort(s.entry, s.record?.loadBasis)).join(", ") };
      }
      out.push({ exerciseId: ex.id, name: ex.name, entries, otherSetup });
    }
  }
  return out;
}

function setShort(e: import("@/lib/types").SetEntry, basis?: "total" | "per_hand"): string {
  const side = e.side ? `${e.side} ` : "";
  if (e.assistWeight) return `${side}${e.reps ?? "?"}@${e.assistWeight}${e.unit === "kg" ? "kg" : ""} assist`;
  if (e.weight) return `${side}${e.reps ?? "?"}×${e.weight}${e.unit === "kg" ? "kg" : ""}${basis === "per_hand" ? "/hand" : ""}`;
  if (e.duration) return `${side}${e.duration}`;
  return `${side}${e.reps ?? "?"}${e.holdSec ? ` (${e.holdSec}s hold)` : ""}${e.band ? ` ${e.band}` : ""}`;
}

// ─── Coach summary (plain text, copied to share wherever she chooses) ─────────

export function coachSummary(input: {
  logs: LogRow[];
  sessions: ProgramSessions;
  config?: PlanConfig;
  planName: string;
  planSince: string | null;
  today: string;
  looseWorkouts?: LooseWorkout[];
  decision: Decision | null;
}): string {
  const config = input.config ?? defaultPlanConfig();
  // Last week (Mon–Sun) plus this week so far.
  const from = addDays(mondayOf(input.today), -7);
  const L: string[] = [];
  L.push(`VOLT COACH SUMMARY · ${fmt(input.today)}`);
  L.push("");
  L.push(`ACTIVE PLAN: ${input.planName}${input.planSince ? ` (since ${fmt(input.planSince)})` : ""}`);
  L.push(
    `- Weekly floor: ${config.schedule.strengthPerWeek} strength sessions, at least ${config.schedule.minHoursBetween}h apart. Short and home sessions count once each; only full gym sessions move the progression.`,
  );
  if (config.check.enabled) L.push(`- Next-morning check after ${config.check.sessions.join(", ")}: "${config.check.question}"`);
  L.push(`- Progression: ${config.progression.mode === "hold" ? "hold" : "one confirmed step at a time"}${config.progression.requireCheck ? ", held while a check is unanswered" : ""}.`);
  for (const key of planSessions(config)) {
    const s = input.sessions[key];
    if (!s) continue;
    const role = key === config.fullSession ? "Full gym" : key === config.shortSession ? "Short version" : "Home fallback";
    L.push(`- ${role} (${key} ${s.label}): ${s.exercises.map((e) => `${e.name} ${e.sets}×${e.reps} @ ${e.target}`).join("; ")}`);
  }

  L.push("");
  L.push(`LAST TWO WEEKS (${fmt(from)} – ${fmt(input.today)}), as logged`);
  const recent = input.logs
    .filter((l) => l.logged_at >= from && l.logged_at <= input.today)
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at) || a.created_at.localeCompare(b.created_at));
  const weeks: string[] = [];
  for (let w = mondayOf(from); w <= input.today; w = addDays(w, 7)) weeks.push(w);
  // Watch workouts that aren't a same-day Volt log of their kind: one list for
  // the floor and the lines below, so they can't disagree.
  const looseNotLogged = watchNotLogged(input.logs, input.looseWorkouts ?? []);
  for (const w of weeks) {
    const f = weeklyFloor({ logs: input.logs, config, weekStart: w, watchStrength: looseNotLogged.filter((x) => watchKind(x) === "strength").map((x) => ({ key: x.key, date: x.date })) });
    const parts = [`${f.full} full`, f.short ? `${f.short} short` : null, f.home ? `${f.home} home` : null, f.watchOnly ? `${f.watchOnly} watch-only` : null].filter(Boolean);
    const pre = input.planSince && addDays(w, 6) < input.planSince ? " — before this plan began" : "";
    const count = pre ? `${f.done} strength session${f.done === 1 ? "" : "s"}` : `${f.done} of ${f.target} strength sessions`;
    L.push(`- Week of ${fmt(w)}: ${count} (${parts.join(", ")})${pre}`);
  }
  const recentWatch = looseNotLogged.filter((x) => x.date >= from && x.date <= input.today);
  if (!recent.length) L.push(recentWatch.length ? "- Nothing logged in Volt; the Watch recorded:" : "- Nothing logged.");
  for (const r of recent) {
    if (isSessionLog(r)) {
      const d = r.data as SessionLogData;
      const v = sessionView(d, input.sessions);
      const knee = kneeScores(d);
      L.push(
        `- ${fmt(r.logged_at)} · ${v.label} (${d.sessionKey}, ${MODE_LABEL[v.mode].toLowerCase()})${d.durationMin != null ? ` · ${d.durationMin} min` : " · length not recorded"}${
          knee.end != null ? ` · knee ${knee.start ?? "—"}→${knee.end}/10` : " · knee not recorded"
        }`,
      );
      for (const ex of v.exercises) {
        const planned = plannedText(ex.planned);
        const tag = [ex.variantName, ex.record?.equipment ? `on ${ex.record.equipment}` : null, ex.substitutedFor ? `instead of ${ex.substitutedFor.name}` : null].filter(Boolean).join("; ");
        if (ex.skipped) L.push(`    ${ex.name}: skipped${ex.skipReason ? ` (${ex.skipReason})` : ""}`);
        else if (ex.sets.length) L.push(`    ${ex.name}${tag ? ` [${tag}]` : ""}: ${ex.sets.map((s) => s.text + (s.extra ? " (extra)" : "")).join(" | ")}${planned ? ` (planned ${planned})` : ""}`);
        else if (planned) L.push(`    ${ex.name}: not done (planned ${planned})`);
      }
      if (config.check.sessions.includes(d.sessionKey as SessionKey) && sessionModeOrFull(d) === "full") {
        const s = stairsWord(d.stairsNextAm);
        L.push(`    Next morning: ${s ? `stairs ${s.toLowerCase()}` : r.logged_at < input.today ? "stairs check NOT ANSWERED" : "stairs check due tomorrow"}${d.symptomsNextAm ? `, ${SYMPTOM[d.symptomsNextAm]}` : s ? ", symptoms not answered" : ""}`);
      }
      if (d.notes) L.push(`    Notes: ${d.notes}`);
    } else if (isRunLog(r)) {
      const k = parseScore(r.data.run_am_knee);
      const a = parseScore(r.data.run_am_ankle);
      L.push(
        `- ${fmt(r.logged_at)} · Run ${r.data.run_dist || "?"} mi in ${r.data.run_time || "?"} · next morning ${k == null && a == null ? "NOT RECORDED" : `knee ${k ?? "—"}/10, ankle ${a ?? "—"}/10`}`,
      );
    } else if (isXtrainLog(r)) {
      L.push(
        `- ${fmt(r.logged_at)} · ${isWatchOnlyStrength(r.data) ? `Strength, watch only (no sets/weights recorded)` : r.data.modality}${r.data.duration ? ` · ${r.data.duration} min` : ""}`,
      );
    }
  }
  for (const w of recentWatch) {
    L.push(`- ${fmt(w.date)} · ${watchLabel(w)} on the watch, not logged in Volt · ${Math.round(w.minutes)} min${w.distanceMi ? ` · ${w.distanceMi} mi` : ""}`);
  }

  const trends = liftTrends(input.logs, input.sessions, config);
  if (trends.length) {
    L.push("");
    L.push("RECENT COMPARABLE SETS (same exercise and setup only)");
    for (const t of trends) {
      L.push(`- ${t.name}: ${t.entries.map((e) => `${fmt(e.date)} ${e.sets}`).join(" | ")}${t.otherSetup ? ` · earlier on a different/unrecorded setup: ${fmt(t.otherSetup.date)} ${t.otherSetup.sets}` : ""}`);
    }
  }

  L.push("");
  L.push("SUGGESTED NEXT STEP");
  if (input.decision) L.push(`${VERDICT_LABEL[input.decision.verdict]}: ${input.decision.reason}`);
  else L.push("No full gym session in this plan yet.");
  return L.join("\n");
}

function sessionModeOrFull(d: SessionLogData) {
  return d.mode ?? (d.sessionKey === "H1" ? "home" : d.sessionKey === "S1" ? "short" : "full");
}

export { compareKey };
