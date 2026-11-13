"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { todayISO } from "@/lib/program";
import { sessionDuration } from "@/lib/program";
import { addDays, mondayOf, nextWorkout, weeklyFloor } from "@/lib/schedule";
import { decideNext, VERDICT_LABEL, type Decision } from "@/lib/decision";
import { doseHistory } from "@/lib/plan-history";
import { STAIRS_OPTIONS } from "@/lib/program";
import { Button, inputClass } from "@/components/ui";
import { useApp } from "@/components/AppShell";
import { dayLine, watchKind, weekDays } from "@/lib/analytics";
import { returnDecision, returnState, shortDay } from "@/lib/return";

// Today's lead: the next planned workout, how long it takes, and the three
// moves — start it, do the short version, or move it. Under it, the week
// against its floor (each session once, labelled as what it was) and, when the
// plan calls for one, the decision for the next full session.

const fmtDay = (iso: string, today: string) => {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};
const fmtTime = (ts: string) => new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export default function NextWorkout() {
  const { logs, sessions, planConfig, moves, refreshMoves, goTrain, activePhase, changes, watch } = useApp();
  const today = todayISO();
  const [moving, setMoving] = useState(false);
  const [pickDate, setPickDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Watch workouts with no Volt log, this week (shared with the week card).
  const loose = useMemo(() => watch.filter((w) => w.date >= mondayOf(today)), [watch, today]);

  const next = useMemo(
    () => nextWorkout({ logs, sessions, config: planConfig, moves, today, now: new Date() }),
    [logs, sessions, planConfig, moves, today],
  );
  const floor = useMemo(
    () =>
      weeklyFloor({
        logs,
        config: planConfig,
        weekStart: mondayOf(today),
        watchStrength: loose.filter((w) => watchKind(w) === "strength").map((w) => ({ key: w.key, date: w.date })),
        labels: Object.fromEntries(Object.entries(sessions).map(([k, s]) => [k, s.label])),
      }),
    [logs, planConfig, loose, sessions, today],
  );
  // Back after a break (7+ days with no strength from any source), and what
  // she did yesterday: both said quietly on the card (Hannah's pick, 11-13).
  const ret = useMemo(() => returnState({ logs, watch, today }), [logs, watch, today]);
  const yesterday = useMemo(() => {
    const y = addDays(today, -1);
    const labels = Object.fromEntries(Object.entries(sessions).map(([k, s]) => [k, s.label]));
    const d = weekDays(logs, mondayOf(y), new Date(), watch, labels).find((x) => x.date === y);
    return d && d.items.length ? dayLine(d) : null;
  }, [logs, watch, sessions, today]);
  const homeKey = planConfig.homeSession;
  // The short version: a dedicated short workout, or the next workout's core
  // (Tier A) lifts only.
  const shortKey = planConfig.shortSession ?? (planConfig.shortCoreOnly ? next.sessionKey : null);
  const shortMin = planConfig.shortSession
    ? next.shortMinutes
    : planConfig.shortCoreOnly
      ? sessionDuration(sessions[next.sessionKey]?.exercises ?? []).essential
      : null;
  const fullMin = planConfig.schedule.targetMinutes ? planConfig.schedule.targetMinutes.join("–") : String(next.minutes);
  const homeMin = homeKey ? sessionDuration(sessions[homeKey]?.exercises ?? []).normal : null;

  const move = async (to: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/schedule", {
        method: "POST",
        body: JSON.stringify({ to_date: to, from_date: next.date, session_key: next.sessionKey }),
      });
      await refreshMoves();
      setMoving(false);
      setPickDate("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't move it.");
    } finally {
      setBusy(false);
    }
  };

  const since = activePhase?.activated_on ?? activePhase?.started_on ?? null;
  const decision = useMemo(() => {
    const full = sessions[planConfig.fullSession];
    if (!full) return null;
    const { lastDoseChange, lastLadderChange } = doseHistory(changes, activePhase?.id ?? null, planConfig.fullSession);
    const d = decideNext({ logs, full, config: planConfig, since, lastDoseChange, lastLadderChange, today, next: sessions[next.sessionKey] });
    return returnDecision(d, ret);
  }, [logs, sessions, planConfig, changes, activePhase?.id, since, today, next.sessionKey, ret]);

  const whyLine = ret.returning && ret.lastDate
    ? `first since ${shortDay(ret.lastDate)}`
    : next.why === "moved"
      ? `moved${next.movedFrom ? ` from ${fmtDay(next.movedFrom, today)}` : ""}`
      : next.why === "spacing" && next.opensAt
        ? `opens ${fmtTime(next.opensAt)}, ${planConfig.schedule.minHoursBetween}h after the last`
        : next.why === "preferred"
          ? "your next preferred day"
          : next.opensAt
            ? `from ${fmtTime(next.opensAt)}`
            : null;

  return (
    <>
      <div className="mt-4 border border-line-strong bg-surface p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="label">Next workout</span>
          {whyLine && <span className={`label ${ret.returning ? "!text-accent" : "!text-faint"}`}>{whyLine}</span>}
        </div>
        <div className="display-i text-[34px] text-ink leading-[0.95] mt-2">{next.label}</div>
        <div className="label !text-muted mt-2">
          {fmtDay(next.date, today).toUpperCase()} · ≈{fullMin} MIN
        </div>
        {yesterday && <div className="text-[12px] text-faint mt-2">Yesterday: {yesterday}</div>}

        <Button
          size="lg"
          className="mt-4"
          onClick={() => goTrain({ type: "session", sessionKey: next.sessionKey, mode: "full" })}
        >
          Start workout →
        </Button>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Button
            variant="secondary"
            size="md"
            disabled={!shortKey}
            onClick={() => shortKey && goTrain({ type: "session", sessionKey: shortKey, mode: "short" })}
          >
            {planConfig.shortCoreOnly && !planConfig.shortSession ? "Core only" : "Short version"}
            {shortMin != null ? ` · ${shortMin}m` : ""}
          </Button>
          <Button variant="secondary" size="md" onClick={() => setMoving((m) => !m)}>
            {moving ? "Cancel" : "Move it"}
          </Button>
        </div>

        {moving && (
          <div className="mt-3 border-t border-line pt-3">
            <div className="label !text-[9px] mb-2">Move the next workout to</div>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3].map((n) => {
                const d = addDays(next.date >= today ? next.date : today, n);
                return (
                  <button
                    key={n}
                    disabled={busy}
                    onClick={() => move(d)}
                    className="display text-[12px] tracking-[0.06em] border border-line-strong text-ink px-2.5 py-1.5 cursor-pointer hover:border-accent hover:text-accent"
                  >
                    {fmtDay(d, today)}
                  </button>
                );
              })}
              <input
                type="date"
                min={today}
                value={pickDate}
                onChange={(e) => setPickDate(e.target.value)}
                className={`${inputClass} !py-1.5 !px-2 !text-[12px] w-[9.5rem]`}
              />
              {pickDate && (
                <Button size="sm" disabled={busy} onClick={() => move(pickDate)}>
                  Move
                </Button>
              )}
            </div>
            <div className="text-[11px] text-faint mt-2 leading-snug">
              Moves this workout. It doesn&apos;t add one, and nothing carries over to next week.
            </div>
            {err && <div className="text-[12px] text-stop mt-1.5">{err}</div>}
          </div>
        )}

        {homeKey && (
          <button
            onClick={() => goTrain({ type: "session", sessionKey: homeKey, mode: "home" })}
            className="text-[12px] text-muted hover:text-accent mt-3 cursor-pointer text-left"
          >
            Can&apos;t get to the gym? <span className="text-accent">Home fallback{homeMin ? ` · ≈${homeMin} min` : ""} →</span>
          </button>
        )}

        {/* The week against its floor. Each session counts once and says what it was. */}
        <div className="mt-4 pt-3 border-t border-line">
          <div className="flex items-baseline justify-between">
            <span className="label">Strength this week</span>
            <span className={`stat-num text-[20px] ${floor.met ? "text-accent" : "text-ink"}`}>
              {floor.done}
              <span className="text-faint text-[14px]">/{floor.target}</span>
            </span>
          </div>
          <div className="flex gap-1 mt-2">
            {Array.from({ length: Math.max(floor.target, floor.done) }).map((_, i) => {
              const c = floor.counted[i];
              return (
                <span
                  key={i}
                  className={`flex-1 h-1.5 ${
                    !c ? "bg-surface-3" : c.mode === "full" ? "bg-accent" : "bg-muted"
                  }`}
                />
              );
            })}
          </div>
          {floor.counted.length > 0 && (
            <div className="text-[11px] text-faint mt-2">
              {floor.counted
                .map((c) => `${fmtDay(c.date, today)} ${c.mode === "full" ? "full" : c.mode === "watch" ? "watch only" : c.mode}`)
                .join(" · ")}
            </div>
          )}
        </div>
      </div>

      {decision && <DecisionCard decision={decision} />}
    </>
  );
}

