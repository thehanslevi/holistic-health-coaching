"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import { todayISO } from "@/lib/day";
import { PT_ANKLE_STAGES, PT_AREA_LABEL, PT_CIRCUIT, PT_DAILY, PT_DAILY_NOTE, spearDose, type PtArea } from "@/lib/program";
import { CheckRow } from "@/components/ui";

// Her PT plan's daily routine (2026-12-10), ticked off by date. Care is
// offered, never policed: the ticks are hers, and nothing counts a day without
// them against her. They are stored in hrl_recovery.care (migration 0013) and
// kept on the phone too, so a tick survives a dropped connection. The phone's
// copy is what the card shows; the app's copy fills it in. Her Spear exercises
// sit under the daily list as "PT" (2026-12-20; her name for the section, 12-21); ticking them is optional and they
// aren't part of the daily count, since some are a few days a week.

const AREAS: PtArea[] = ["knee", "foot", "shoulder"];
const DAILY = new Set(PT_DAILY.map((p) => p.key));
const MIRROR = "volt_daily_pt:";
const OPEN = "volt_daily_pt_open";
const CHANGED = "volt-daily-pt";

type Mirror = { keys: string[]; saved: boolean };

// localStorage, or memory where the browser refuses it.
const memory = new Map<string, string>();
function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}
function writeRaw(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
  window.dispatchEvent(new Event(CHANGED));
}
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function parse(raw: string | null): Mirror | null {
  try {
    const m = raw ? (JSON.parse(raw) as Mirror) : null;
    return m && Array.isArray(m.keys) ? m : null;
  } catch {
    return null;
  }
}
const readMirror = (date: string) => parse(readRaw(MIRROR + date));
const writeMirror = (date: string, m: Mirror) => writeRaw(MIRROR + date, JSON.stringify(m));

/** Earlier days already saved to the app don't need a copy on the phone. */
function sweep(today: string) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k?.startsWith(MIRROR) || k.slice(MIRROR.length) >= today) continue;
      if (parse(localStorage.getItem(k))?.saved) localStorage.removeItem(k);
    }
  } catch {
    /* nothing to sweep */
  }
}

