"use client";

import { useEffect, useState } from "react";
import {
  PHASE,
  PHASE_DATES,
  SESSION_ORDER,
  type Session,
  type SessionKey,
} from "@/lib/program";
import { plannedWorkout, sessionKeyFor } from "@/lib/plan-view";
import PlanWeek from "@/components/plan/PlanWeek";
import { phaseDateRange, phaseLabel } from "@/lib/phase-format";
import { Card, Segmented, SectionLabel } from "@/components/ui";
import SessionLogger from "@/components/train/SessionLogger";
import RunHub from "@/components/train/RunHub";
import XtrainLogger from "@/components/train/XtrainLogger";
import HistoryList from "@/components/train/HistoryList";
import ProgramReview from "@/components/train/ProgramReview";
import ProgramView from "@/components/train/ProgramView";
import PlansView from "@/components/train/PlansView";
import type { SessionMode } from "@/lib/types";
import { useApp } from "@/components/AppShell";

type Screen =
  | { name: "home" }
  | { name: "session"; key: SessionKey; date?: string; mode?: SessionMode; fromPlan?: { id: string | null; workout: Session } }
  | { name: "run"; date?: string }
  | { name: "xtrain"; date?: string }
  | { name: "program-review" }
  | { name: "program" }
  | { name: "plans" };

