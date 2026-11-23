"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "@/lib/client";
import { resolveProgram, type ProgramSessions } from "@/lib/program-resolve";
import type { LogRow, Phase, ProgramOverride, SessionMode } from "@/lib/types";
import { planConfigOf, type PlanConfig } from "@/lib/plan";
import type { ScheduleMove } from "@/lib/schedule";
import type { ProgramChangeLite } from "@/lib/plan-history";
import type { WatchWorkout } from "@/lib/analytics";
import { EMPTY_PLAN, type PlanState } from "@/lib/plan-view";
import TodayView from "@/components/today/TodayView";
import TrainView from "@/components/train/TrainView";
import ProgressView from "@/components/progress/ProgressView";
import CoachView from "@/components/coach/CoachView";

// ─── App context: tab routing, cross-view actions, shared logs cache ──────────

type Tab = "today" | "train" | "progress" | "coach";

type AppContextValue = {
  tab: Tab;
  setTab: (t: Tab) => void;
  // "Ask coach" from a log card: stashes a draft, jumps to Coach
  coachDraft: string | null;
  askCoach: (draft: string) => void;
  consumeCoachDraft: () => string | null;
  // Trigger for Train: jump straight into a logger from Today's quick actions
  trainIntent: TrainIntent | null;
  goTrain: (intent: TrainIntent) => void;
  consumeTrainIntent: () => TrainIntent | null;
  logs: LogRow[];
  logsLoading: boolean;
  refreshLogs: () => Promise<void>;
  addLog: (log: LogRow) => void;
  updateLog: (log: LogRow) => void;
  removeLog: (id: string) => void;
  // Program overrides — the living plan
  overrides: Record<string, ProgramOverride>;
  setOverride: (exerciseId: string, target: string | null, note?: string | null) => Promise<void>;
  removeOverride: (exerciseId: string) => Promise<void>;
  refreshOverrides: () => Promise<void>;
  // Active training phase (program-as-data)
  activePhase: Phase | null;
  refreshPhase: () => Promise<void>;
  // The program as it ACTUALLY is right now: the active phase's snapshot (or the
  // program.ts template if unedited) with target overrides layered on. Everything
  // that renders exercises must read this, never SESSIONS directly — otherwise
  // the coach swaps a lift and her logger keeps showing the old one.
  sessions: ProgramSessions;
  /** The active plan's rules (full/short/home, weekly floor, check, ladder). */
  planConfig: PlanConfig;
  /** "Move it" notes for the next workout. */
  moves: ScheduleMove[];
  refreshMoves: () => Promise<void>;
  /** Program-change audit (for the decision's dose history). */
  changes: ProgramChangeLite[];
  refreshChanges: () => Promise<void>;
  /** Watch workouts with no Volt log behind them, last year. Counted wherever
   *  the week is counted, so a week the Watch recorded never reads empty. */
  watch: WatchWorkout[];
  /** The coached plan: its block, the sessions around this week, what recent
   *  rewrites changed. Empty until a block is stored. */
  plan: PlanState;
  refreshPlan: () => Promise<void>;
};

export type TrainIntent =
  | { type: "session"; sessionKey: string; date?: string; mode?: SessionMode }
  /** Start a session from the coached plan: the logger opens on its lifts. */
  | { type: "planned"; sessionId: string }
  /** One of the four rotating workouts, whatever the plan has today. */
  | { type: "workout"; key: string }
  | { type: "run"; date?: string }
  | { type: "xtrain"; date?: string };

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside AppShell");
  return ctx;
}

// ─── Bottom navigation ────────────────────────────────────────────────────────

const NAV: { tab: Tab; label: string }[] = [
  { tab: "today", label: "Today" },
  { tab: "train", label: "Train" },
  { tab: "progress", label: "Progress" },
  { tab: "coach", label: "Coach" },
];

