"use client";

// Train, from the coached plan (direction A, "the sheet"): the block's aim,
// this week as seven rows with each day's sessions (done ticked, today lit,
// key sessions marked), the coach's changes in red pen, the main lifts by
// week, and the coach's latest word on the week.

import { useMemo } from "react";
import { todayISO } from "@/lib/program";
import { blockWeekOf, hoursText, sheetMinutes, sheetWeek } from "@/lib/plan-view";
import { useApp } from "@/components/AppShell";
import { isRunLog, isSessionLog, isXtrainLog } from "@/lib/types";
import { PenNote, RewriteStatus, weekLine } from "@/components/plan/plan-bits";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayLabel = (iso: string) => `${DOW[new Date(`${iso}T12:00:00`).getDay()]} ${Number(iso.slice(8, 10))}`;

/** What she'd call a lift in a narrow table: "Bilateral Leg Press" → "Leg Press". */
const shortLift = (name: string) =>
  name
    .replace(/^Neutral-Grip Dumbbell Bench Press$/i, "DB Bench")
    .replace(/^Barbell Romanian Deadlift$/i, "RDL")
    .replace(/\b(Bilateral|Barbell|Machine)\s+/gi, "")
    .replace(/\bDumbbell\b/gi, "DB");

export default function PlanWeek() {
  const { plan, planConfig, logs } = useApp();
  const linked = new Set(plan.sessions.map((s) => s.logId).filter(Boolean));
  // Done but not in the plan (a workout she picked herself): shown, not hidden.
  const extraOn = (date: string) =>
    logs
      .filter((r) => r.logged_at.slice(0, 10) === date && !linked.has(r.id))
      .map((r) => (isSessionLog(r) ? (r.data.sessionLabel ?? `Gym ${r.session_key ?? ""}`.trim()) : isRunLog(r) ? "Run" : isXtrainLog(r) ? String(r.data.modality ?? "Activity") : "Workout"));
  const today = todayISO();
  const days = useMemo(() => sheetWeek(plan, today), [plan, today]);
  const block = plan.block;
  if (!block) return null;
  const week = blockWeekOf(block, today);
  const minutes = sheetMinutes(days);
  const hours = planConfig.week?.hours;
  // The coach's latest word, unless every change it made has been put back.
  const note = [...plan.rewrites]
    .filter((r) => r.status === "applied" && r.note && (!r.changes.length || r.changes.some((c) => !c.undone)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return (
    <div className="mb-6">
      <div className="text-[12px] text-muted">
        {block.name}
        {week ? ` · week ${week} of ${block.weeks}` : ""}
      </div>
      <div className="text-[12px] text-faint mt-1.5 leading-snug">{block.aim}</div>

      <div className="flex justify-between items-baseline mt-4">
        <span className="label">This week</span>
        <span className="label">
          {hoursText(minutes)}
          {hours ? ` · aim ${hours[0]}–${hours[1]}h` : ""}
        </span>
      </div>
      <div className="mt-1">
        {days.map((d) => {
          const isToday = d.date === today;
          const live = d.sessions;
          const allDone = live.some((s) => s.discipline !== "rest") && live.every((s) => s.discipline === "rest" || s.status === "done");
          const key = live.some((s) => s.key);
          return (
            <div
              key={d.date}
              className={`border-b border-line py-2 ${isToday ? "bg-surface -mx-2 px-2 shadow-[inset_3px_0_0_var(--accent)]" : ""}`}
            >
              <div className="grid grid-cols-[58px_1fr_auto] gap-2 items-baseline">
                <span className={`display text-[14px] tracking-[0.04em] ${isToday ? "text-accent" : live.every((s) => s.discipline === "rest") ? "text-faint" : "text-ink"}`}>
                  {dayLabel(d.date)}
                </span>
                <span className="text-[13px] leading-snug">
                  {live.length === 0 && !extraOn(d.date).length && <span className="text-faint">Nothing planned</span>}
                  {live.map((s, i) => (
                    <span key={s.id} className={s.discipline === "rest" ? "text-faint" : s.status === "missed" ? "text-stop line-through decoration-stop" : "text-ink"}>
                      {i > 0 ? " · " : ""}
                      {weekLine(s)}
                      {s.status === "partial" ? " (part)" : ""}
                    </span>
                  ))}
                  {extraOn(d.date).map((name, i) => (
                    <span key={`x${i}`} className="text-ink">
                      {live.length || i > 0 ? " · " : ""}
                      {name} <span className="text-accent">✓</span> <span className="text-faint text-[11px]">not planned</span>
                    </span>
                  ))}
                </span>
                <span className="label !tracking-[0.1em]">
                  {isToday ? <span className="text-accent">Today</span> : allDone ? <span className="text-accent">✓</span> : key ? <span className="text-accent">Key</span> : null}
                </span>
              </div>
              {d.marks.map((m) => (
                <div key={`${m.rewriteId}-${m.index}`} className="ml-[66px]">
                  <PenNote mark={m} compact />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <RewriteStatus />

      {block.lifts.length > 0 && (
        <>
          <div className="label mt-5">Main lifts by week</div>
          <div
            className="num text-[11px] mt-2 grid gap-x-1.5 gap-y-1.5 items-baseline"
            style={{ gridTemplateColumns: `minmax(0,1.5fr) repeat(${block.weeks}, minmax(0,1fr))` }}
          >
            <span className="text-faint">lb</span>
            {Array.from({ length: block.weeks }, (_, i) => (
              <span key={i} className={i + 1 === week ? "text-accent" : "text-faint"}>
                W{i + 1}
              </span>
            ))}
            {block.lifts.map((l) => (
              <div key={l.exerciseId ?? l.name} className="contents">
                <span className="font-sans text-[12px] text-ink truncate" title={l.name}>{shortLift(l.name)}</span>
                {l.byWeek.map((t, i) => (
                  <span key={i} className={i + 1 === week ? "text-accent" : week && i + 1 < week ? "text-faint" : "text-ink"}>
                    {t.replace(/\s*lb\b/g, "").replace(/\s*assist(ance)?\b/i, "")}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {note?.note && (
        <div className="border border-line p-3 mt-5">
          <div className="label">
            Coach ·{" "}
            {new Date(note.createdAt).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(",", "")}
          </div>
          <div className="text-[13px] text-ink mt-1.5 leading-snug">{note.note}</div>
        </div>
      )}
    </div>
  );
}
