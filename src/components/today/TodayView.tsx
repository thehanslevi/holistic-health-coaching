"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import {
  OPEN_ITEMS,
  WEEKLY_SCHEDULE,
  runTraffic,
  todayISO,
} from "@/lib/program";
import { isRunLog, type Checkin, type Readiness } from "@/lib/types";
import { Button, Card, SectionLabel, TrafficLight } from "@/components/ui";
import { useApp } from "@/components/AppShell";

const READINESS_META: Record<Readiness, { label: string; hint: string }> = {
  green: { label: "Green", hint: "Train as planned" },
  yellow: { label: "Yellow", hint: "Show up, lighter" },
  red: { label: "Red", hint: "Recovery only" },
};

function ReadinessCheckin() {
  const [checkin, setCheckin] = useState<Checkin | null>(null);
  const [loaded, setLoaded] = useState(false);

  const today = todayISO();

  useEffect(() => {
    api<Checkin[]>(`/api/checkins?since=${today}`)
      .then((rows) => setCheckin(rows.find((r) => r.date === today) ?? null))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [today]);

  const submit = async (readiness: Readiness) => {
    setCheckin({ date: today, readiness, note: null }); // optimistic
    try {
      const saved = await api<Checkin>("/api/checkins", {
        method: "POST",
        body: JSON.stringify({ date: today, readiness }),
      });
      setCheckin(saved);
    } catch {
      setCheckin(null);
    }
  };

  return (
    <Card className="p-3.5 mb-3">
      <SectionLabel>Readiness check-in</SectionLabel>
      {!loaded ? (
        <div className="text-xs text-faint py-2">…</div>
      ) : checkin ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrafficLight light={checkin.readiness} />
            <span className="text-xs text-muted">
              {READINESS_META[checkin.readiness].hint}
            </span>
          </div>
          <button
            onClick={() => setCheckin(null)}
            className="text-[11px] text-faint hover:text-muted cursor-pointer"
          >
            change
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          {(Object.keys(READINESS_META) as Readiness[]).map((r) => (
            <button
              key={r}
              onClick={() => submit(r)}
              className={`flex-1 py-2.5 rounded-xl border text-[13px] font-semibold cursor-pointer transition-colors ${
                r === "green"
                  ? "bg-go/10 border-go/25 text-go hover:bg-go/20"
                  : r === "yellow"
                    ? "bg-hold/10 border-hold/25 text-hold hover:bg-hold/20"
                    : "bg-stop/10 border-stop/25 text-stop hover:bg-stop/20"
              }`}
            >
              {READINESS_META[r].label}
            </button>
          ))}
        </div>
      )}
      <div className="text-[10px] text-faint mt-2">
        HRV offline — subjective readiness gates the day (per program).
      </div>
    </Card>
  );
}

export default function TodayView() {
  const { logs, goTrain, setTab } = useApp();
  const [openItemsShown, setOpenItemsShown] = useState(false);

  const now = new Date();
  const dayIdx = (now.getDay() + 6) % 7; // MON=0
  const schedule = WEEKLY_SCHEDULE[dayIdx];
  const dateLabel = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  // Latest run traffic light
  const lastRun = useMemo(() => logs.find(isRunLog), [logs]);
  const lastRunTraffic = lastRun
    ? runTraffic(lastRun.data.run_am_knee, lastRun.data.run_am_ankle)
    : null;

  // This week's completed days (Mon–Sun window containing today)
  const weekCount = useMemo(() => {
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayIdx);
    monday.setHours(0, 0, 0, 0);
    const days = new Set(
      logs
        .filter((l) => new Date(l.logged_at + "T12:00:00") >= monday)
        .map((l) => l.logged_at),
    );
    return days.size;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logs]);

  const startToday = useCallback(() => {
    if (schedule.sessionKey) goTrain({ type: "session", sessionKey: schedule.sessionKey });
    else if (dayIdx === 5) goTrain({ type: "run" });
    else setTab("train");
  }, [schedule, dayIdx, goTrain, setTab]);

  return (
    <div className="px-4 pb-6 fade-up">
      <div className="py-5">
        <div className="text-xs text-muted">{dateLabel}</div>
        <h1 className="text-xl font-bold text-ink mt-0.5">
          {schedule.day === "SUN" ? "Shabbat — recover." : "Ready when you are."}
        </h1>
      </div>

      {/* Today's plan */}
      <Card className="p-4 mb-3 border-accent/25">
        <SectionLabel>Today&apos;s plan</SectionLabel>
        <div className="text-[15px] font-semibold text-ink leading-snug">{schedule.label}</div>
        {schedule.day !== "SUN" && (
          <Button size="md" className="mt-3 w-full" onClick={startToday}>
            {schedule.sessionKey
              ? `Start ${schedule.sessionKey} session`
              : dayIdx === 5
                ? "Open run session"
                : "Open Train"}
          </Button>
        )}
      </Card>

      <ReadinessCheckin />

      {/* Status row */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <Card className="p-3.5">
          <SectionLabel>Run status</SectionLabel>
          {lastRunTraffic ? (
            <>
              <TrafficLight light={lastRunTraffic.light} />
              <div className="text-[11px] text-muted mt-2">
                Last run {lastRun!.logged_at} · {lastRun!.data.run_dist || "?"} mi
              </div>
            </>
          ) : (
            <div className="text-xs text-faint">No runs logged yet</div>
          )}
        </Card>
        <Card className="p-3.5">
          <SectionLabel>This week</SectionLabel>
          <div className="num text-2xl font-semibold text-ink leading-none">
            {weekCount}<span className="text-sm text-faint">/6</span>
          </div>
          <div className="text-[11px] text-muted mt-1.5">days with logged work</div>
        </Card>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <Button variant="secondary" onClick={() => goTrain({ type: "run" })}>
          Log a run
        </Button>
        <Button variant="secondary" onClick={() => goTrain({ type: "xtrain" })}>
          Log cross-training
        </Button>
      </div>

      {/* Open items */}
      <Card className="p-3.5">
        <button
          onClick={() => setOpenItemsShown((s) => !s)}
          className="w-full flex items-center justify-between cursor-pointer"
        >
          <SectionLabel>Open follow-through items · {OPEN_ITEMS.length}</SectionLabel>
          <span className="text-faint text-xs mb-2">{openItemsShown ? "▴" : "▾"}</span>
        </button>
        {openItemsShown && (
          <div className="space-y-2.5 mt-1">
            {OPEN_ITEMS.map((item) => (
              <div key={item.title}>
                <div className="text-[13px] font-semibold text-ink">{item.title}</div>
                <div className="text-xs text-muted leading-relaxed">{item.detail}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