export default function TrainView() {
  const { trainIntent, consumeTrainIntent, tab, activePhase, planConfig, sessions, plan } = useApp();
  // The active plan's workouts, by role. Everything else stays reachable below.
  const rotation = planConfig.sequence.length ? planConfig.sequence : [planConfig.fullSession];
  const roles = [
    ...rotation.map((key) => ({ key, role: rotation.length > 1 ? `Gym ${key}` : "Gym", mode: "full" as SessionMode })),
    ...(planConfig.shortSession ? [{ key: planConfig.shortSession, role: "Short", mode: "short" as SessionMode }] : []),
    ...(planConfig.homeSession ? [{ key: planConfig.homeSession, role: "Home", mode: "home" as SessionMode }] : []),
    // Her PT plan's gym block (2026-12-10), on its own for a short gym visit.
    ...(rotation.includes("P1") ? [] : [{ key: "P1" as SessionKey, role: "PT", mode: "full" as SessionMode }]),
  ];
  const inPlan = new Set(roles.map((r) => r.key));
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [section, setSection] = useState<"start" | "history">("start");
  const [showEarlier, setShowEarlier] = useState(false);

  // Quick actions from Today / Calendar land here with an intent
  useEffect(() => {
    if (tab === "train" && trainIntent) {
      const intent = consumeTrainIntent();
      if (!intent) return;
      if (intent.type === "session")
        setScreen({ name: "session", key: intent.sessionKey as SessionKey, date: intent.date, mode: intent.mode });
      else if (intent.type === "planned") {
        // A session from the coached plan: strength opens the logger on its
        // lifts; a run or an activity opens its logger on that day.
        const ps = plan.sessions.find((s) => s.id === intent.sessionId);
        if (!ps) return;
        if (ps.discipline === "strength") {
          const key = sessionKeyFor(ps.title, planConfig.sequence, planConfig.fullSession);
          // Logged on the day she does it, whatever day the plan had it.
          setScreen({ name: "session", key, mode: "full", fromPlan: { id: ps.id, workout: plannedWorkout(ps, sessions) } });
        } else if (ps.discipline === "run") setScreen({ name: "run" });
        else setScreen({ name: "xtrain" });
      } else if (intent.type === "workout") {
        // Any of the four workouts, picked by her; matched to the plan after.
        const w = plan.workouts?.find((x) => x.key === intent.key);
        if (!w) return;
        const key = sessionKeyFor(w.title, planConfig.sequence, planConfig.fullSession);
        setScreen({ name: "session", key, mode: "full", fromPlan: { id: null, workout: plannedWorkout({ title: w.title, purpose: "", lifts: w.lifts }, sessions) } });
      } else if (intent.type === "run") setScreen({ name: "run", date: intent.date });
      else setScreen({ name: "xtrain", date: intent.date });
    }
  }, [tab, trainIntent, consumeTrainIntent, plan.sessions, plan.workouts, planConfig.sequence, planConfig.fullSession, sessions]);

  if (screen.name === "session")
    return (
      <SessionLogger
        sessionKey={screen.key}
        initialDate={screen.date}
        mode={screen.mode}
        fromPlan={screen.fromPlan}
        onClose={() => setScreen({ name: "home" })}
      />
    );
  if (screen.name === "run")
    return <RunHub initialDate={screen.date} onClose={() => setScreen({ name: "home" })} />;
  if (screen.name === "xtrain")
    return <XtrainLogger initialDate={screen.date} onClose={() => setScreen({ name: "home" })} />;
  if (screen.name === "program-review")
    return <ProgramReview onClose={() => setScreen({ name: "home" })} />;
  if (screen.name === "plans") return <PlansView onClose={() => setScreen({ name: "home" })} />;
  if (screen.name === "program")
    return (
      <ProgramView
        onClose={() => setScreen({ name: "home" })}
        // "Let the coach propose" on a new phase lands on the program review:
        // the old per-lift bump review is retired.
        onOpenProgression={() => setScreen({ name: "program-review" })}
      />
    );


  return (
    <div className="px-4 pb-6 fade-up">
      <div className="py-5">
        <h1 className="display-i text-[40px] text-ink">Train</h1>
        <button
          onClick={() => setScreen({ name: "program" })}
          className="text-xs text-muted mt-0.5 hover:text-accent transition-colors cursor-pointer text-left"
        >
          {activePhase ? phaseLabel(activePhase) : PHASE} ·{" "}
          {activePhase ? phaseDateRange(activePhase) : PHASE_DATES} <span className="text-accent">›</span>
        </button>
      </div>

      {/* The coached plan's week, when there is one: the sheet. */}
      {plan.block && <PlanWeek />}

      <div className="mb-4">
        <Segmented
          value={section}
          onChange={setSection}
          options={[
            { value: "start", label: "Start" },
            { value: "history", label: "History" },
          ]}
        />
      </div>

      {section === "start" ? (
        <div>
          <SectionLabel>Strength sessions</SectionLabel>
          <div className="grid grid-cols-2 gap-2 mb-4">
            {roles.map(({ key, role, mode }) => {
              const sess = sessions[key];
              return (
                <Card
                  key={key}
                  onClick={() => setScreen({ name: "session", key, mode })}
                  className="p-3.5"
                >
                  <div className="display text-[13px] tracking-[0.06em] text-accent">{role.startsWith("Gym ") ? role : `${role} · ${key}`}</div>
                  <div className="text-sm font-semibold text-ink mt-1 leading-tight">
                    {sess.label}
                  </div>
                  <div className="text-[11px] text-muted mt-0.5 leading-tight">{sess.subtitle}</div>
                </Card>
              );
            })}
          </div>

          {/* Earlier phases' sessions stay reachable (and their logs keep their
              names), but they aren't the current program. */}
          <button
            onClick={() => setShowEarlier((v) => !v)}
            className="label !text-faint hover:!text-muted cursor-pointer mb-2"
          >
            {showEarlier ? "− Earlier sessions" : "+ Earlier sessions"}
          </button>
          {showEarlier && (
            <div className="grid grid-cols-2 gap-2 mb-4">
              {SESSION_ORDER.filter((k) => !inPlan.has(k)).map((key) => {
                const s = sessions[key];
                return (
                  <Card
                    key={key}
                    onClick={() => setScreen({ name: "session", key })}
                    className="p-3 opacity-70"
                  >
                    <div className="display text-[12px] tracking-[0.06em] text-muted">{key}</div>
                    <div className="text-[13px] font-semibold text-ink mt-0.5 leading-tight">
                      {s.label}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          <SectionLabel>Endurance & recovery</SectionLabel>
          <div className="grid grid-cols-2 gap-2 mb-4">
            <Card onClick={() => setScreen({ name: "run" })} className="p-3.5">
              <div className="display text-[13px] tracking-[0.06em] text-accent">RUN</div>
              <div className="text-sm font-semibold text-ink mt-1">Run session</div>
              <div className="text-[11px] text-muted mt-0.5">Warm-up · log · cooldown</div>
            </Card>
            <Card onClick={() => setScreen({ name: "xtrain" })} className="p-3.5">
              <div className="display text-[13px] tracking-[0.06em] text-accent">X</div>
              <div className="text-sm font-semibold text-ink mt-1">Cross-training</div>
              <div className="text-[11px] text-muted mt-0.5">Zone 2 · swim · sauna · walk</div>
            </Card>
          </div>

          <Card
            onClick={() => setScreen({ name: "program-review" })}
            className="p-3.5 mb-2 border-accent/40"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="display text-[13px] tracking-[0.06em] text-accent">
                  Program review
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Coach reads your whole program vs. your goals — what to add, swap, or drop
                </div>
              </div>
              <span className="text-accent text-lg">→</span>
            </div>
          </Card>

          <Card onClick={() => setScreen({ name: "plans" })} className="p-3.5 mb-2 border-accent/40">
            <div className="flex items-center justify-between">
              <div>
                <div className="display text-[13px] tracking-[0.06em] text-accent">Plans</div>
                <div className="text-[11px] text-muted mt-0.5">
                  Edit, duplicate, or switch plans: schedule, exercises, sets, weights, rests, progression
                </div>
              </div>
              <span className="text-accent text-lg">→</span>
            </div>
          </Card>

          <Card onClick={() => setScreen({ name: "program" })} className="p-3.5 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="display text-[13px] tracking-[0.06em] text-accent">
                  Program &amp; phases
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Advance to a new phase, swap plans, see history
                </div>
              </div>
              <span className="text-accent text-lg">→</span>
            </div>
          </Card>
        </div>
      ) : (
        <HistoryList />
      )}
    </div>
  );
}
