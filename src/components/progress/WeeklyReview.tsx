"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { todayISO } from "@/lib/program";
import { addDays, mondayOf, nextWorkout } from "@/lib/schedule";
import { coachSummary, liftTrends, weekReview, type LooseWorkout } from "@/lib/weekly";
import { decideNext, VERDICT_LABEL } from "@/lib/decision";
import { doseHistory } from "@/lib/plan-history";
import { Button } from "@/components/ui";
import { useApp } from "@/components/AppShell";

// One screen, three questions: What did I do? How did I respond? What should I
// repeat or change? Counted from the logs (lib/weekly.ts) — no model writes it,
// so what it says is what was logged. Gaps are listed as missing data.

const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export default function WeeklyReview() {
  const { logs, sessions, planConfig, activePhase, changes } = useApp();
  const today = todayISO();
  const [offset, setOffset] = useState(0);
  const [loose, setLoose] = useState<LooseWorkout[]>([]);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const [showText, setShowText] = useState(false);

  useEffect(() => {
    api<LooseWorkout[]>(`/api/workouts?since=${addDays(mondayOf(today), -63)}`)
      .then(setLoose)
      .catch(() => setLoose([]));
  }, [today]);

  const weekStart = addDays(mondayOf(today), offset * 7);
  const wk = useMemo(
    () => weekReview({ logs, sessions, config: planConfig, weekStart, today, looseWorkouts: loose, planSince: activePhase?.activated_on ?? activePhase?.started_on ?? null }),
    [logs, sessions, planConfig, weekStart, today, loose, activePhase],
  );
  const since = activePhase?.activated_on ?? activePhase?.started_on ?? null;
  const decision = useMemo(() => {
    const full = sessions[planConfig.fullSession];
    if (!full) return null;
    const h = doseHistory(changes, activePhase?.id ?? null, planConfig.fullSession);
    const nxt = nextWorkout({ logs, sessions, config: planConfig, today });
    return decideNext({ logs, full, config: planConfig, since, ...h, today, next: sessions[nxt.sessionKey] });
  }, [logs, sessions, planConfig, changes, activePhase?.id, since, today]);
  const trends = useMemo(() => liftTrends(logs, sessions, planConfig).slice(0, 5), [logs, sessions, planConfig]);
  const summary = useMemo(
    () =>
      coachSummary({
        logs,
        sessions,
        config: planConfig,
        planName: activePhase ? activePhase.name : "Current plan",
        planSince: since,
        today,
        looseWorkouts: loose,
        decision,
      }),
    [logs, sessions, planConfig, activePhase, since, today, loose, decision],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setCopied("ok");
    } catch {
      setCopied("fail");
      setShowText(true);
    }
    setTimeout(() => setCopied(null), 2500);
  };

  const f = wk.floor;
  const label = offset === 0 ? "This week" : `${fmt(wk.weekStart)} – ${fmt(wk.weekEnd)}`;

  return (
    <div className="border border-line-strong bg-surface p-4 mb-5">
      <div className="flex items-center justify-between">
        <span className="label">Weekly review</span>
        <div className="flex items-center gap-2">
          <button onClick={() => setOffset((o) => o - 1)} className="text-muted hover:text-accent cursor-pointer px-1" aria-label="Previous week">‹</button>
          <span className="label !text-muted">{label}</span>
          <button onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset === 0} className="text-muted hover:text-accent cursor-pointer px-1 disabled:opacity-30" aria-label="Next week">›</button>
        </div>
      </div>

      {/* WHAT DID I DO */}
      <div className="display-i text-[22px] text-ink mt-4">What I did</div>
      <div className="grid grid-cols-3 gap-px bg-line border border-line mt-2">
        <Stat n={`${f.done}/${f.target}`} label="Strength" accent={f.met} />
        <Stat n={`${wk.runDays}`} label={`Run days · ${wk.runMiles} mi`} />
        <Stat n={`${wk.other.length}`} label="Other activity" />
      </div>
      <div className="text-[12px] text-muted mt-2 leading-snug">
        {f.full} full gym{f.short ? ` · ${f.short} short version` : ""}{f.home ? ` · ${f.home} home fallback` : ""}
        {f.watchOnly ? ` · ${f.watchOnly} watch only (no lift detail)` : ""}
        {f.short || f.home || f.watchOnly ? ". Fallbacks count toward the habit, not volume or progression." : ""}
      </div>
      <ul className="mt-2 space-y-1">
        {wk.strength.map((s) => (
          <li key={s.id} className="text-[12px] text-ink">
            {fmt(s.date)} · {s.label} <span className="text-faint">· {s.mode}{s.minutes != null ? ` · ${s.minutes} min` : ""}</span>
          </li>
        ))}
        {wk.runs.map((r, i) => (
          <li key={`r${i}`} className="text-[12px] text-ink">
            {fmt(r.date)} · Run {r.miles ?? "?"} mi{r.time ? ` in ${r.time}` : ""}
          </li>
        ))}
        {wk.other.map((o, i) => (
          <li key={`o${i}`} className="text-[12px] text-ink">
            {fmt(o.date)} · {o.what}
            {o.minutes ? ` · ${o.minutes} min` : ""}
          </li>
        ))}
        {!wk.strength.length && !wk.runs.length && !wk.other.length && <li className="text-[12px] text-faint">Nothing logged this week.</li>}
      </ul>

      {/* HOW DID I RESPOND */}
      <div className="display-i text-[22px] text-ink mt-5">How I responded</div>
      {wk.responses.length ? (
        <ul className="mt-2 space-y-1">
          {wk.responses.map((r, i) => (
            <li key={i} className="text-[12px] leading-snug">
              <span className="text-muted">{fmt(r.date)} · {r.what}: </span>
              <span className={r.missing ? "text-hold" : "text-ink"}>{r.answer}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-[12px] text-faint mt-2">No next-morning checks due this week.</div>
      )}
      {trends.length > 0 && (
        <div className="mt-3">
          <div className="label !text-[9px] mb-1">Recent comparable sets</div>
          <ul className="space-y-1">
            {trends.map((t) => (
              <li key={t.exerciseId} className="text-[12px] leading-snug">
                <span className="text-ink">{t.name}: </span>
                <span className="num text-muted">{t.entries.map((e) => `${fmt(e.date).replace(/^\w+, /, "")} ${e.sets}`).join("  ·  ")}</span>
                {t.otherSetup && (
                  <span className="text-faint"> (earlier, different setup: {t.otherSetup.sets})</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* WHAT TO REPEAT OR CHANGE */}
      <div className="display-i text-[22px] text-ink mt-5">What&apos;s next</div>
      {decision ? (
        <div className="text-[13px] text-ink leading-snug mt-2">
          <span className="display text-[11px] tracking-[0.1em] border border-line-strong px-1.5 py-0.5 mr-1.5">{VERDICT_LABEL[decision.verdict]}</span>
          {decision.reason}
        </div>
      ) : null}
      {wk.missing.length > 0 && (
        <div className="mt-3 border-l-[3px] border-hold pl-2.5">
          <div className="label !text-hold mb-1">Missing data</div>
          <ul className="space-y-0.5">
            {wk.missing.map((m, i) => (
              <li key={i} className="text-[12px] text-muted">{m}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2 mt-5">
        <Button size="md" onClick={copy}>
          {copied === "ok" ? "Copied ✓" : "Copy coach summary"}
        </Button>
        <Button size="md" variant="ghost" onClick={() => setShowText((v) => !v)}>
          {showText ? "Hide text" : "See it"}
        </Button>
      </div>
      <div className="text-[11px] text-faint mt-1.5">Plain text: your plan, the last two weeks as logged, comparable sets, responses, and the next step. You choose where it goes.</div>
      {copied === "fail" && <div className="text-[12px] text-hold mt-1.5">Couldn&apos;t reach the clipboard — select the text below.</div>}
      {showText && (
        <pre className="text-[11px] leading-relaxed text-muted whitespace-pre-wrap num mt-3 border border-line p-3 select-all">{summary}</pre>
      )}
    </div>
  );
}

function Stat({ n, label, accent }: { n: string; label: string; accent?: boolean }) {
  return (
    <div className="bg-surface p-3">
      <div className={`stat-num text-[24px] ${accent ? "text-accent" : "text-ink"}`}>{n}</div>
      <div className="label mt-1">{label}</div>
    </div>
  );
}