function BottomNav({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-line pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-[520px] mx-auto flex">
        {NAV.map((item) => (
          <button
            key={item.tab}
            onClick={() => setTab(item.tab)}
            className={`display flex-1 py-3.5 text-[13px] tracking-[0.12em] cursor-pointer transition-colors border-t-2 ${
              tab === item.tab
                ? "text-accent border-accent"
                : "text-faint border-transparent hover:text-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

// ─── Shell ────────────────────────────────────────────────────────────────────

export default function AppShell() {
  const [tab, setTab] = useState<Tab>("today");
  const [coachDraft, setCoachDraft] = useState<string | null>(null);
  const [trainIntent, setTrainIntent] = useState<TrainIntent | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [overrides, setOverrides] = useState<Record<string, ProgramOverride>>({});
  const [activePhase, setActivePhase] = useState<Phase | null>(null);
  const [moves, setMoves] = useState<ScheduleMove[]>([]);
  const [changes, setChanges] = useState<ProgramChangeLite[]>([]);
  const [watch, setWatch] = useState<WatchWorkout[]>([]);
  const [plan, setPlan] = useState<PlanState>(EMPTY_PLAN);
  const planConfig = useMemo(
    () => planConfigOf(activePhase?.config ?? null, activePhase?.phase_number),
    [activePhase?.config, activePhase?.phase_number],
  );

  // One resolve for the whole app. Recomputes when the coach edits the program
  // (snapshot changes on the phase) or a target override moves.
  const sessions = useMemo(
    () => resolveProgram(activePhase?.program_snapshot ?? null, overrides),
    [activePhase?.program_snapshot, overrides],
  );

  // iOS keeps an installed PWA suspended and resumes it WITHOUT reloading, which
  // froze the whole view on an old day — stale date, stale counts, and an old
  // deployed bundle (a July screen still showing in late August). When the app
  // returns to the foreground on a new calendar day, or after a long spell in the
  // background, reload so it reflects today and picks up the latest build.
  useEffect(() => {
    const mountedDay = new Date().toDateString();
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt = Date.now();
        return;
      }
      const dayChanged = new Date().toDateString() !== mountedDay;
      const longAway = hiddenAt != null && Date.now() - hiddenAt > 30 * 60 * 1000;
      if (dayChanged || longAway) location.reload();
    };
    document.addEventListener("visibilitychange", onChange);
    window.addEventListener("focus", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      window.removeEventListener("focus", onChange);
    };
  }, []);

  const refreshWatch = useCallback(async () => {
    const since = new Date();
    since.setFullYear(since.getFullYear() - 1);
    try {
      setWatch(await api<WatchWorkout[]>(`/api/workouts?since=${since.toISOString().slice(0, 10)}`));
    } catch {
      /* counts fall back to Volt logs only */
    }
  }, []);

  // Logs and Watch workouts refresh together: an import or a save can change
  // which Watch workouts are still unlinked.
  const refreshLogs = useCallback(async () => {
    setLogsLoading(true);
    void refreshWatch();
    try {
      const rows = await api<LogRow[]>("/api/logs");
      setLogs(rows);
    } catch {
      /* transient; the next foreground refresh retries */
    } finally {
      setLogsLoading(false);
    }
  }, [refreshWatch]);

  const refreshOverrides = useCallback(async () => {
    try {
      const rows = await api<ProgramOverride[]>("/api/program");
      setOverrides(Object.fromEntries(rows.map((o) => [o.exercise_id, o])));
    } catch {
      /* overrides are optional; ignore */
    }
  }, []);

  const refreshPhase = useCallback(async () => {
    try {
      const { active } = await api<{ active: Phase | null }>("/api/phases");
      setActivePhase(active);
    } catch {
      /* phase is optional; Today/Train fall back to program.ts constants */
    }
  }, []);

  const refreshMoves = useCallback(async () => {
    try {
      setMoves(await api<ScheduleMove[]>("/api/schedule"));
    } catch {
      /* no moves is the default */
    }
  }, []);
  const refreshChanges = useCallback(async () => {
    try {
      setChanges(await api<ProgramChangeLite[]>("/api/program/changes"));
    } catch {
      /* decision falls back to "no dose change recorded" */
    }
  }, []);
  const refreshPlan = useCallback(async () => {
    try {
      setPlan(await api<PlanState>("/api/plan"));
    } catch {
      /* no plan reads as the fixed rotation, as before */
    }
  }, []);

  // A saved log sets off a rewrite on the server (a few minutes). While one is
  // running, look again every 15 seconds so the red pen lands without a reload.
  // (The server marks one that never finished as failed.)
  useEffect(() => {
    if (!plan.rewrites.some((r) => r.status === "running")) return;
    const t = setTimeout(() => void refreshPlan(), 15_000);
    return () => clearTimeout(t);
  }, [plan, refreshPlan]);


  useEffect(() => {
    refreshLogs();
    refreshOverrides();
    refreshPhase();
    refreshMoves();
    refreshChanges();
    refreshPlan();
  }, [refreshLogs, refreshOverrides, refreshPhase, refreshMoves, refreshChanges, refreshPlan]);

  const value = useMemo<AppContextValue>(
    () => ({
      tab,
      setTab,
      coachDraft,
      askCoach: (draft) => {
        setCoachDraft(draft);
        setTab("coach");
      },
      consumeCoachDraft: () => {
        const d = coachDraft;
        setCoachDraft(null);
        return d;
      },
      trainIntent,
      goTrain: (intent) => {
        setTrainIntent(intent);
        setTab("train");
      },
      consumeTrainIntent: () => {
        const i = trainIntent;
        setTrainIntent(null);
        return i;
      },
      logs,
      logsLoading,
      refreshLogs,
      addLog: (log) => {
        setLogs((prev) => [log, ...prev]);
        // The server links it to the plan and starts a rewrite; pick both up.
        setTimeout(() => void refreshPlan(), 2500);
      },
      updateLog: (log) =>
        setLogs((prev) =>
          prev
            .map((l) => (l.id === log.id ? log : l))
            .sort(
              (a, b) =>
                b.logged_at.localeCompare(a.logged_at) ||
                b.created_at.localeCompare(a.created_at),
            ),
        ),
      removeLog: (id) => setLogs((prev) => prev.filter((l) => l.id !== id)),
      overrides,
      setOverride: async (exerciseId, target, note) => {
        const saved = await api<ProgramOverride>("/api/program", {
          method: "POST",
          body: JSON.stringify({ exercise_id: exerciseId, target, note }),
        });
        setOverrides((prev) => ({ ...prev, [exerciseId]: saved }));
      },
      removeOverride: async (exerciseId) => {
        await api(`/api/program/${exerciseId}`, { method: "DELETE" });
        setOverrides((prev) => {
          const next = { ...prev };
          delete next[exerciseId];
          return next;
        });
      },
      refreshOverrides,
      activePhase,
      refreshPhase,
      sessions,
      planConfig,
      moves,
      refreshMoves,
      changes,
      refreshChanges,
      watch,
      plan,
      refreshPlan,
    }),
    [tab, coachDraft, trainIntent, logs, logsLoading, refreshLogs, refreshOverrides, overrides, activePhase, refreshPhase, sessions, planConfig, moves, refreshMoves, changes, refreshChanges, watch, plan, refreshPlan],
  );

  return (
    <AppContext.Provider value={value}>
      {/* Top safe-area: zero in the installed PWA (opaque status bar), the real
          notch inset inside the native shell's web view. */}
      <div className="max-w-[520px] mx-auto min-h-dvh pb-20" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className={tab === "today" ? "" : "hidden"}>
          <TodayView />
        </div>
        <div className={tab === "train" ? "" : "hidden"}>
          <TrainView />
        </div>
        <div className={tab === "progress" ? "" : "hidden"}>
          <ProgressView />
        </div>
        <div className={tab === "coach" ? "" : "hidden"}>
          <CoachView />
        </div>
      </div>
      <BottomNav tab={tab} setTab={setTab} />
    </AppContext.Provider>
  );
}