export default function DailyPT() {
  const [today, setToday] = useState(() => todayISO());
  const raw = useSyncExternalStore(subscribe, () => readRaw(MIRROR + today), () => null);
  const mirror = useMemo(() => parse(raw), [raw]);
  const done = useMemo(() => mirror?.keys ?? [], [mirror]);
  const open = useSyncExternalStore(subscribe, () => readRaw(OPEN), () => null) !== "0";
  const [failed, setFailed] = useState(false);
  const [cues, setCues] = useState(false);
  const [ankle, setAnkle] = useState(false);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; date: string; keys: string[] } | null>(null);

  const save = useCallback(async (date: string, keys: string[]) => {
    try {
      // No ticks is no value, not an empty list.
      await api("/api/recovery", { method: "POST", body: JSON.stringify({ date, care: keys.length ? keys : null }) });
      // Saved, unless she ticked something else while it was on its way.
      if (readMirror(date)?.keys.join() === keys.join()) writeMirror(date, { keys, saved: true });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // The app's ticks for the day fill in the phone's. Ticks the phone couldn't
  // save yet win and go out again.
  useEffect(() => {
    let live = true;
    sweep(today);
    const before = readRaw(MIRROR + today);
    api<{ date: string; care?: unknown }[]>(`/api/recovery?since=${today}`)
      .then((rows) => {
        if (!live) return;
        const m = readMirror(today);
        if (m && !m.saved) return void save(today, m.keys);
        // Ticked and saved while this was loading: the phone's copy is newer.
        if (readRaw(MIRROR + today) !== before) return;
        const care = rows.find((r) => r.date === today)?.care;
        const keys = Array.isArray(care) ? care.filter((k): k is string => typeof k === "string") : [];
        if (m || keys.length) writeMirror(today, { keys, saved: true });
      })
      .catch(() => {
        /* offline: the phone's copy stands */
      });
    return () => {
      live = false;
    };
  }, [today, save]);

  // Back in the foreground: a new day starts a fresh list; an unsaved one retries.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = todayISO();
      setToday(now);
      const m = readMirror(now);
      if (m && !m.saved) void save(now, m.keys);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      // Leaving mid-tick: send it now rather than lose it.
      const p = pending.current;
      if (p) {
        clearTimeout(p.timer);
        pending.current = null;
        void save(p.date, p.keys);
      }
    };
  }, [save]);

  const commit = (keys: string[]) => {
    const date = today;
    writeMirror(date, { keys, saved: false });
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = {
      date,
      keys,
      timer: setTimeout(() => {
        pending.current = null;
        void save(date, keys);
      }, 700),
    };
  };
  const toggle = (key: string) => commit(done.includes(key) ? done.filter((k) => k !== key) : [...done, key]);

  const count = done.filter((k) => DAILY.has(k)).length;
  const unsaved = failed && !!mirror && !mirror.saved;
  const settled = PT_ANKLE_STAGES.ifSettled;
  const link = "label !text-muted hover:!text-ink cursor-pointer";

  return (
    <div className="mt-5">
      <button
        onClick={() => writeRaw(OPEN, open ? "0" : "1")}
        aria-expanded={open}
        className="w-full flex justify-between items-baseline gap-3 cursor-pointer text-left"
      >
        <span className="label">Daily PT checklist</span>
        <span className={`num text-[12px] ${count === PT_DAILY.length ? "text-accent" : "text-muted"}`}>
          {count}/{PT_DAILY.length} done
        </span>
      </button>
      {open && (
        <div className="border-t-2 border-line-strong mt-1.5 pt-2.5">
          <div className="text-[13px] text-muted leading-snug">
            10–15 min. Mobility, activation, gentle foot control. {PT_DAILY_NOTE}
          </div>
          {AREAS.map((area) => (
            <div key={area} className="mt-3.5">
              <div className="label !tracking-[0.08em] mb-1.5">{PT_AREA_LABEL[area]}</div>
              {PT_DAILY.filter((p) => p.area === area).map((p) => (
                <CheckRow
                  key={p.key}
                  checked={done.includes(p.key)}
                  onToggle={() => toggle(p.key)}
                  title={p.name}
                  dose={p.dose}
                  note={cues ? p.cue : undefined}
                />
              ))}
            </div>
          ))}
          <div className="mt-3.5">
            <div className="label !tracking-[0.08em] mb-1.5">PT</div>
            {PT_CIRCUIT.map((p) => (
              <CheckRow
                key={p.key}
                checked={done.includes(p.key)}
                onToggle={() => toggle(p.key)}
                title={p.name}
                dose={spearDose(p)}
                note={cues ? p.note : undefined}
              />
            ))}
          </div>
          <div className="flex gap-5 mt-1">
            <button className={link} onClick={() => setCues(!cues)} aria-pressed={cues}>
              {cues ? "Hide cues" : "Cues"}
            </button>
            <button className={link} onClick={() => setAnkle(!ankle)} aria-expanded={ankle}>
              {ankle ? "Hide right ankle" : "Right ankle"}
            </button>
            {done.length > 0 && (
              <button className={`${link} ml-auto`} onClick={() => commit([])}>
                Reset
              </button>
            )}
          </div>
          {ankle && (
            <div className="mt-3 border-l-[3px] border-hold pl-3 py-1">
              <div className="text-[13px] text-ink leading-snug">{PT_ANKLE_STAGES.rule}</div>
              <div className="label !tracking-[0.08em] mt-3">Start now</div>
              <div className="text-[13px] text-muted leading-snug mt-1">{PT_ANKLE_STAGES.startNow}</div>
              <div className="label !tracking-[0.08em] mt-3 mb-1.5">Add cautiously if symptoms remain settled</div>
              <CheckRow
                checked={done.includes(settled.key)}
                onToggle={() => toggle(settled.key)}
                title={settled.name}
                dose={settled.dose}
                note={settled.cue}
              />
              <div className="text-[13px] text-muted leading-snug">{PT_ANKLE_STAGES.later}</div>
              <div className="label !tracking-[0.08em] mt-3">Hold until the ankle has been assessed</div>
              <div className="text-[13px] text-muted leading-snug mt-1">{PT_ANKLE_STAGES.hold}</div>
            </div>
          )}
          {unsaved && <div className="text-[12px] text-hold mt-2.5">Not saved to the app yet. Kept on this phone.</div>}
        </div>
      )}
    </div>
  );
}
