"use client";

// Shared pieces of the coached plan's screens (direction A, "the sheet"): the
// red pen and its "put it back", and how a session is named on the sheet.

import { useState } from "react";
import { api } from "@/lib/client";
import { useApp } from "@/components/AppShell";
import { effortOf, sessionLine, type PlanSession, type RedPen } from "@/lib/plan-view";
import { todayISO } from "@/lib/program";
import { kindOf, mondayOfISO, type WeekShape } from "@/lib/week-plan";

/** Where a session happens, for its label: Gym, Run, Bike, Pool, or the activity. */
export function placeOf(s: PlanSession, countsAs?: WeekShape["countsAs"]): string {
  if (s.discipline === "strength") return "Gym";
  if (s.discipline === "run") return "Run";
  if (s.discipline === "rest") return "Rest";
  const k = kindOf(s, countsAs);
  if (k === "ride") return "Bike";
  if (k === "swim") return "Pool";
  return s.activity ?? "Activity";
}

/** "Run 25 · 5/10": the line a session gets on the week sheet. */
export function weekLine(s: PlanSession): string {
  const effort = s.discipline === "run" || s.discipline === "activity" ? effortOf(s) : null;
  return effort ? `${sessionLine(s)} · ${effort}` : sessionLine(s);
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }).replace(",", "");

const TRIGGER: Record<RedPen["trigger"], string> = {
  first: "",
  logged: "after a session",
  missed: "after the week shifted",
  her_change: "after your change",
  weekly: "for the week",
};

/** The red pen under a session: what it was, why it changed, and "put it back". */
export function PenNote({ mark, compact = false }: { mark: RedPen; compact?: boolean }) {
  const { refreshPlan } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const putBack = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await api<{ ok: boolean; error?: string }>("/api/plan/put-back", {
        method: "POST",
        body: JSON.stringify({ rewriteId: mark.rewriteId, index: mark.index }),
      });
      if (!res.ok) setErr(res.error ?? "Couldn't put it back.");
      await refreshPlan();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't put it back.");
    } finally {
      setBusy(false);
    }
  };
  const was = mark.before ? weekLine(mark.before) : null;
  return (
    <div className={`text-stop leading-snug ${compact ? "text-[12px] mt-1" : "text-[12px] mt-1.5"}`}>
      {mark.kind !== "added" && was && (
        <span className="line-through decoration-stop decoration-2 text-faint mr-1.5">{was}</span>
      )}
      {mark.kind === "added" && <span className="mr-1">Added.</span>}
      {mark.why || (mark.kind === "removed" ? "Taken out." : "Changed.")}{" "}
      {mark.after?.status !== "done" && mark.after?.status !== "partial" && (
        <button onClick={putBack} disabled={busy} className="text-muted underline cursor-pointer disabled:opacity-50">
          {busy ? "Putting it back…" : "Put it back"}
        </button>
      )}
      <div className="label !text-stop !tracking-[0.08em] mt-1">
        {when(mark.at)}
        {TRIGGER[mark.trigger] ? ` · ${TRIGGER[mark.trigger]}` : ""}
      </div>
      {err && <div className="text-[12px] text-stop mt-1">{err}</div>}
    </div>
  );
}

/** The latest word on the week: a rewrite running, one that failed, or none. */
export function RewriteStatus() {
  const { plan } = useApp();
  const latest = [...plan.rewrites].filter((r) => r.trigger !== "first").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!latest) return null;
  if (latest.status === "running") {
    return <div className="text-[12px] text-faint mt-2">The coach is rewriting the rest of your week…</div>;
  }
  // A failure this week stands until the next rewrite lands.
  if (latest.status === "failed" && latest.createdAt.slice(0, 10) >= mondayOfISO(todayISO())) {
    // The app's API key has a spending cap; when it's reached, say that, not "couldn't".
    if (/usage limit/i.test(latest.error ?? "")) {
      return <div className="text-[12px] text-hold mt-2">The coach is offline until the app&apos;s API limit resets, so the week stays as written.</div>;
    }
    return <div className="text-[12px] text-hold mt-2">The week couldn&apos;t be rewritten {TRIGGER[latest.trigger]}; it stays as written.</div>;
  }
  return null;
}
