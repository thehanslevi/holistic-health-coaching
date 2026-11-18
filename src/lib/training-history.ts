import { isRunLog, isXtrainLog, type LogRow } from "@/lib/types";

// What she has been doing outside the strength sessions, laid out for the
// coach before it plans: every run with its pace, heart rate and next-morning
// scores, and every other activity from her logs and her Watch.
//
// The coach could look these up with its tools, and on 2026-11-18 it misread
// them: it cited one bad September run as the knee's latest signal, called the
// runs since September unchecked when two had clean scores, and restarted her
// at 2 miles when she had been running 3 to 4 through Nov 4. Stated up front,
// the record can't be skimmed.
//
// Pure.

export type WatchWorkout = {
  type: string;
  local_date: string;
  started_at?: string | null;
  duration_s: number | null;
  avg_hr: number | null;
  distance_mi: number | null;
  log_id: string | null;
  status?: string | null;
  activity?: string | null;
};

const num = (v: unknown): number | null => {
  const n = Number(String(v ?? "").trim());
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
};

/** "27:30" or "27.5" or "27" → minutes. */
export function minutesOf(v: unknown): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (m) return m[3] != null ? Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 60 : Number(m[1]) + Number(m[2]) / 60;
  return num(s);
}

const pace = (min: number, mi: number) => {
  const p = min / mi;
  return `${Math.floor(p)}:${String(Math.round((p % 1) * 60)).padStart(2, "0")}/mi`;
};

export function runsText(logs: LogRow[], watch: WatchWorkout[], limit = 14): string {
  const runs = logs.filter(isRunLog).sort((a, b) => b.logged_at.localeCompare(a.logged_at)).slice(0, limit);
  if (!runs.length) return "HER RUNS: none logged.";
  const byLog = new Map(watch.filter((w) => w.log_id).map((w) => [w.log_id!, w]));
  const lines = runs.map((r) => {
    const d = r.data;
    const w = byLog.get(r.id);
    const mi = num(d.run_dist) ?? w?.distance_mi ?? null;
    const min = minutesOf(d.run_time) ?? (w?.duration_s ? w.duration_s / 60 : null);
    const parts = [r.logged_at];
    if (mi != null) parts.push(`${mi} mi`);
    if (min != null) parts.push(`${Math.round(min)} min`);
    if (mi && min) parts.push(pace(min, mi));
    if (w?.avg_hr) parts.push(`avg HR ${w.avg_hr}`);
    if (d.run_type) parts.push(d.run_type);
    const knee = num(d.run_am_knee);
    const ankle = num(d.run_am_ankle);
    parts.push(knee == null && ankle == null ? "no next-morning scores" : `next morning knee ${knee ?? "–"}/10, ankle ${ankle ?? "–"}/10`);
    if (d.run_gait_change) parts.push("gait changed mid-run");
    return `- ${parts.join(" · ")}`;
  });
  return [`HER RUNS (newest first, last ${runs.length}):`, ...lines].join("\n");
}

export function activityText(logs: LogRow[], watch: WatchWorkout[], sinceISO: string): string {
  const rows: { date: string; what: string; min: number | null; hr: number | null; from: string }[] = [];
  for (const r of logs) {
    if (!isXtrainLog(r) || r.logged_at < sinceISO) continue;
    rows.push({ date: r.logged_at, what: `${r.data.modality}${r.data.intensity ? ` (${r.data.intensity})` : ""}`, min: num(r.data.duration), hr: null, from: "logged" });
  }
  for (const w of watch) {
    if (w.log_id || w.local_date < sinceISO || w.status === "dismissed" || /run/i.test(w.type)) continue;
    rows.push({
      date: w.local_date,
      what: `Watch "${w.activity || w.type}"`,
      min: w.duration_s ? Math.round(w.duration_s / 60) : null,
      hr: w.avg_hr,
      from: "Watch, not logged in Volt",
    });
  }
  if (!rows.length) return `HER OTHER ACTIVITY since ${sinceISO}: none.`;
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return [
    `HER OTHER ACTIVITY since ${sinceISO} (newest first; build on what she already does):`,
    ...rows.map((x) => `- ${x.date} · ${x.what}${x.min ? ` · ${x.min} min` : ""}${x.hr ? ` · avg HR ${x.hr}` : ""} · ${x.from}`),
  ].join("\n");
}