// ─── The decision for the next full session ───────────────────────────────────

const TONE: Record<Decision["verdict"], string> = {
  progress: "bg-accent text-accent-ink",
  repeat: "border border-line-strong text-ink",
  reduce: "bg-hold text-bg",
  hold: "border border-hold text-hold",
};

function DecisionCard({ decision }: { decision: Decision }) {
  const { refreshPhase, refreshChanges } = useApp();
  const stamp = `${decision.verdict}|${decision.lastComparable?.id ?? "none"}|${
    decision.change?.kind === "ladder" ? decision.change.step.key : decision.change?.kind === "weight" ? `${decision.change.exerciseId}:${decision.change.toLb}` : ""
  }`;
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    try {
      setDone(localStorage.getItem("volt_decision_confirmed"));
    } catch {
      /* storage unavailable: just show the button */
    }
  }, []);
  const confirmed = done === stamp;

  const confirm = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body =
        decision.change?.kind === "weight"
          ? { action: "apply_weight", exercise_id: decision.change.exerciseId, to_target: decision.change.toTarget, reason: decision.reason }
          : decision.change?.kind === "ladder"
          ? { action: "apply_step", step_key: decision.change.step.key, reason: decision.reason }
          : decision.change?.kind === "undo"
            ? { action: "undo", change_id: decision.change.changeId, reason: decision.reason }
            : { action: "acknowledge", verdict: decision.verdict, reason: decision.reason };
      await api("/api/decision", { method: "POST", body: JSON.stringify(body) });
      try {
        localStorage.setItem("volt_decision_confirmed", stamp);
      } catch {
        /* fine */
      }
      setDone(stamp);
      await Promise.all([refreshPhase(), refreshChanges()]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save that.");
    } finally {
      setBusy(false);
    }
  };

  const last = decision.lastComparable;
  const stairs = last?.stairs ? STAIRS_OPTIONS.find((o) => o.value === last.stairs)?.label.toLowerCase() : null;

  return (
    <div className="mt-3 border border-line p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="label">Next full session</span>
        <span className={`display text-[11px] tracking-[0.1em] px-2 py-0.5 ${TONE[decision.verdict]}`}>
          {VERDICT_LABEL[decision.verdict]}
        </span>
      </div>
      <div className="text-[13px] text-ink leading-snug mt-2">{decision.reason}</div>
      {last && (
        <div className="text-[11px] text-faint mt-2">
          Last comparable: {new Date(`${last.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · stairs{" "}
          {stairs ?? "not answered"}
          {last.symptoms ? ` · ${last.symptoms === "none" ? "no symptoms" : last.symptoms === "mild" ? "mild symptoms" : "more than mild"}` : ""}
        </div>
      )}
      {decision.verdict !== "hold" && last &&
        (confirmed ? (
          <div className="label !text-accent mt-3">Confirmed ✓</div>
        ) : (
          <div className="flex gap-2 mt-3">
            <Button size="sm" onClick={confirm} disabled={busy}>
              {busy
                ? "…"
                : decision.change?.kind === "weight"
                  ? `Use ${decision.change.toTarget} next time`
                  : decision.change?.kind === "ladder"
                  ? "Add this step"
                  : decision.change?.kind === "undo"
                    ? "Step back"
                    : "Confirm"}
            </Button>
          </div>
        ))}
      {err && <div className="text-[12px] text-stop mt-2">{err}</div>}
    </div>
  );
}
