"use client";

// Today, from the coached plan (direction A, "the sheet"): each session of the
// day with its minutes, why it sits here, the lifts numbered in the coach's
// order with their targets, care before and after, and one Start. Changes the
// coach made since show in red pen, each with "put it back".

import { runningOnHold } from "@/lib/holds";
import { useMemo } from "react";
import { todayISO } from "@/lib/program";
import { addDaysISO, mondayOfISO } from "@/lib/week-plan";
import { blockWeekOf, effortOf, hoursText, redPen, type PlanSession } from "@/lib/plan-view";
import { useApp } from "@/components/AppShell";
import { PenNote, RewriteStatus, placeOf } from "@/components/plan/plan-bits";

const shortTarget = (t: string) => t.replace(/\s*lb\b/g, "").replace(/\s*per hand\b/, "/hand");

function Lifts({ s }: { s: PlanSession }) {
  const lifts = s.lifts ?? [];
  const before = (s.care ?? []).filter((c) => c.when === "before");
  const after = (s.care ?? []).filter((c) => c.when !== "before");
  const care = (list: typeof before) => list.map((c) => (c.dose ? `${c.name} (${c.dose})` : c.name)).join(", ");
  return (
    <>
      {before.length > 0 && <div className="label !tracking-[0.08em] mt-2.5">Before · {care(before)}</div>}
      <div className="mt-1.5">
        {lifts.map((l, i) => {
          const dose = `${l.sets}×${l.reps.replace(/\s*reps?\b/, "")} · ${shortTarget(l.target)}`;
          // A long dose ("1×6–8 per side · Bodyweight") goes under the name
          // rather than squeezing it into a narrow column.
          const long = dose.length > 18;
          return (
            <div key={`${l.exerciseId ?? l.name}-${i}`} className={`grid ${long ? "grid-cols-[22px_1fr]" : "grid-cols-[22px_1fr_auto]"} gap-2 py-1.5 border-b border-line items-baseline`}>
              <span className="num text-faint text-[11px]">{String(i + 1).padStart(2, "0")}</span>
              <span className={`text-[13px] leading-snug ${l.core ? "text-ink" : "text-muted"}`}>
                {l.name}
                {l.core && <span className="text-accent ml-1.5 text-[10px] align-middle">■</span>}
                {long && <span className="num block text-[12px] text-ink mt-0.5">{dose}</span>}
                {l.why && <span className="block text-[11px] text-faint mt-0.5">{l.why}</span>}
              </span>
              {!long && <span className="num text-[12px] text-ink whitespace-nowrap">{dose}</span>}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between items-baseline gap-3 mt-2">
        <span className="label !tracking-[0.08em]">{after.length ? `After · ${care(after)}` : ""}</span>
        {lifts.some((l) => l.core) && (
          <span className="text-[11px] text-faint whitespace-nowrap">
            <span className="text-accent">■</span> stays if short on time
          </span>
        )}
      </div>
    </>
  );
}

const STATUS: Partial<Record<PlanSession["status"], { text: string; cls: string }>> = {
  done: { text: "Done", cls: "text-accent" },
  partial: { text: "Partly done", cls: "text-hold" },
  missed: { text: "Missed", cls: "text-stop" },
};

/** Any workout, whatever the plan says (2026-11-23, her ask): this week's
 *  other planned sessions, either gym workout, a run or another activity.
 *  Whatever she logs is matched to the plan afterwards. */
function SomethingElse() {
  const { plan, planConfig, sessions, goTrain } = useApp();
  const workouts = plan.workouts ?? [];
  const today = todayISO();
  const monday = mondayOfISO(today);
  const sunday = addDaysISO(monday, 6);
  const others = plan.sessions
    // With the four workouts below, this week's strength days needn't repeat them.
    .filter((s) => s.status === "planned" && s.discipline !== "rest" && !(workouts.length && s.discipline === "strength") && s.date !== today && s.date >= monday && s.date <= sunday)
    .sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot);
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
  const chip = "display text-[12px] tracking-[0.06em] border border-line-strong text-ink px-2.5 py-1.5 cursor-pointer hover:border-accent hover:text-accent transition-colors";
  return (
    <div className="mt-5">
      <div className="label">Or do something else</div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {others.map((s) => (
          <button key={s.id} className={chip} onClick={() => goTrain({ type: "planned", sessionId: s.id })}>
            {s.discipline === "strength" ? s.title : s.discipline === "run" ? `Run ${s.minutes ?? ""}`.trim() : (s.activity ?? s.title)} · {day(s.date)}
          </button>
        ))}
        {workouts.length
          ? workouts.map((w) => (
              <button key={w.key} className={chip} onClick={() => goTrain({ type: "workout", key: w.key })}>
                {w.title}
              </button>
            ))
          : planConfig.sequence.map((k) => (
              <button key={k} className={chip} onClick={() => goTrain({ type: "session", sessionKey: k })}>
                {sessions[k]?.label ?? `Gym ${k}`}
              </button>
            ))}
        {/* Not offered while running is on hold (her PT plan, 2026-12-10).
            A run she does anyway is still logged from Today's Log run. */}
        {!runningOnHold() && (
          <button className={chip} onClick={() => goTrain({ type: "run" })}>
            A run
          </button>
        )}
        <button className={chip} onClick={() => goTrain({ type: "xtrain" })}>
          Another activity
        </button>
      </div>
    </div>
  );
}

export default function PlanToday() {
  const { plan, planConfig, goTrain } = useApp();
  const today = todayISO();
  const countsAs = planConfig.week?.countsAs;
  const sessions = useMemo(() => plan.sessions.filter((s) => s.date === today).sort((a, b) => a.slot - b.slot), [plan.sessions, today]);
  const marks = useMemo(() => redPen(plan).filter((m) => m.date === today), [plan, today]);
  const week = blockWeekOf(plan.block, today);
  const training = sessions.filter((s) => s.discipline !== "rest");
  const firstDay = plan.sessions.reduce<string | null>((m, s) => (!m || s.date < m ? s.date : m), null);
  const minutes = training.reduce((m, s) => m + (s.minutes ?? 0), 0);

  return (
    <div className="mt-5">
      <div className="flex justify-between items-baseline gap-3">
        <span className="label">
          Today
          {training.length ? ` · ${training.length} session${training.length === 1 ? "" : "s"}${minutes ? ` · ${hoursText(minutes)}` : ""}` : ""}
        </span>
        {plan.block && week && (
          <span className="label">
            Week {week} of {plan.block.weeks}
          </span>
        )}
      </div>

      {!sessions.length && (
        <div className="text-[13px] text-muted mt-2">
          {firstDay && firstDay > today
            ? `Your plan starts ${new Date(`${firstDay}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })}.`
            : "Nothing planned today."}
        </div>
      )}

      {sessions.map((s, i) => {
        const mark = marks.find((m) => m.after?.id === s.id);
        const status = STATUS[s.status];
        const first = i === 0;
        const start = () => goTrain({ type: "planned", sessionId: s.id });
        if (s.discipline === "rest") {
          return (
            <div key={s.id} className="border-t-2 border-line-strong mt-1.5 pt-2.5">
              <div className="display-i text-[34px] text-ink">Rest</div>
              <div className="text-[13px] text-muted mt-1.5 leading-snug">{s.purpose}</div>
            </div>
          );
        }
        return (
          <div key={s.id} className={`${first ? "border-t-2 border-accent mt-1.5" : "border-t border-line-strong mt-4"} pt-2.5`}>
            <div className="flex justify-between items-baseline gap-3">
              <span className={`label ${s.key ? "!text-accent" : ""}`}>
                {i + 1} · {placeOf(s, countsAs)}
                {s.key ? " · key" : ""}
              </span>
              <span className="num text-[12px] text-muted">
                {status ? <span className={`label !tracking-[0.1em] ${status.cls} mr-2`}>{status.text}</span> : null}
                {s.minutes ? `${s.minutes} min` : ""}
              </span>
            </div>
            <div className={`display-i ${first ? "text-[34px]" : "text-[24px]"} text-ink mt-1.5`}>{s.title}</div>
            {s.discipline !== "strength" && (s.detail || effortOf(s)) && (
              <div className="text-[13px] text-muted mt-1.5 leading-snug">{s.detail}</div>
            )}
            {mark?.why !== s.purpose && <div className="text-[13px] text-muted mt-1.5 leading-snug">{s.purpose}</div>}
            {mark && <PenNote mark={mark} />}
            {s.discipline === "strength" && s.status === "planned" && <Lifts s={s} />}
            {s.status === "planned" &&
              (s.discipline === "strength" ? (
                <button
                  onClick={start}
                  className="display w-full mt-3 bg-accent text-accent-ink text-[15px] tracking-[0.08em] py-3 cursor-pointer hover:brightness-110 transition"
                >
                  Start {s.title} ›
                </button>
              ) : (
                <button onClick={start} className="label !text-muted hover:!text-ink mt-2.5 cursor-pointer">
                  Log {s.discipline === "run" ? "the run" : (s.activity ?? "it").toLowerCase()} ›
                </button>
              ))}
          </div>
        );
      })}

      {marks
        .filter((m) => m.kind === "removed")
        .map((m) => (
          <div key={`${m.rewriteId}-${m.index}`} className="border-t border-line mt-4 pt-2">
            <PenNote mark={m} />
          </div>
        ))}
      <RewriteStatus />
      <SomethingElse />
    </div>
  );
}
