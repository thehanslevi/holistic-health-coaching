"use client";

// Today's week, from the plan (2026-11-23): replaces the old rotation week card,
// which counted only what was done and spoke for a rotation the plan had
// replaced ("NEXT: Full Body A" under a plan that said B). Each day shows its
// planned sessions, plus anything she did that wasn't planned, and her steps.
// 2026-12-10, her ask: no crossed-out "missed" days and no 0/3 when the week
// shifts. A session that didn't happen just stays quiet; under the days, what's
// done and what's still ahead.

import { useMemo } from "react";
import { todayISO } from "@/lib/program";
import { sheetWeek, workoutKeyOf, type PlanSession } from "@/lib/plan-view";
import { kindOf, mondayOfISO } from "@/lib/week-plan";
import { isRunLog, isSessionLog, isXtrainLog, type HealthRow, type LogRow } from "@/lib/types";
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

export default function PlanWeekStrip({ health = [] }: { health?: HealthRow[] }) {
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

  const steps = new Map(health.filter((h) => h.steps != null).map((h) => [h.date, h.steps as number]));

  // What's done this week and what's still ahead (today on), by kind. Sessions
  // whose day has passed aren't counted against her.
  const all = days.flatMap((d) => d.sessions).filter((s) => s.discipline !== "rest");
  const isDone = (s: PlanSession) => s.status === "done" || s.status === "partial";
  const kinds = [
    { label: "Strength", is: (k: string) => k === "strength" },
    { label: "Run", is: (k: string) => k === "run" },
    { label: "Ride", is: (k: string) => k === "ride" },
    { label: "Swim", is: (k: string) => k === "swim" || k === "rideOrSwim" },
    { label: "Other", is: (k: string) => !["strength", "run", "ride", "swim", "rideOrSwim"].includes(k) },
  ];
  const tally = (pick: (s: PlanSession) => boolean) =>
    kinds
      .map((k) => ({ label: k.label, n: all.filter((s) => pick(s) && k.is(kindOf(s, countsAs))).length }))
      .filter((r) => r.n > 0);
  const done = tally(isDone);
  const ahead = tally((s) => !isDone(s) && s.date >= today);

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
                const cls =
                  s.discipline === "rest"
                    ? "text-faint"
                    : isDone(s)
                      ? "bg-accent text-accent-ink"
                      : d.date < today
                        ? "border border-line text-faint"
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
              {steps.has(d.date) && d.date <= today && (
                <div className="num text-[10px] text-center text-muted mt-1.5" title={`${steps.get(d.date)!.toLocaleString("en-US")} steps`}>
                  {Math.round(steps.get(d.date)! / 1000)}k
                </div>
              )}
            </div>
          );
        })}
      </div>
      {[
        { label: "Done", rows: done },
        { label: "Ahead", rows: ahead },
      ]
        .filter((g) => g.rows.length > 0)
        .map((g) => (
          <div key={g.label} className="flex flex-wrap gap-x-3 gap-y-1 mt-2 first-of-type:mt-3 text-[12px] text-muted">
            <span className="label !tracking-[0.1em] w-12">{g.label}</span>
            {g.rows.map((r) => (
              <span key={r.label}>
                {r.label} <span className="num text-ink">{r.n}</span>
              </span>
            ))}
          </div>
        ))}
      <div className="text-[11px] text-faint mt-2">
        <span className="inline-block w-2 h-2 bg-accent mr-1 align-middle" />
        done · <span className="inline-block w-2 h-2 bg-ink mr-1 ml-1 align-middle" />
        done, not planned · 12k = steps that day
      </div>
    </div>
  );
}
