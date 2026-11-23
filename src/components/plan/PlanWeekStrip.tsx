"use client";

// Today's week, from the plan (2026-11-23): replaces the old rotation week card,
// which counted only what was done and spoke for a rotation the plan had
// replaced ("NEXT: Full Body A" under a plan that said B). Each day shows its
// planned sessions, done or missed, plus anything she did that wasn't planned;
// under it, how far through the week's sessions she is, aerobic included.

import { useMemo } from "react";
import { todayISO } from "@/lib/program";
import { sheetWeek, workoutKeyOf, type PlanSession } from "@/lib/plan-view";
import { kindOf, mondayOfISO } from "@/lib/week-plan";
import { isRunLog, isSessionLog, isXtrainLog, type LogRow } from "@/lib/types";
import { useApp } from "@/components/AppShell";

const DAY = ["M", "T", "W", "T", "F", "S", "S"];

/** Short name for a tile: "A", "Run", "Ride", "Swim", "Dance". */
function tileName(s: Pick<PlanSession, "discipline" | "title" | "activity">, kind: string): string {
  if (s.discipline === "strength") return workoutKeyOf(s.title) ?? "Lift";
  if (s.discipline === "rest") return "Rest";
  if (kind === "run") return "Run";
  if (kind === "ride") return "Ride";
  if (kind === "swim") return "Swim";
  return (s.activity ?? s.title).split(/\s+/)[0];
}

/** What a log was, as a tile, for a log the plan didn't have. */
function logTile(r: LogRow): string {
  if (isSessionLog(r)) return workoutKeyOf(r.data.sessionLabel) ?? (r.session_key && /^[A-Z]$/.test(r.session_key) ? r.session_key : "Lift");
  if (isRunLog(r)) return "Run";
  if (isXtrainLog(r)) return String(r.data.modality ?? "Other").split(/\s+/)[0];
  return "Log";
}

export default function PlanWeekStrip() {
  const { plan, planConfig, logs } = useApp();
  const today = todayISO();
  const countsAs = planConfig.week?.countsAs;
  const days = useMemo(() => sheetWeek(plan, today), [plan, today]);
  const monday = mondayOfISO(today);
  const linked = useMemo(() => new Set(plan.sessions.map((s) => s.logId).filter(Boolean)), [plan.sessions]);
  const extras = useMemo(
    () => logs.filter((r) => r.logged_at.slice(0, 10) >= monday && r.logged_at.slice(0, 10) <= days[6].date && !linked.has(r.id)),
    [logs, monday, days, linked],
  );

  // Planned against done, by kind, for the whole week.
  const all = days.flatMap((d) => d.sessions).filter((s) => s.discipline !== "rest");
  const count = (k: (x: string) => boolean) => {
    const of = all.filter((s) => k(kindOf(s, countsAs)));
    return { done: of.filter((s) => s.status === "done" || s.status === "partial").length, of: of.length };
  };
  const rows = [
    { label: "Strength", ...count((k) => k === "strength") },
    { label: "Runs", ...count((k) => k === "run") },
    { label: "Rides", ...count((k) => k === "ride") },
    { label: "Swims", ...count((k) => k === "swim" || k === "rideOrSwim") },
  ].filter((r) => r.of > 0);

  return (
    <div className="border border-line bg-surface p-3.5">
      <div className="flex justify-between items-baseline">
        <span className="label !text-ink">This week</span>
        <span className="num text-[11px] text-faint">
          {new Date(`${days[0].date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}–
          {new Date(`${days[6].date}T12:00:00`).toLocaleDateString("en-US", { day: "numeric" })}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1 mt-3">
        {days.map((d, i) => {
          const isToday = d.date === today;
          const dayExtras = extras.filter((r) => r.logged_at.slice(0, 10) === d.date);
          return (
            <div key={d.date} className={isToday ? "bg-surface-2 outline outline-1 outline-accent px-0.5 pb-1" : "px-0.5 pb-1"}>
              <div className={`label text-center !tracking-[0.08em] ${isToday ? "!text-accent" : ""}`}>{DAY[i]}</div>
              {d.sessions.map((s) => {
                const k = kindOf(s, countsAs);
                const done = s.status === "done" || s.status === "partial";
                const cls =
                  s.discipline === "rest"
                    ? "text-faint"
                    : done
                      ? "bg-accent text-accent-ink"
                      : s.status === "missed"
                        ? "border border-stop/60 text-stop line-through"
                        : "border border-line-strong text-muted";
                return (
                  <div key={s.id} className={`display text-[11px] text-center leading-none py-1 mt-1 ${cls}`}>
                    {tileName(s, k)}
                  </div>
                );
              })}
              {dayExtras.map((r) => (
                <div key={r.id} className="display text-[11px] text-center leading-none py-1 mt-1 bg-ink text-bg" title="Done, not in the plan">
                  {logTile(r)}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {rows.length > 0 && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 mt-3 text-[12px] text-muted">
          {rows.map((r) => (
            <span key={r.label}>
              {r.label}{" "}
              <span className="num text-ink">
                {r.done}/{r.of}
              </span>
            </span>
          ))}
        </div>
      )}
      <div className="text-[11px] text-faint mt-2">
        <span className="inline-block w-2 h-2 bg-accent mr-1 align-middle" />
        done · <span className="inline-block w-2 h-2 bg-ink mr-1 ml-1 align-middle" />
        done, not planned · <span className="text-stop line-through">missed</span>
      </div>
    </div>
  );
}
