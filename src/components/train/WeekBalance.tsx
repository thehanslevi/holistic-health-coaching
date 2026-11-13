"use client";

import { useState } from "react";
import { computeCycle, dayGlyph, dayLine, nextMove, weekDays, weekMix, weekMonday, weekRange, type WeekDay } from "@/lib/analytics";
import { ROLLING_TARGETS, todayISO } from "@/lib/program";
import { nextWorkout } from "@/lib/schedule";
import { useApp } from "@/components/AppShell";
import HistoryOverlay from "@/components/today/HistoryOverlay";

// Weekly training mix — the shape she trains in, not a rolling-adherence grade.
// The day strip says what each moved day was, so a day that fills no row (a
// yoga class) is still visible: S fills Strength, A fills Aerobic, anything
// else shows its own first letter in outline.
// Strength and Rest fill against the plan; Aerobic is a bare count with no
// target (no SHORT/MET scoring). The ‹ › pager steps back through calendar weeks; "See all weeks"
// opens the full history. The goal-aware NEXT nudge only shows for this week.

// target null: counted, no quota (aerobic, since 2026-11-12).
type Row = { label: string; done: number; target: number | null };

export default function WeekBalance() {
  const { logs, planConfig, sessions, moves, watch } = useApp();
  const [offset, setOffset] = useState(0); // 0 = this week, negative = back
  const [historyOpen, setHistoryOpen] = useState(false);

  const mix = weekMix(logs, weekMonday(offset), new Date(), watch);
  const isCurrent = offset === 0;
  const labels = Object.fromEntries(Object.entries(sessions).map(([k, s]) => [k, s.label]));
  const days = weekDays(logs, weekMonday(offset), new Date(), watch, labels);
  const moved = days.filter((d) => d.items.length);

  // NEXT is forward-looking — compute it from the current week only, blending the
  // rolling rotation (which session is next) with this week's actual counts.
  const rolling = computeCycle(logs);
  const cur = isCurrent ? mix : weekMix(logs, weekMonday(0), new Date(), watch);
  const next = isCurrent
    ? nextWorkout({ logs, sessions, config: planConfig, moves, today: todayISO() })
    : null;
  const move = isCurrent
    ? nextMove(
        {
          ...rolling,
          strengthDone: cur.strengthDone,
          runsDone: cur.runsDone,
          aerobicDone: cur.aerobicDone,
          zone2Done: cur.zone2Done,
        },
        new Date(),
        next
          ? { label: next.label, home: planConfig.homeSession ? sessions[planConfig.homeSession]?.label : null }
          : undefined,
        planConfig.schedule.minHoursBetween,
      )
    : null;

  const rows: Row[] = [
    { label: "Strength", done: mix.strengthDone, target: planConfig.schedule.strengthPerWeek },
    { label: "Aerobic", done: mix.aerobicDone, target: null },
    // Rest is a floor (at least one recovery day), so it fills to the target
    // and stops: extra rest days aren't a score to beat.
    { label: "Rest", done: Math.min(mix.restDays, ROLLING_TARGETS.recovery), target: ROLLING_TARGETS.recovery },
  ];

  return (
    <>
      <div className="border border-line bg-surface mb-4">
        <div className="p-4">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setOffset((o) => o - 1)}
                aria-label="Previous week"
                className="display text-[16px] leading-none text-faint hover:text-accent cursor-pointer"
              >
                ‹
              </button>
              <span className="label !text-ink !tracking-[0.08em]">{mix.label}</span>
              <button
                onClick={() => setOffset((o) => Math.min(0, o + 1))}
                aria-label="Next week"
                disabled={isCurrent}
                className={`display text-[16px] leading-none cursor-pointer ${
                  isCurrent ? "text-surface-3 cursor-default" : "text-faint hover:text-accent"
                }`}
              >
                ›
              </button>
            </div>
            <span className="num text-[11px] text-faint">
              {isCurrent ? weekRange(mix.weekStart) : `moved ${mix.activeDays} of 7 days`}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => (
              <DayCell key={d.date} day={d} />
            ))}
          </div>
          {moved.length > 0 && (
            <div className="mt-2.5 flex flex-col gap-1">
              {moved.map((d) => (
                <div key={d.date} className="flex gap-2 text-[12px] leading-snug">
                  <span className="num text-faint w-8 shrink-0">{d.dow}</span>
                  <span className="text-muted min-w-0">{dayLine(d)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="h-4" />

          <div className="flex flex-col gap-3">
            {rows.map((r) => {
              const slots = Math.max(r.done, r.target ?? 0);
              return (
                <div key={r.label} className="flex items-center gap-3">
                  <span className="display text-ink text-[13px] tracking-[0.04em] w-[64px] shrink-0">
                    {r.label.toUpperCase()}
                  </span>
                  <div className="flex gap-1.5 flex-1">
                    {Array.from({ length: slots }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-2.5 flex-1 max-w-6 ${
                          i < r.done
                            ? "bg-accent"
                            : r.target != null && i < r.target
                              ? "border border-line"
                              : "border border-dashed border-line/50"
                        }`}
                      />
                    ))}
                  </div>
                  <span className="num text-[12px] text-faint w-9 text-right shrink-0">
                    {r.target == null ? r.done : `${r.done}/${r.target}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {move && (
          <div className="border-t border-line px-4 py-3 flex items-start gap-2.5">
            <span className="display text-[11px] tracking-[0.08em] text-accent-ink bg-accent px-1.5 py-0.5 shrink-0 mt-0.5">
              NEXT
            </span>
            <div className="text-[12.5px] text-muted leading-snug">{move.text}</div>
          </div>
        )}

        <button
          onClick={() => setHistoryOpen(true)}
          className="w-full border-t border-line py-2.5 display text-[12px] tracking-[0.08em] text-accent hover:bg-surface-2 cursor-pointer transition-colors"
        >
          See all weeks →
        </button>
      </div>

      {historyOpen && <HistoryOverlay onClose={() => setHistoryOpen(false)} />}
    </>
  );
}

function DayCell({ day }: { day: WeekDay }) {
  const g = dayGlyph(day);
  const box = g
    ? g.counted
      ? "bg-accent text-accent-ink"
      : "border border-accent text-accent"
    : day.isFuture
      ? "border border-dashed border-line"
      : day.isToday
        ? "border border-dashed border-line-strong"
        : "border border-line";
  const said = g ? dayLine(day) : day.isFuture ? "still to come" : day.isToday ? "nothing yet today" : "rest";
  return (
    <div className="text-center" role="img" aria-label={`${day.dow}: ${said}`}>
      <div aria-hidden className={`num text-[10px] ${day.isToday ? "text-ink" : g ? "text-accent" : "text-faint"}`}>{day.dow[0]}</div>
      {/* .display uppercases; keep "Sa" (sauna) from reading as "SA". */}
      <div
        aria-hidden
        style={{ textTransform: "none" }}
        className={`mt-1 h-[22px] flex items-center justify-center display text-[12px] leading-none whitespace-nowrap ${box}`}
      >
        {g?.letter}
      </div>
    </div>
  );
}
