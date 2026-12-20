"use client";

import { heldBy } from "@/lib/holds";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { lastSessionLog, sessionAdjustment } from "@/lib/analytics";
import { prescribeSet } from "@/lib/prescribe";
import { formatLogAsText } from "@/lib/format";
import {
  EXERCISE_THERAPY,
  FUEL_OPTIONS,
  FUEL_TIMING_OPTIONS,
  PT_CIRCUIT,
  spearDose,
  restRange,
  sessionDuration,
  tierLabel,
  todayISO,
  type Exercise,
  type Session,
  type SessionKey,
  type Tier,
} from "@/lib/program";

// Tier A/B/C visual language, shared by the intro rail, the in-session rail, and
// the tier tag. A = essential (volt), B = useful (muted), C = optional (faint).
const TIER_BAR: Record<Tier, string> = { A: "bg-accent", B: "bg-muted", C: "bg-surface-3" };
const TIER_TAG: Record<Tier, string> = {
  A: "bg-accent text-accent-ink",
  B: "border border-line-strong text-muted",
  C: "border border-dashed border-line-strong text-faint",
};
const tierOf = (e: Exercise): Tier => e.tier ?? "A";
import type {
  Checkin,
  ExerciseRecord,
  FuelStatus,
  FuelTiming,
  LogRow,
  Readiness,
  SessionLogData,
  SessionMode,
  SetEntry,
} from "@/lib/types";
import { comparableBest, defaultRecord, lastComparable, sessionPRs, sessionVolumeLb, type PastSet } from "@/lib/sets";
import { MODE_LABEL } from "@/lib/log-view";
import { Button, ChipGroup, Delta, Field, SectionLabel, inputClass } from "@/components/ui";
import { useApp } from "@/components/AppShell";
import { primeVoices, speak, speechSupported, stopSpeaking } from "@/lib/speech";
import { useVoiceRecorder } from "@/lib/useVoiceRecorder";
import { clearSessionDraft, readSessionDraft, writeSessionDraft } from "@/lib/session-draft";
import { newSaveId, saveLog } from "@/lib/save-log";
import { parseSetSpeech } from "@/lib/set-speech";
import { buildLibrary, type LibraryEntry } from "@/lib/library";

const REST_SECONDS = 90;

// Effort, in her words rather than a bare number.
const RPE_OPTIONS = [
  { value: 5, label: "easy" },
  { value: 6, label: "could do more" },
  { value: 7, label: "solid" },
  { value: 8, label: "hard" },
  { value: 9, label: "very hard" },
  { value: 10, label: "max / failed" },
] as const;

type Stage =
  | { name: "intro" }
  | { name: "exercise"; idx: number }
  | { name: "checkpoint" } // shown once, after the last essential (Tier A) lift
  | { name: "finish" }
  | { name: "saved"; row: LogRow };

// ─── Rest timer (starts each time a set is completed) ─────────────────────────

function RestTimer({
  endsAt,
  onDismiss,
  voice,
  label,
}: {
  endsAt: number;
  onDismiss: () => void;
  voice?: boolean;
  /** The prescribed range, e.g. "2–3 min". */
  label?: string | null;
}) {
  const [left, setLeft] = useState(() => Math.ceil((endsAt - Date.now()) / 1000));

  useEffect(() => {
    const t = setInterval(() => {
      const remaining = Math.ceil((endsAt - Date.now()) / 1000);
      setLeft(remaining);
      if (remaining <= 0) {
        clearInterval(t);
        if (voice) speak("Rest's up. Next set.");
        onDismiss();
      }
    }, 250);
    return () => clearInterval(t);
  }, [endsAt, onDismiss, voice]);

  if (left <= 0) return null;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <button
      onClick={onDismiss}
      className="fixed bottom-0 inset-x-0 z-50 cursor-pointer"
      aria-label="Dismiss rest timer"
    >
      <div className="max-w-[520px] mx-auto bg-accent text-accent-ink flex items-center justify-between px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <span className="display text-[15px] tracking-[0.12em]">Rest{label ? ` · ${label}` : ""}</span>
        <span className="stat-num text-[28px]">
          {mm}:{ss}
        </span>
        <span className="display text-[12px] tracking-[0.1em] opacity-70">Tap to skip</span>
      </div>
    </button>
  );
}

// ─── Reps-left ask (after the last working set of a loaded lift) ─────────────
// What decides every weight change, asked at the moment it's known, under the
// thumb. "Not sure" leaves it unrecorded: missing stays missing, and the lift
// then holds.

function RirSheet({ name, onPick, onSkip }: { name: string; onPick: (v: number) => void; onSkip: () => void }) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-50" role="dialog" aria-label={`Clean reps left on the last set of ${name}`}>
      <div className="max-w-[520px] mx-auto bg-surface border-t-2 border-accent px-4 pt-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom))]">
        <div className="display text-[15px] tracking-[0.06em] text-ink">Clean reps left on that last set?</div>
        <div className="grid grid-cols-7 gap-1.5 mt-3">
          {[5, 4, 3, 2, 1, 0, -1].map((v) => (
            <button
              key={v}
              onClick={() => onPick(v)}
              className="stat-num h-14 text-[22px] border border-line-strong text-ink cursor-pointer hover:border-accent active:bg-accent active:text-accent-ink"
            >
              {v === 5 ? "5+" : v === -1 ? "✗" : v}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between mt-2.5">
          <span className="text-[11px] text-faint">✗ = form broke</span>
          <button onClick={onSkip} className="display text-[12px] tracking-[0.08em] text-muted hover:text-ink cursor-pointer px-1 py-1">
            Not sure
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Big stepper input ────────────────────────────────────────────────────────

function Stepper({
  value,
  onChange,
  step,
  label,
  hint,
}: {
  value: string;
  onChange: (v: string) => void;
  step: number;
  label: string;
  /** The suggested number, shown greyed while the box is empty. +/- start from
   *  it, and ticking the set takes it if she typed nothing. */
  hint?: string;
}) {
  const bump = (dir: 1 | -1) => {
    const base = value !== "" ? Number(value) || 0 : Number(hint) || 0;
    const next = base + dir * step;
    onChange(next > 0 ? String(next) : "");
  };
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-stretch border border-line-strong">
        <button
          onClick={() => bump(-1)}
          className="w-10 text-muted hover:text-accent text-lg cursor-pointer shrink-0"
          aria-label={`decrease ${label}`}
        >
          −
        </button>
        <input
          type="number"
          inputMode="decimal"
          value={value}
          placeholder={hint || "0"}
          onChange={(e) => onChange(e.target.value)}
          className="stat-num w-full min-w-0 bg-transparent text-center text-[24px] text-ink outline-none py-2 placeholder:text-faint"
        />
        <button
          onClick={() => bump(1)}
          className="w-10 text-muted hover:text-accent text-lg cursor-pointer shrink-0"
          aria-label={`increase ${label}`}
        >
          +
        </button>
      </div>
      <div className="label !text-[9px] text-center mt-1">{label}</div>
    </div>
  );
}

// ─── Editable target (writes a program override) ──────────────────────────────

function TargetEditor({ ex }: { ex: Exercise }) {
  const { overrides, setOverride, removeOverride } = useApp();
  const override = overrides[ex.id];
  const effective = override?.target ?? ex.target;
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(effective);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVal(override?.target ?? ex.target);
  }, [override, ex.target]);

  if (!editing) {
    return (
      <button
        onClick={() => {
          setVal(effective);
          setEditing(true);
        }}
        className="flex items-center gap-1.5 cursor-pointer group"
        aria-label="Edit target"
      >
        <span className="display text-[13px] tracking-[0.06em] text-accent group-hover:brightness-110">
          {effective.toUpperCase()}
        </span>
        {override?.target ? (
          <span className="label !text-[9px] !text-faint">adjusted</span>
        ) : (
          <span className="text-faint text-[11px]">✎</span>
        )}
      </button>
    );
  }

  const save = async () => {
    setSaving(true);
    try {
      await setOverride(ex.id, val.trim() || null);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    setSaving(true);
    try {
      await removeOverride(ex.id);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5 w-full mt-1">
      <input
        value={val}
        onChange={(e) => setVal(e.target.value)}
        autoFocus
        className={`${inputClass} !py-1.5 !px-2.5 text-[13px] flex-1`}
      />
      <Button size="sm" onClick={save} disabled={saving}>
        Save
      </Button>
      {override?.target && (
        <button onClick={reset} className="label !text-[9px] hover:text-stop cursor-pointer">
          reset
        </button>
      )}
      <button
        onClick={() => setEditing(false)}
        aria-label="Cancel"
        className="text-faint text-sm cursor-pointer px-1"
      >
        ✕
      </button>
    </div>
  );
}

// ─── Skip or swap an exercise (today only — the plan is untouched) ────────────

const SKIP_REASONS = ["Knee not comfortable", "Equipment busy", "Out of time", "Other"];

function SkipOrSwap({
  ex,
  onSkip,
  onSwap,
}: {
  ex: Exercise;
  onSkip: (reason: string) => void;
  onSwap: (name: string, id?: string) => void;
}) {
  const [open, setOpen] = useState<null | "skip" | "swap">(null);
  const [name, setName] = useState("");
  return (
    <div className="mt-5">
      <div className="flex gap-3">
        <button onClick={() => setOpen(open === "skip" ? null : "skip")} className="label !text-faint hover:!text-muted cursor-pointer">
          Skip this exercise
        </button>
        <button onClick={() => setOpen(open === "swap" ? null : "swap")} className="label !text-faint hover:!text-muted cursor-pointer">
          Did something else instead
        </button>
      </div>
      {open === "skip" && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {[...(ex.skipReasons ?? []), ...SKIP_REASONS].map((r) => (
            <button
              key={r}
              onClick={() => onSkip(r)}
              className="display text-[11px] tracking-[0.06em] border border-line-strong text-muted px-2.5 py-1.5 cursor-pointer hover:text-ink"
            >
              {r}
            </button>
          ))}
        </div>
      )}
      {ex.alternatives?.length ? (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {ex.alternatives.map((a) => (
            <button
              key={a.id}
              onClick={() => onSwap(a.name, a.id)}
              className="display text-[11px] tracking-[0.06em] border border-line-strong text-muted px-2.5 py-1.5 cursor-pointer hover:text-accent hover:border-accent"
            >
              Do {a.name} instead{a.note ? ` · ${a.note.toLowerCase()}` : ""}
            </button>
          ))}
        </div>
      ) : null}
      {open === "swap" && (
        <div className="flex items-center gap-2 mt-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`What you did instead of ${ex.name}`}
            className={`${inputClass} !py-1.5 !px-2 !text-[12px] flex-1`}
          />
          <Button size="sm" disabled={!name.trim()} onClick={() => onSwap(name)}>
            Log it
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Add a lift the plan didn't have (today only) ────────────────────────────
// Copy: Claude's draft.

function AddLift({
  library,
  inSession,
  onAdd,
}: {
  library: LibraryEntry[];
  /** Lifts already in this session (by id), marked rather than hidden. */
  inSession: Set<string>;
  onAdd: (pick: { id?: string; name: string; loadType?: LibraryEntry["loadType"]; loadBasis?: LibraryEntry["loadBasis"] }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return library.filter((e) => e.sessions > 0 && !inSession.has(e.id)).slice(0, 6);
    const words = query.split(/\s+/);
    return library.filter((e) => words.every((w) => e.name.toLowerCase().includes(w))).slice(0, 8);
  }, [library, inSession, query]);
  const exact = library.some((e) => e.name.toLowerCase() === query);
  const when = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="label !text-faint hover:!text-accent cursor-pointer mt-5 block">
        + Add a lift
      </button>
    );
  }
  return (
    <div className="mt-5 border border-line-strong p-3">
      <div className="flex items-center justify-between">
        <span className="label">Add a lift · today only</span>
        <button onClick={() => { setOpen(false); setQ(""); }} className="label !text-faint hover:!text-muted cursor-pointer">
          Close
        </button>
      </div>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search, or name a new lift"
        className={`${inputClass} !py-2 !px-2.5 !text-[14px] mt-2`}
      />
      <div className="mt-2 space-y-1.5">
        {matches.map((e) => (
          <button
            key={e.id}
            onClick={() => { onAdd({ id: e.id, name: e.name, loadType: e.loadType, loadBasis: e.loadBasis }); setOpen(false); setQ(""); }}
            className="w-full text-left border border-line bg-surface px-2.5 py-2 cursor-pointer hover:border-accent"
          >
            <div className="display text-[15px] text-ink">{e.name}</div>
            <div className="text-[12px] text-muted">
              {inSession.has(e.id) ? "In this session · go to it" : e.lastDate ? `${e.lastSet ?? "Logged"} · ${when(e.lastDate)}` : "Not logged yet"}
            </div>
          </button>
        ))}
        {query && !exact && (
          <button
            onClick={() => { onAdd({ name: q.trim() }); setOpen(false); setQ(""); }}
            className="w-full text-left border border-dashed border-line-strong px-2.5 py-2 cursor-pointer hover:border-accent"
          >
            <div className="display text-[15px] text-accent">+ {q.trim()}</div>
            <div className="text-[12px] text-muted">New lift. Weight and reps are yours to enter.</div>
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Guided session ───────────────────────────────────────────────────────────

export default function SessionLogger({
  sessionKey,
  initialDate,
  mode: modeProp,
  fromPlan,
  onClose,
}: {
  sessionKey: SessionKey;
  initialDate?: string;
  /** Full gym session, the short version, or the home fallback. */
  mode?: SessionMode;
  /** A session from the coached plan: the logger runs its lifts, in the
   *  coach's order, and the log carries its id. */
  fromPlan?: { id: string | null; workout: Session };
  onClose: () => void;
}) {
  // Resolved, not the code template — this is the workout she actually does, so
  // it has to reflect anything the coach swapped, added, or dropped.
  const { logs, addLog, askCoach, overrides, sessions, activePhase, planConfig } = useApp();
  // A draft in progress for this session keeps the mode it was started in,
  // however the logger was reopened (Resume, Start, the calendar).
  const [draft] = useState(() => {
    const d = readSessionDraft();
    if (!d || d.sessionKey !== sessionKey || (d.planSessionId ?? null) !== (fromPlan?.id ?? null)) return null;
    // She picked a different mode and nothing in the old draft was ticked:
    // start fresh in the mode she picked rather than reopen the old one.
    const ticked = Object.values(d.doneSets ?? {}).some(Boolean);
    if (modeProp && d.mode && d.mode !== modeProp && !ticked) return null;
    return d;
  });
  const draftMode = draft?.mode;
  // An unfinished workout of a DIFFERENT session: starting this one replaces it.
  const [otherDraft] = useState(() => {
    const d = readSessionDraft();
    if (!d || (d.sessionKey === sessionKey && (d.planSessionId ?? null) === (fromPlan?.id ?? null))) return null;
    const sets = Object.values(d.doneSets ?? {}).filter(Boolean).length;
    return sets ? { sessionKey: d.sessionKey, sets } : null;
  });
  const mode: SessionMode =
    draftMode ?? modeProp ?? (sessionKey === "H1" ? "home" : sessionKey === "S1" ? "short" : "full");
  // The short version of a rotation workout is its core (Tier A) lifts only;
  // the optional ones aren't offered. Everything below reads this session.
  const coreOnly = mode === "short" && !planConfig.shortSession && planConfig.shortCoreOnly && sessionKey !== "S1";
  const fullSession = fromPlan?.workout ?? sessions[sessionKey];
  // Her sheet's holds reach the older templates too (Gym A's calf raise while
  // the right ankle waits on its exam, from her PT plan, 2026-12-10).
  const heldOut = useMemo(() => fullSession.exercises.filter((e) => heldBy(e.name)).map((e) => e.name), [fullSession]);
  const session = useMemo(() => {
    const exercises = fullSession.exercises.filter((e) => !heldOut.includes(e.name) && (!coreOnly || (e.tier ?? "A") === "A"));
    return exercises.length === fullSession.exercises.length ? fullSession : { ...fullSession, exercises };
  }, [coreOnly, fullSession, heldOut]);

  // Tier structure of this session: where the essential (Tier A) block ends and
  // whether there's anything past it. Drives the rail, the duration estimate, and
  // the "essential work done" checkpoint.
  const duration = useMemo(() => sessionDuration(session.exercises), [session.exercises]);
  const lastEssentialIdx = useMemo(() => {
    let last = -1;
    session.exercises.forEach((e, i) => {
      if (tierOf(e) === "A") last = i;
    });
    return last;
  }, [session.exercises]);
  const hasNonEssential = lastEssentialIdx >= 0 && lastEssentialIdx < session.exercises.length - 1;
  // Sessions that program their own warm-up and PT (the restart) don't need the
  // older bike-minutes field or the separate PT checklist in the intro.
  const builtInWarmup = session.exercises.some((e) => /_warmup$/.test(e.id));
  // Untiered sessions (C1/G1) default every lift to Tier A — no tier language to
  // show. Only surface tiers when the session actually distinguishes them.
  const tiered = useMemo(() => session.exercises.some((e) => tierOf(e) !== "A"), [session.exercises]);
  // The checkpoint fires only the first time she leaves the last essential lift.
  const pastCheckpoint = useRef(false);

  const prev = useMemo(() => lastSessionLog(logs, sessionKey), [logs, sessionKey]);

  const [stage, setStage] = useState<Stage>({ name: "intro" });
  const [log, setLog] = useState<SessionLogData>({
    date: initialDate ?? todayISO(),
    sessionKey,
    // Unanswered is null, never 0 — a pre-filled 0 read as "no pain".
    kneeStart: null,
    kneeEnd: null,
    schemaVersion: 2,
    bikeMin: 0,
    ptDone: false,
    exerciseTherapyDone: false,
    sets: {},
    cooldownCount: 0,
    cooldownTotal: session.cooldown.length,
    notes: "",
    sessionRPE: null,
    lastSetRIR: null,
  });
  // ── Per-exercise records: what was actually done, kept apart from the plan ──
  // Everything she changes in-session (skip, swap, equipment, per-hand) lives in
  // log.exercises, so it survives a reload with the draft and is saved as-is.
  // None of it touches the template.
  const recOf = (id: string): ExerciseRecord | undefined => log.exercises?.[id];
  const setRec = (id: string, patch: Partial<ExerciseRecord>) =>
    setLog((l) => ({
      ...l,
      exercises: { ...(l.exercises ?? {}), [id]: { ...(l.exercises?.[id] ?? { name: "" }), ...patch } },
    }));
  const dropRec = (id: string) =>
    setLog((l) => {
      const next = { ...(l.exercises ?? {}) };
      delete next[id];
      const sets = Object.fromEntries(Object.entries(l.sets).filter(([k]) => !k.startsWith(`${id}_s`)));
      return { ...l, exercises: next, sets };
    });
  // A substitution takes the planned lift's slot for this session only.
  const exercises: Exercise[] = useMemo(() => {
    const subs: Record<string, Exercise> = {};
    for (const [id, r] of Object.entries(log.exercises ?? {})) {
      if (!r.substitutedFor) continue;
      const orig = session.exercises.find((e) => e.id === r.substitutedFor!.id);
      subs[r.substitutedFor.id] = {
        id,
        name: r.name,
        sets: orig?.sets ?? 2,
        reps: orig?.reps ?? "",
        target: "your call",
        tier: orig?.tier,
        rest: orig?.rest,
        loadType: r.loadType ?? "external",
        weighted: (r.loadType ?? "external") === "external",
        ...(r.loadBasis ? { loadBasis: r.loadBasis } : {}),
      };
    }
    // Lifts she added that the plan didn't have, in the order she added them.
    const added: Exercise[] = Object.entries(log.exercises ?? {})
      .filter(([id, r]) => r.added && !session.exercises.some((e) => e.id === id))
      .sort(([, a], [, b]) => (a.position ?? 0) - (b.position ?? 0))
      .map(([id, r]) => ({
        id,
        name: r.name,
        sets: 2,
        reps: "",
        target: "your call",
        rest: "90–120 sec",
        tier: "B" as const,
        loadType: r.loadType ?? "external",
        weighted: (r.loadType ?? "external") === "external",
        ...(r.loadBasis ? { loadBasis: r.loadBasis } : {}),
      }));
    return [...session.exercises.map((e) => subs[e.id] ?? e), ...added];
  }, [log.exercises, session.exercises]);

  // Every lift on record or in any plan, for adding one to this session.
  const library = useMemo(() => buildLibrary({ logs, sessions, rotation: planConfig.sequence }), [logs, sessions, planConfig.sequence]);
  const addLift = (pick: { id?: string; name: string; loadType?: ExerciseRecord["loadType"]; loadBasis?: ExerciseRecord["loadBasis"] }) => {
    const name = pick.name.trim();
    if (!name) return;
    const known = pick.id ? library.find((e) => e.id === pick.id) : library.find((e) => e.name.toLowerCase() === name.toLowerCase());
    let id = known?.id ?? pick.id;
    if (!id) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "lift";
      const taken = new Set([...library.map((e) => e.id), ...Object.keys(log.exercises ?? {})]);
      id = `x_${slug}`;
      for (let n = 2; taken.has(id); n++) id = `x_${slug}_${n}`;
    }
    const at = exercises.findIndex((e) => e.id === id);
    if (at >= 0 && !log.exercises?.[id]?.skipped) {
      setStage({ name: "exercise", idx: at });
      return;
    }
    setRec(id, {
      name: known?.name ?? name,
      added: true,
      skipped: false,
      position: Date.now(),
      loadType: known?.loadType ?? pick.loadType ?? "external",
      ...((known?.loadBasis ?? pick.loadBasis) ? { loadBasis: known?.loadBasis ?? pick.loadBasis } : {}),
    });
    setStage({ name: "exercise", idx: exercises.length });
  };
  /** Rows for an exercise: the plan's sets (doubled for "each side"), plus any
   *  repeated sets she added. */
  const rowCount = (ex: Exercise) => {
    let max = -1;
    for (const k of Object.keys(log.sets)) {
      const m = k.match(/^(.*)_s(\d+)$/);
      if (m && m[1] === ex.id) max = Math.max(max, Number(m[2]));
    }
    return Math.max(ex.sets * (ex.side === "each" ? 2 : 1), max + 1);
  };

  /** Warm-up rows shown for an exercise: the plan's suggestion, or more if she
   *  added them. */
  const warmRows = (ex: Exercise) => {
    let max = -1;
    for (const k of Object.keys(log.sets)) {
      const m = k.match(/^(.*)_w(\d+)$/);
      if (m && m[1] === ex.id) max = Math.max(max, Number(m[2]));
    }
    return Math.max(ex.warmupSets ?? 0, max + 1);
  };

  // When Begin was pressed — the session's real length, auto-filled at the end
  // and editable there. Nothing wrote this before, so durations were absent or
  // came from the old v1 import (hence the 1- and 2-minute "sessions").
  const startedAtRef = useRef<number | null>(null);
  const [doneSets, setDoneSets] = useState<Record<string, boolean>>({});
  // Rows she changed herself. The unticked-sets ask only counts these: the
  // app's own prefill (the plan, last time's load) is never a set she did.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  // What the app suggests for each set (the plan, last time's load), shown
  // greyed in the empty boxes. Kept apart from her entries: on 2026-11-18 she
  // read the prefilled numbers as the only weights she could log.
  const [hints, setHints] = useState<Record<string, SetEntry>>({});
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  /** The prescribed rest range shown on the timer, e.g. "2–3 min". */
  const [restLabel, setRestLabel] = useState<string | null>(null);
  const [showPt, setShowPt] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [saving, setSaving] = useState(false);
  /** The first try got no answer and a second is under way. */
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Recovery inputs relocated here from the old Today card — captured at their
  // natural moment (right after training) and written to hrl_recovery so the
  // coach still sees them. Fuel-beforehand is already collected on the exercise
  // screen (log.preFuel); these two are the after/yesterday half.
  const [postFuel, setPostFuel] = useState<FuelStatus | null>(null);
  const [proteinFloor, setProteinFloor] = useState<"yes" | "close" | "no" | "unknown" | null>(null);

  // Today's readiness → autoregulation note in the intro.
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  useEffect(() => {
    const today = todayISO();
    api<Checkin[]>(`/api/checkins?since=${today}`)
      .then((rows) => setReadiness(rows.find((r) => r.date === today)?.readiness ?? null))
      .catch(() => {});
  }, []);
  const adjust = sessionAdjustment(readiness);

  // A workout resumed on a later day than it was begun: ask which day it
  // belongs to. (Nov 20: a B begun Wednesday and finished Friday was saved as
  // Wednesday's, and the plan never saw it.)
  const [startedOn, setStartedOn] = useState<string | null>(null);

  // Restore an in-progress draft for this session (survives an app reload).
  useEffect(() => {
    const d = draft;
    if (d) {
      setLog(d.log);
      if (d.log.date && d.log.date < todayISO()) setStartedOn(d.log.date);
      setDoneSets(d.doneSets ?? {});
      setTouched(d.touched ?? {});
      setHints(d.hints ?? {});
      setStage(d.stage as Stage);
      if (d.startedAt) startedAtRef.current = d.startedAt;
      if (d.restEndsAt && d.restEndsAt > Date.now()) {
        setRestEndsAt(d.restEndsAt);
        setRestLabel(d.restLabel ?? null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the draft while actively logging.
  useEffect(() => {
    if (stage.name === "exercise" || stage.name === "finish") {
      writeSessionDraft({
        sessionKey,
        planSessionId: fromPlan?.id ?? null,
        planTitle: fromPlan?.workout.label ?? null,
        mode,
        stage,
        log,
        doneSets,
        touched,
        hints,
        startedAt: startedAtRef.current,
        restEndsAt,
        restLabel,
      });
    }
  }, [stage, log, doneSets, touched, hints, sessionKey, fromPlan, mode, restEndsAt, restLabel]);

  // Voice cues (built-in speech), remembered across sessions.
  const [voiceOn, setVoiceOn] = useState(false);
  useEffect(() => {
    setVoiceOn(localStorage.getItem("volt_voice_cues") === "1");
    primeVoices();
  }, []);
  const toggleVoice = () =>
    setVoiceOn((v) => {
      const next = !v;
      localStorage.setItem("volt_voice_cues", next ? "1" : "0");
      if (!next) stopSpeaking();
      return next;
    });

  // Voice logging: speak a set → transcribe → fill the first not-yet-done set.
  const voiceFillRef = useRef<(text: string) => void>(() => {});
  const logVoice = useVoiceRecorder((text) => voiceFillRef.current(text));

  // Announce each exercise as you reach it.
  useEffect(() => {
    if (!voiceOn || stage.name !== "exercise") return;
    const ex = exercises[stage.idx];
    if (!ex) return;
    if (ex.id === "g1_note") {
      speak(ex.name);
      return;
    }
    const target = overrides[ex.id]?.target ?? ex.target;
    speak(`${ex.name}. ${ex.sets} sets of ${ex.reps}. Target ${target}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, voiceOn]);

  const setField = <K extends keyof SessionLogData>(field: K, val: SessionLogData[K]) =>
    setLog((l) => ({ ...l, [field]: val }));

  const setEntry = (key: string, v: SetEntry) => {
    setLog((l) => ({ ...l, sets: { ...l.sets, [key]: v } }));
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));
  };

  // Prefill: last session's numbers are the starting point — but only where the
  // prior effort actually matches what THIS session prescribes. A strength load
  // does not become the suggestion for a high-rep day, and a yellow morning
  // trims what's offered. See lib/prescribe.ts.
  const begin = () => {
    const l = log;
    const newHints: Record<string, SetEntry> = { ...hints };
    {
      const next: Record<string, SetEntry> = { ...l.sets };
      const records = { ...(l.exercises ?? {}) };
      for (const ex of exercises) {
        const rows = rowCount(ex);
        for (let i = 0; i < rows; i++) {
          const key = `${ex.id}_s${i}`;
          // NEVER overwrite a set she's already typed into. Re-entering a session
          // (e.g. one started yesterday) must keep her logged weights/reps, not
          // reset them to the prescription's previous-session default.
          const existing = l.sets[key];
          if (existing && (existing.reps || existing.weight || existing.duration || existing.assistWeight)) continue;
          const planIdx = ex.side === "each" ? Math.floor(i / 2) : i;
          // The target that session was planned against. If the plan's target
          // has changed since (a confirmed step, or an edit in Plans), the new
          // target leads instead of last time's load.
          const prevTarget = prev?.data.exercises?.[ex.id]?.planned?.target;
          const targetChanged =
            !ex.trial && prevTarget != null && prevTarget.trim().toLowerCase() !== ex.target.trim().toLowerCase();
          const { source, ...prescribed } = prescribeSet({
            exercise: ex,
            previous: prev?.data.sets[`${ex.id}_s${planIdx}`] ?? prev?.data.sets[key],
            readiness,
            targetChanged,
          });
          void source;
          const entry: SetEntry = { ...prescribed };
          // How the set is done, from the plan: side, hold, band.
          // "Repeat the load tolerated in A": no number in the target, so start
          // from the last comparable working weight (same lift, same setup).
          if (!entry.weight && ex.weighted !== false && !ex.timed && (ex.loadType ?? "external") === "external" && !/\d/.test(ex.target)) {
            // Only this plan's own workouts: an old phase's leg-press load is
            // not "the load tolerated in A".
            const since = activePhase?.activated_on ?? activePhase?.started_on ?? null;
            const planLogs = logs.filter(
              (r) => r.kind === "session" && planConfig.sequence.includes((r.data as SessionLogData).sessionKey as SessionKey) && (!since || r.logged_at >= since),
            );
            const lc = lastComparable(planLogs, {
              exerciseId: ex.id,
              equipment: records[ex.id]?.equipment ?? null,
              loadBasis: ex.loadBasis ?? null,
              side: null,
              variant: null,
            });
            const heaviest = lc.sets.reduce((m, p) => (Number(p.entry.weight) > Number(m?.entry.weight ?? 0) ? p : m), lc.sets[0] as PastSet | undefined);
            if (heaviest?.entry.weight) {
              entry.weight = heaviest.entry.weight;
              if (heaviest.entry.unit) entry.unit = heaviest.entry.unit;
            }
          }
          const side = ex.side === "L" || ex.side === "R" ? ex.side : ex.side === "each" ? (i % 2 === 0 ? "L" : "R") : undefined;
          // Band and bodyweight work with nothing to carry forward starts at the
          // plan's reps (low end of a range), so "10 reps, 2-sec hold" is one tap.
          const planReps = ex.reps.match(/\d+/)?.[0];
          const unloaded = ex.weighted === false && !ex.timed && ex.loadType !== "assistance";
          const shaped: SetEntry = {
            ...entry,
            ...(!entry.reps && unloaded && planReps ? { reps: planReps } : {}),
            ...(side ? { side } : {}),
            ...(ex.holdSec ? { holdSec: ex.holdSec } : {}),
            ...(ex.band ? { band: ex.band } : {}),
          };
          // The numbers are suggestions, shown greyed; only the shape of the
          // set (side, hold, band) goes into her entry.
          const { reps, weight, assistWeight, duration, unit, ...shape } = shaped;
          const hint: SetEntry = {
            ...(reps ? { reps } : {}),
            ...(weight ? { weight } : {}),
            ...(assistWeight ? { assistWeight } : {}),
            ...(duration ? { duration } : {}),
            ...(unit ? { unit } : {}),
          };
          if (Object.keys(hint).length) newHints[key] = hint;
          if (shape.side || shape.holdSec || shape.band) next[key] = { ...(l.sets[key] ?? {}), ...shape };
        }
        // Equipment defaults to what she used last time for this lift, so
        // comparisons line up without retyping it every session.
        if (!records[ex.id]?.equipment) {
          const lastEq = logs
            .filter((r) => r.kind === "session")
            .map((r) => (r.data as SessionLogData).exercises?.[ex.id]?.equipment)
            .find(Boolean);
          if (lastEq) records[ex.id] = { ...(records[ex.id] ?? { name: ex.name }), equipment: lastEq };
        }
      }
      // Record a version for every drill that offers one, defaulting to the
      // first, so the log always says which was done (she can switch it).
      const variants = { ...(l.variants ?? {}) };
      for (const ex of exercises) {
        if (ex.variants?.length && !variants[ex.id]) variants[ex.id] = ex.variants[0].key;
      }
      setLog({
        ...l,
        sets: next,
        exercises: records,
        ...(Object.keys(variants).length ? { variants } : {}),
      });
    }
    setHints(newHints);
    startedAtRef.current = Date.now();
    setStage({ name: "exercise", idx: 0 });
    setShowNote(false);
  };

  /** Elapsed minutes since Begin, for the duration field at save. */
  // Over 3 hours means the workout spanned a break (resumed the next day, or
  // the page sat open overnight): leave the length unrecorded, not 750 min.
  const elapsedMin = (): number | null => {
    if (startedAtRef.current == null) return null;
    const mins = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 60000));
    return mins <= 180 ? mins : null;
  };

  // Rest runs to the low end of the exercise's prescribed range ("2–3 min" →
  // 2:00) and shows the range. Warm-up sets don't start a timer.
  // Reps-left ask, keyed by exercise id, and the "filled in but not ticked"
  // check before leaving a lift.
  const [rirAsk, setRirAsk] = useState<string | null>(null);
  const [leaveAsk, setLeaveAsk] = useState<{ idx: number; keys: string[] } | null>(null);
  /** Loaded lifts, where reps-left decides the next weight. */
  const needsRirAsk = (id: string): boolean => {
    const ex = exercises.find((e) => e.id === id);
    if (!ex) return false;
    const loadType = log.exercises?.[id]?.loadType ?? defaultRecord(ex).loadType ?? "external";
    return (loadType === "external" && ex.weighted !== false && !ex.timed) || loadType === "assistance";
  };
  const completeSet = (key: string, isLastSetOfExercise: boolean, rest?: string) => {
    // Ticking a set she didn't type into takes the suggested numbers.
    const hint = hints[key];
    if (!doneSets[key] && hint) {
      const entry = log.sets[key] ?? {};
      const own = Object.fromEntries(Object.entries(entry).filter(([, v]) => v != null && v !== ""));
      const missing = Object.fromEntries(Object.entries(hint).filter(([f]) => !(f in own)));
      if (["reps", "weight", "assistWeight", "duration"].some((f) => f in missing)) setEntry(key, { ...missing, ...own });
    }
    // The last working set just went in: ask reps-left while it's fresh.
    if (!doneSets[key] && isLastSetOfExercise && /_s\d+$/.test(key)) {
      const id = key.replace(/_s\d+$/, "");
      if (needsRirAsk(id) && log.exercises?.[id]?.rir == null) setRirAsk(id);
    }
    setDoneSets((d) => {
      const next = { ...d, [key]: !d[key] };
      if (next[key] && !isLastSetOfExercise && !/_w\d+$/.test(key)) {
        const r = restRange(rest);
        setRestEndsAt(Date.now() + (r?.min ?? REST_SECONDS) * 1000);
        setRestLabel(r?.label ?? null);
      }
      return next;
    });
  };

  const goTo = (idx: number) => {
    setRestEndsAt(null);
    setRirAsk(null);
    setLeaveAsk(null);
    setShowNote(false);
    if (idx < 0) setStage({ name: "intro" });
    else if (idx >= exercises.length) {
      // Auto-fill the elapsed time on arrival; she can correct it below.
      const mins = elapsedMin();
      if (mins != null) setLog((l) => (l.durationMin == null ? { ...l, durationMin: mins } : l));
      setStage({ name: "finish" });
    } else setStage({ name: "exercise", idx });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const skipped = new Set(Object.entries(log.exercises ?? {}).filter(([, r]) => r.skipped).map(([id]) => id));
    // Only sets marked done are real — prefilled-but-unperformed sets drop out,
    // and a skipped exercise keeps no sets.
    const performedSets: Record<string, SetEntry> = {};
    for (const [key, entry] of Object.entries(log.sets)) {
      const id = key.replace(/_[sw]\d+$/, "");
      if (skipped.has(id)) continue;
      if (doneSets[key] && (entry.reps || entry.weight || entry.duration || entry.assistWeight || entry.holdSec))
        performedSets[key] = entry;
    }
    // A version choice only means something for a drill she actually did.
    const doneIds = new Set(Object.keys(performedSets).map((k) => k.replace(/_[sw]\d+$/, "")));
    const variants = Object.fromEntries(
      Object.entries(log.variants ?? {}).filter(([id]) => doneIds.has(id)),
    );
    // The log's own memory of each exercise: its name and the dose PLANNED today,
    // kept apart from the sets she did. Later plan edits never change these.
    const records: Record<string, ExerciseRecord> = {};
    session.exercises.forEach((ex, position) => {
      const r = log.exercises?.[ex.id];
      const variant = ex.variants?.find((v) => v.key === log.variants?.[ex.id]);
      records[ex.id] = {
        ...defaultRecord(ex),
        ...(r ?? {}),
        name: ex.name,
        position,
        planned: { sets: ex.sets, reps: variant?.reps ?? ex.reps, target: ex.target, ...(ex.rest ? { rest: ex.rest } : {}) },
      };
    });
    for (const [id, r] of Object.entries(log.exercises ?? {})) {
      if (!r.substitutedFor) continue;
      const at = session.exercises.findIndex((e) => e.id === r.substitutedFor!.id);
      records[id] = { ...r, position: at + 0.5, planned: null };
    }
    // Added lifts go after the plan's, in the order she added them.
    exercises
      .filter((ex) => log.exercises?.[ex.id]?.added && !session.exercises.some((e) => e.id === ex.id))
      .forEach((ex, n) => {
        records[ex.id] = { ...log.exercises![ex.id], position: session.exercises.length + n, planned: null };
      });
    const payload: SessionLogData = {
      ...log,
      sets: performedSets,
      variants: Object.keys(variants).length ? variants : undefined,
      schemaVersion: 2,
      mode,
      planId: activePhase?.id && activePhase.id !== "seed" ? activePhase.id : null,
      planName: activePhase?.name ?? null,
      ...(fromPlan?.id ? { planSessionId: fromPlan.id } : {}),
      sessionLabel: session.label,
      exercises: records,
    };
    // One id per workout, kept in the draft, so a repeated save (the retry
    // below, a second tap, or a tap after the app reloads) can't log it twice.
    const clientId = log.clientId ?? newSaveId();
    if (!log.clientId) setLog((l) => ({ ...l, clientId }));
    try {
      const row = await saveLog(
        { logged_at: payload.date, kind: "session", session_key: sessionKey, data: { ...payload, clientId } },
        { onRetry: () => setRetrying(true) },
      );
      addLog(row);
      // Relocated recovery inputs → hrl_recovery for the session date, keeping the
      // coach's recovery line fed. Best-effort; a failure never blocks the log.
      if (postFuel || proteinFloor) {
        api("/api/recovery", {
          method: "POST",
          body: JSON.stringify({
            date: payload.date,
            ...(postFuel ? { post_training_fuel: postFuel } : {}),
            ...(proteinFloor ? { protein_floor: proteinFloor } : {}),
          }),
        }).catch(() => {});
      }
      clearSessionDraft();
      setStage({ name: "saved", row });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
      setRetrying(false);
    }
  };

  const dayName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const dayQuestion = startedOn ? (
    <div className="mt-4 border border-hold p-3">
      <div className="text-[13px] text-ink leading-snug">You started this on {dayName(startedOn)}. Which day is it for?</div>
      <div className="flex gap-2 mt-2.5">
        <Button
          size="sm"
          onClick={() => {
            setField("date", todayISO());
            setStartedOn(null);
          }}
        >
          Today
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setStartedOn(null)}>
          {new Date(`${startedOn}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })}
        </Button>
      </div>
    </div>
  ) : null;

  // ── INTRO ──
  if (stage.name === "intro") {
    return (
      <div className="px-5 pb-8 fade-up">
        <div className="pt-6 flex justify-between items-baseline">
          <button onClick={onClose} className="label hover:text-muted cursor-pointer">
            ← Exit
          </button>
          <span className="display bg-accent text-accent-ink text-[13px] tracking-[0.06em] px-2.5 py-0.5">
            {/* A plan workout's own letter ("Full Body D" → D), not the old rotation key it logs under. */}
            {fromPlan ? (session.label.trim().split(/\s+/).pop()?.match(/^[A-Z]$/)?.[0] ?? sessionKey) : sessionKey}
          </span>
        </div>
        <h1 className="display-i text-[52px] text-ink mt-5">
          {session.label.split(" ")[0]}
          <br />
          {session.label.split(" ").slice(1).join(" ") || session.subtitle.split(" ")[0]}
        </h1>
        <div className="label !text-muted mt-3">
          {coreOnly ? "CORE LIFTS ONLY" : session.subtitle.toUpperCase()} · ≈
          {mode === "full" && planConfig.schedule.targetMinutes ? planConfig.schedule.targetMinutes.join("–") : duration.normal} min
        </div>
        {/* Tier rail — how the session is shaped: essential → useful → optional */}
        {tiered && (
          <>
            <div className="flex gap-1 mt-3.5">
              {exercises.map((e) => (
                <span key={e.id} className={`flex-1 h-1.5 ${TIER_BAR[tierOf(e)]}`} />
              ))}
            </div>
            <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
              {(["A", "B", "C"] as Tier[]).map((t) => {
                const n = exercises.filter((e) => tierOf(e) === t).length;
                if (!n) return null;
                return (
                  <span
                    key={t}
                    className={`display text-[10px] tracking-[0.08em] px-1.5 py-0.5 ${TIER_TAG[t]}`}
                  >
                    {n} {tierLabel(t)}
                  </span>
                );
              })}
            </div>
            <div className="label !text-faint mt-2">
              {/* With the plan's own range in the header, a lower "everything"
                  estimate (sets and rests only) read as a third length. */}
              {mode === "full" && planConfig.schedule.targetMinutes
                ? `Essential lifts alone ≈${duration.essential} min`
                : `Essential alone ≈${duration.essential} min · everything ≈${duration.all} min`}
            </div>
          </>
        )}
        {prev && (
          <div className="label mt-2">
            Last time: {prev.logged_at} — your numbers are pre-loaded
          </div>
        )}
        {heldOut.length > 0 && <div className="label !text-hold mt-2">On hold for now: {heldOut.join(", ")}</div>}

        {adjust && (
          <div
            className={`mt-5 border-l-[3px] pl-3.5 py-2 ${
              adjust.tone === "stop" ? "border-stop" : "border-hold"
            }`}
          >
            <div
              className={`label !text-[9px] ${
                adjust.tone === "stop" ? "!text-stop" : "!text-hold"
              }`}
            >
              {adjust.title}
            </div>
            <div className="text-[13px] text-ink leading-snug mt-1">{adjust.note}</div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 mt-7">
          <Field label="Knee start (0–10)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={log.kneeStart ?? ""}
              placeholder="—"
              onChange={(e) => setField("kneeStart", e.target.value.trim() === "" ? null : Number(e.target.value))}
              className={`${inputClass} stat-num !text-[22px] text-center`}
            />
          </Field>
          {!builtInWarmup && (
            <Field label="Bike warm-up (min)">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={log.bikeMin}
                onChange={(e) => setField("bikeMin", +e.target.value)}
                className={`${inputClass} stat-num !text-[22px] text-center`}
              />
            </Field>
          )}
        </div>

        {/* Asked before the work, while the answer is still known. Optional —
            nothing here blocks starting. */}
        <div className="mt-5 border border-line p-3.5">
          <SectionLabel>Before you start</SectionLabel>
          <div className="label !text-[9px] mt-2 mb-2">Fuel beforehand</div>
          <ChipGroup
            cols={3}
            options={FUEL_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={log.preFuel?.status ?? null}
            onChange={(v) =>
              setField("preFuel", { ...log.preFuel, status: (v as FuelStatus) ?? null })
            }
          />
          {log.preFuel?.status && log.preFuel.status !== "nothing" && (
            <>
              <div className="label !text-[9px] mt-3 mb-2">How long before</div>
              <ChipGroup
                cols={4}
                options={FUEL_TIMING_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                value={log.preFuel?.timing ?? null}
                onChange={(v) =>
                  setField("preFuel", { ...log.preFuel, status: log.preFuel?.status ?? null, timing: (v as FuelTiming) ?? null })
                }
              />
            </>
          )}

        </div>

        {!builtInWarmup && (
        <div className="mt-5 border border-line p-3.5">
          <div className="flex items-center justify-between">
            <SectionLabel>PT compliance</SectionLabel>
            <button
              onClick={() => setShowPt((s) => !s)}
              className="label !text-[9px] hover:text-muted cursor-pointer mb-2"
            >
              {showPt ? "hide" : "protocol"}
            </button>
          </div>
          {(
            [
              { field: "ptDone", label: "PT / mobility warm-up — optional (Spear — 18 min, after bike)" },
              { field: "exerciseTherapyDone", label: "Exercise Therapy done separately (AM / midday)" },
            ] as const
          ).map(({ field, label }) => (
            <label key={field} className="flex items-start gap-2.5 text-[13px] text-ink mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={log[field]}
                onChange={(e) => setField(field, e.target.checked)}
                className="mt-0.5 accent-[#d8ff3e]"
              />
              {label}
            </label>
          ))}
          {showPt && (
            <div className="mt-2 pt-2 border-t border-line space-y-2">
              <div>
                <div className="label !text-[9px] mb-1">PT circuit</div>
                {PT_CIRCUIT.map((p) => (
                  <div key={p.name} className="text-xs text-muted">
                    {p.name} — {spearDose(p)}
                  </div>
                ))}
              </div>
              <div>
                <div className="label !text-[9px] mb-1">Exercise therapy</div>
                {EXERCISE_THERAPY.map((p) => (
                  <div key={p.name} className="text-xs text-muted">
                    {p.name} — {p.duration}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        )}

        {otherDraft && (
          <div className="mt-6 text-[12.5px] text-muted leading-snug border-l-[3px] border-hold pl-3">
            {`Beginning this replaces the unfinished ${sessions[otherDraft.sessionKey as SessionKey]?.label ?? otherDraft.sessionKey} (${otherDraft.sets} set${otherDraft.sets === 1 ? "" : "s"} ticked).`}
          </div>
        )}
        <Button size="lg" className="mt-6" onClick={begin}>
          Begin →
        </Button>
      </div>
    );
  }

  // ── EXERCISE ──
  if (stage.name === "exercise") {
    const idx = stage.idx;
    const ex: Exercise = exercises[idx];
    const isInfoOnly = ex.id === "g1_note";
    // Leave this lift forward. The "essential done" checkpoint comes the first
    // time she leaves the last Tier A lift.
    const advance = () => {
      if (idx === lastEssentialIdx && hasNonEssential && !pastCheckpoint.current) {
        setStage({ name: "checkpoint" });
      } else {
        goTo(idx + 1);
      }
    };
    const rec = recOf(ex.id);
    const base = defaultRecord(ex);
    const loadType = rec?.loadType ?? base.loadType ?? "external";
    const isAssisted = loadType === "assistance";
    const weighted = loadType === "external" && ex.weighted !== false;
    const isBand = loadType === "band";
    const basis = rec?.loadBasis ?? ex.loadBasis ?? null;
    const skipped = !!rec?.skipped;
    const swappedFrom = rec?.substitutedFor ?? null;
    const added = !!rec?.added && !session.exercises.some((e) => e.id === ex.id);
    const planned = session.exercises.find((e) => e.id === (swappedFrom?.id ?? ex.id)) ?? ex;
    const rows = rowCount(ex);
    const unit = (Object.entries(log.sets).find(([k]) => k.startsWith(`${ex.id}_s`))?.[1]?.unit ?? "lb") as "lb" | "kg";
    const activeVariant = ex.variants?.length
      ? (ex.variants.find((v) => v.key === log.variants?.[ex.id]) ?? ex.variants[0])
      : null;
    const fixedSide = ex.side === "L" || ex.side === "R" ? ex.side : null;
    // Last comparable: same lift, same equipment, same load basis, same side,
    // same version. Anything else is shown as a labelled reference, never compared.
    const ctx = {
      exerciseId: ex.id,
      equipment: rec?.equipment ?? null,
      loadBasis: basis,
      side: fixedSide,
      variant: activeVariant?.key ?? null,
    };
    const last = lastComparable(logs, ctx);
    const planSince = activePhase?.activated_on ?? activePhase?.started_on ?? null;
    const best = weighted ? comparableBest(logs, ctx) : 0;
    const fmtPast = (p: PastSet) =>
      [
        p.entry.side,
        p.entry.duration,
        p.entry.reps ? `${p.entry.reps}` : null,
        p.entry.weight ? `×${p.entry.weight}${p.entry.unit === "kg" ? "kg" : ""}${p.record?.loadBasis === "per_hand" ? "/hand" : ""}` : null,
        p.entry.assistWeight ? `@${p.entry.assistWeight} assist` : null,
        p.entry.holdSec ? `${p.entry.holdSec}s hold` : null,
      ]
        .filter(Boolean)
        .join(" ");
    const shortDate = (d: string) =>
      new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

    const copyLast = () => {
      const src = last.sets;
      if (!src.length) return;
      setLog((l) => {
        const sets = { ...l.sets };
        let n = 0;
        for (let i = 0; i < Math.max(rows, src.length); i++) {
          const key = `${ex.id}_s${i}`;
          if (doneSets[key]) continue;
          const from = src[Math.min(n, src.length - 1)];
          n++;
          const { extra, ...entry } = from.entry;
          void extra;
          sets[key] = { ...entry, ...(i >= ex.sets ? { extra: true } : {}) };
          if (n >= src.length) break;
        }
        return { ...l, sets };
      });
      // Copying is her action: those rows count as changed by her.
      const copied: string[] = [];
      for (let i = 0, n = 0; i < Math.max(rows, src.length) && n < src.length; i++) {
        const key = `${ex.id}_s${i}`;
        if (doneSets[key]) continue;
        copied.push(key);
        n++;
      }
      setTouched((t) => ({ ...t, ...Object.fromEntries(copied.map((k) => [k, true])) }));
    };
    const addSet = () => {
      const key = `${ex.id}_s${rows}`;
      const prevEntry = log.sets[`${ex.id}_s${rows - 1}`] ?? {};
      setEntry(key, { ...prevEntry, extra: true });
    };
    const setUnit = (u: "lb" | "kg") =>
      setLog((l) => ({
        ...l,
        sets: Object.fromEntries(
          Object.entries(l.sets).map(([k, v]) => [k, k.startsWith(`${ex.id}_s`) ? { ...v, unit: u } : v]),
        ),
      }));
    const setBand = (band: string) =>
      setLog((l) => ({
        ...l,
        sets: Object.fromEntries(
          Object.entries(l.sets).map(([k, v]) => [k, k.startsWith(`${ex.id}_s`) ? { ...v, band } : v]),
        ),
      }));

    // Voice logging fills the first not-yet-completed set of this exercise.
    voiceFillRef.current = (text: string) => {
      const { reps, weight } = parseSetSpeech(text);
      if (!reps && !weight) return;
      for (let i = 0; i < rows; i++) {
        const key = `${ex.id}_s${i}`;
        if (!doneSets[key]) {
          const cur = log.sets[key] ?? {};
          setEntry(key, {
            ...cur,
            ...(reps ? { reps } : {}),
            ...(weight && weighted ? { weight } : {}),
          });
          break;
        }
      }
    };

    return (
      <div className="px-5 pb-8 fade-up" key={ex.id}>
        {dayQuestion}
        {/* Progress header */}
        <div className="pt-6 flex justify-between items-center">
          <button onClick={onClose} className="label hover:text-muted cursor-pointer">
            ← Exit
          </button>
          <div className="flex items-center gap-3">
            {mode !== "full" && (
              <span className="display text-[10px] tracking-[0.1em] border border-hold text-hold px-1.5 py-0.5">
                {mode === "short" ? "Short version" : "Home"}
              </span>
            )}
            {speechSupported() && (
              <button
                onClick={toggleVoice}
                aria-label={voiceOn ? "Turn off voice cues" : "Turn on voice cues"}
                className={`display text-[11px] tracking-[0.08em] border px-2 py-1 cursor-pointer transition-colors ${
                  voiceOn
                    ? "border-accent text-accent"
                    : "border-line-strong text-faint hover:text-muted"
                }`}
              >
                {voiceOn ? "◉ Voice" : "○ Voice"}
              </button>
            )}
            <span className="stat-num text-[15px] text-muted">
              {idx + 1}
              <span className="text-faint">/{exercises.length}</span>
            </span>
          </div>
        </div>
        <div className="flex gap-1 mt-3">
          {exercises.map((e, i) => (
            <span
              key={e.id}
              className={`flex-1 h-[4px] ${TIER_BAR[tierOf(e)]} ${
                i === idx ? "ring-1 ring-inset ring-white" : i > idx ? "opacity-40" : ""
              } ${recOf(e.id)?.skipped ? "opacity-20" : ""}`}
            />
          ))}
        </div>

        {/* Exercise poster */}
        {tiered && (
          <div className="mt-5">
            <span
              className={`display text-[10px] tracking-[0.1em] px-1.5 py-0.5 ${TIER_TAG[tierOf(ex)]}`}
            >
              {tierLabel(tierOf(ex))}
            </span>
          </div>
        )}
        <h2 className={`display-i text-[38px] text-ink leading-[0.95] ${tiered ? "mt-2.5" : "mt-6"} ${skipped ? "line-through opacity-50" : ""}`}>
          {ex.name}
        </h2>
        {swappedFrom && (
          <div className="label !text-hold mt-1.5">
            In place of {swappedFrom.name} · today only{" "}
            <button
              onClick={() => {
                dropRec(ex.id);
                setRec(swappedFrom.id, { skipped: false, skipReason: undefined });
              }}
              className="!text-faint hover:!text-muted cursor-pointer underline"
            >
              undo
            </button>
          </div>
        )}
        {added && (
          <div className="label !text-hold mt-1.5">
            Added · not in the plan · today only{" "}
            <button
              onClick={() => {
                dropRec(ex.id);
                goTo(idx - 1);
              }}
              className="!text-faint hover:!text-muted cursor-pointer underline"
            >
              remove
            </button>
          </div>
        )}
        {/* PLANNED — the plan's dose, kept apart from what she does below. */}
        {!added && (
        <div className="flex items-center gap-3 mt-2.5 flex-wrap">
          <span className="label !text-faint">Planned</span>
          <span className="label !text-muted">
            {activeVariant ? activeVariant.reps.toUpperCase() : `${planned.sets} × ${planned.reps.toUpperCase()}`}
          </span>
          {!swappedFrom && <TargetEditor ex={ex} />}
          {ex.trial && !swappedFrom && !overrides[ex.id] && (
            <span className="display text-[10px] tracking-[0.1em] border border-hold text-hold px-1.5 py-0.5">Trial range</span>
          )}
        </div>
        )}
        {ex.trial && !swappedFrom && !overrides[ex.id] && !skipped && (
          <div className="text-[12px] text-muted leading-snug mt-2">
            First-session trial, not a limit. After the warm-up: 5+ clean reps left and comfortable → go up a little;
            fewer than 2 left → go down.
          </div>
        )}
        {ex.variants && ex.variants.length > 1 && (
          <div className="mt-3">
            <div className="label !text-[9px] mb-1.5">Which version did you do?</div>
            <div className="flex gap-1.5 flex-wrap">
              {ex.variants.map((v) => {
                const on = activeVariant?.key === v.key;
                return (
                  <button
                    key={v.key}
                    onClick={() =>
                      setLog((l) => ({ ...l, variants: { ...(l.variants ?? {}), [ex.id]: v.key } }))
                    }
                    aria-pressed={on}
                    className={`display text-[11px] tracking-[0.06em] border px-2.5 py-1.5 cursor-pointer transition-colors ${
                      on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted hover:text-accent"
                    }`}
                  >
                    {v.name}
                  </button>
                );
              })}
            </div>
            {activeVariant?.note && (
              <div className="text-[12px] text-muted mt-1.5 leading-snug">{activeVariant.note}</div>
            )}
          </div>
        )}

        {/* Last comparable — one tap copies it into the sets below. A load from
            BEFORE this plan is shown for reference only on a trial-range lift:
            one tap must never load an old phase's weight over the trial range. */}
        {!isInfoOnly && !skipped && (
          <div className="mt-3">
            {last.sets.length && ex.trial && planSince && last.sets[0].date < planSince ? (
              <div className="text-[11px] text-faint leading-snug">
                Before this plan ({shortDate(last.sets[0].date)}):{" "}
                <span className="num text-muted">{last.sets.map(fmtPast).join(" · ")}</span> — reference only. Start from the
                trial range.
              </div>
            ) : last.sets.length ? (
              <button
                onClick={copyLast}
                className="border border-line-strong inline-flex items-center gap-2 px-2.5 py-1.5 cursor-pointer hover:border-accent group"
              >
                <span className="label !text-[9px]">Last · {shortDate(last.sets[0].date)}</span>
                <span className="num text-[13px] text-ink">{last.sets.map(fmtPast).join(" · ")}</span>
                <span className="label !text-accent group-hover:brightness-110">Copy</span>
              </button>
            ) : last.reference ? (
              <div className="text-[11px] text-faint leading-snug">
                No earlier set on this setup. On a different or unrecorded setup ({shortDate(last.reference.date)}):{" "}
                <span className="num text-muted">{fmtPast(last.reference)}</span> — not compared.
              </div>
            ) : null}
          </div>
        )}
        {ex.note && (
          <div className="mt-3">
            <button
              onClick={() => setShowNote((s) => !s)}
              className="label !text-accent cursor-pointer"
            >
              {showNote ? "− Coach note" : "+ Coach note"}
            </button>
            {showNote && (
              <div className="text-[13px] text-muted leading-relaxed mt-2 border-l-[3px] border-accent pl-3">
                {ex.note}
              </div>
            )}
          </div>
        )}

        {/* Setup: equipment, per hand / total, unit, band. Saved with the log so
            sets on different equipment are never compared. */}
        {!isInfoOnly && !skipped && (weighted || isAssisted || isBand) && (
          <div className="mt-4 border border-line p-2.5 space-y-2">
            {(weighted || isAssisted) && (
              <div className="flex items-center gap-2">
                <span className="label !text-[9px] w-16 shrink-0">Machine</span>
                <input
                  value={rec?.equipment ?? ""}
                  placeholder="optional — which machine / gym"
                  onChange={(e) => setRec(ex.id, { equipment: e.target.value || undefined })}
                  className={`${inputClass} !py-1.5 !px-2 !text-[12px] flex-1`}
                />
              </div>
            )}
            {weighted && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="label !text-[9px] w-16 shrink-0">Weight is</span>
                {(["total", "per_hand"] as const).map((b) => (
                  <button
                    key={b}
                    onClick={() => setRec(ex.id, { loadBasis: basis === b ? undefined : b })}
                    className={`display text-[11px] tracking-[0.06em] border px-2 py-1 cursor-pointer ${
                      basis === b ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted hover:text-ink"
                    }`}
                  >
                    {b === "total" ? "Total" : "Per hand"}
                  </button>
                ))}
                <span className="flex-1" />
                {(["lb", "kg"] as const).map((u) => (
                  <button
                    key={u}
                    onClick={() => setUnit(u)}
                    className={`display text-[11px] tracking-[0.06em] border px-2 py-1 cursor-pointer ${
                      unit === u ? "border-accent text-accent" : "border-line-strong text-faint hover:text-muted"
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}
            {isBand && (
              <div className="flex items-center gap-2">
                <span className="label !text-[9px] w-16 shrink-0">Band</span>
                <input
                  value={log.sets[`${ex.id}_s0`]?.band ?? ex.band ?? ""}
                  onChange={(e) => setBand(e.target.value)}
                  className={`${inputClass} !py-1.5 !px-2 !text-[12px] flex-1`}
                />
              </div>
            )}
          </div>
        )}

        {/* Sets — what she did */}
        {!isInfoOnly && skipped && !swappedFrom && (
          <div className="mt-6 border border-dashed border-line-strong p-3.5">
            <div className="label !text-faint">Skipped{rec?.skipReason ? ` · ${rec.skipReason}` : ""}</div>
            <button
              onClick={() => setRec(ex.id, { skipped: false, skipReason: undefined })}
              className="label !text-accent mt-2 cursor-pointer"
            >
              Undo skip
            </button>
          </div>
        )}
        {!isInfoOnly && !skipped && (
          <div className="mt-6 space-y-3">
            {/* Warm-up sets — progressively heavier, well short of fatigue, logged
                apart from the working sets (never counted as one). */}
            {(ex.warmupSets ?? 0) > 0 && (
              <div className="border border-dashed border-line-strong p-2.5 space-y-2">
                <div className="label !text-[9px]">Warm-up sets · separate from working sets</div>
                {Array.from({ length: warmRows(ex) }).map((_, i) => {
                  const key = `${ex.id}_w${i}`;
                  const entry = log.sets[key] ?? {};
                  const done = !!doneSets[key];
                  return (
                    <div key={key} className={`flex items-end gap-2 ${done ? "opacity-60" : ""}`}>
                      <span className="label !text-[10px] w-7 pb-3 shrink-0">W{i + 1}</span>
                      <Stepper value={entry.reps ?? ""} onChange={(v) => setEntry(key, { ...entry, reps: v })} step={1} label="Reps" />
                      {weighted && (
                        <Stepper
                          value={entry.weight ?? ""}
                          onChange={(v) => setEntry(key, { ...entry, weight: v, unit })}
                          step={unit === "kg" ? 2.5 : 5}
                          label={`${unit}${basis === "per_hand" ? " / hand" : ""}`}
                        />
                      )}
                      <button
                        onClick={() => completeSet(key, true)}
                        aria-label={`warm-up ${i + 1} done`}
                        className={`display w-12 h-[46px] mb-[17px] text-[18px] shrink-0 cursor-pointer transition-colors ${
                          done ? "bg-muted text-bg" : "border border-line-strong text-faint hover:border-accent hover:text-accent"
                        }`}
                      >
                        ✓
                      </button>
                    </div>
                  );
                })}
                <button
                  onClick={() => setEntry(`${ex.id}_w${warmRows(ex)}`, {})}
                  className="label !text-faint hover:!text-muted cursor-pointer"
                >
                  + Warm-up set
                </button>
              </div>
            )}
            <div className="label !text-faint">Working sets</div>
            {logVoice.supported && (
              <div>
                <button
                  onClick={logVoice.recording ? logVoice.stop : logVoice.start}
                  disabled={logVoice.busy}
                  className={`display text-[11px] tracking-[0.08em] border px-3 py-1.5 cursor-pointer transition-colors ${
                    logVoice.recording
                      ? "border-stop text-stop"
                      : "border-line-strong text-muted hover:text-accent hover:border-accent"
                  }`}
                >
                  {logVoice.busy
                    ? "Logging…"
                    : logVoice.recording
                      ? "◉ Stop — then it fills"
                      : "◉ Talk to log a set"}
                </button>
                {logVoice.error && (
                  <span className="text-[11px] text-stop ml-2">{logVoice.error}</span>
                )}
              </div>
            )}
            {Array.from({ length: rows }).map((_, i) => {
              const key = `${ex.id}_s${i}`;
              const entry = log.sets[key] ?? {};
              const done = !!doneSets[key];
              const isExtra = !!entry.extra || i >= ex.sets * (ex.side === "each" ? 2 : 1);
              return (
                <div key={key} className={`${done ? "opacity-60" : ""}`}>
                  <div className="flex items-end gap-2">
                    <span className="label !text-[10px] w-7 pb-3 shrink-0">
                      {isExtra ? "+" : "S"}
                      {i + 1}
                    </span>
                    {(ex.side === "each" || fixedSide) && (
                      <button
                        onClick={() => !fixedSide && setEntry(key, { ...entry, side: entry.side === "L" ? "R" : "L" })}
                        className={`display w-9 h-[46px] mb-[17px] text-[14px] shrink-0 border ${
                          fixedSide ? "border-line text-muted" : "border-line-strong text-ink cursor-pointer hover:border-accent"
                        }`}
                        aria-label="side"
                      >
                        {entry.side ?? fixedSide ?? "—"}
                      </button>
                    )}
                    {ex.timed ? (
                      <div className="flex-1">
                        <input
                          type="text"
                          placeholder={hints[key]?.duration ?? "45 sec"}
                          value={entry.duration ?? ""}
                          onChange={(e) => setEntry(key, { ...entry, duration: e.target.value })}
                          className={`${inputClass} stat-num !text-[20px] text-center`}
                        />
                        <div className="label !text-[9px] text-center mt-1">Duration</div>
                      </div>
                    ) : (
                      <Stepper
                        value={entry.reps ?? ""}
                        onChange={(v) => setEntry(key, { ...entry, reps: v })}
                        step={1}
                        label="Reps"
                        hint={hints[key]?.reps}
                      />
                    )}
                    {isAssisted && (
                      <Stepper
                        value={entry.assistWeight ?? ""}
                        onChange={(v) => setEntry(key, { ...entry, assistWeight: v })}
                        step={5}
                        label={`Assist ${unit}`}
                        hint={hints[key]?.assistWeight}
                      />
                    )}
                    {weighted && (
                      <Stepper
                        value={entry.weight ?? ""}
                        onChange={(v) => setEntry(key, { ...entry, weight: v, unit })}
                        step={unit === "kg" ? 2.5 : 5}
                        label={`${unit}${basis === "per_hand" ? " / hand" : ""}`}
                        hint={hints[key]?.weight}
                      />
                    )}
                    {(isBand || ex.holdSec) && (
                      <div className="w-16 shrink-0">
                        <input
                          type="number"
                          inputMode="decimal"
                          value={entry.holdSec ?? ""}
                          placeholder="0"
                          onChange={(e) => setEntry(key, { ...entry, holdSec: e.target.value })}
                          className={`${inputClass} stat-num !text-[20px] text-center !px-1`}
                        />
                        <div className="label !text-[9px] text-center mt-1">Hold s</div>
                      </div>
                    )}
                    <button
                      onClick={() => completeSet(key, i === rows - 1, ex.rest)}
                      aria-label={`set ${i + 1} done`}
                      className={`display w-12 h-[46px] mb-[17px] text-[18px] shrink-0 cursor-pointer transition-colors ${
                        done
                          ? "bg-accent text-accent-ink tick"
                          : "border border-line-strong text-faint hover:border-accent hover:text-accent"
                      }`}
                    >
                      ✓
                    </button>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={addSet} className="display text-[11px] tracking-[0.08em] border border-line-strong text-muted px-2.5 py-1.5 cursor-pointer hover:text-accent hover:border-accent">
                + Repeat a set
              </button>
              {weighted && best > 0 && (
                <span className="label !text-[9px]">
                  Best on this setup: {best} lb{basis === "per_hand" ? "/hand" : ""}
                </span>
              )}
            </div>
            {/* Clean reps left on the last working set — what decides the next
                weight. Unanswered stays unanswered (the lift then holds). */}
            {(weighted || isAssisted || loadType === "bodyweight") && (
              <div>
                <div className="label !text-[9px] mb-1.5">Clean reps left on the last working set</div>
                <div className="flex gap-1">
                  {[5, 4, 3, 2, 1, 0, -1].map((v) => {
                    const on = rec?.rir === v;
                    return (
                      <button
                        key={v}
                        onClick={() => setRec(ex.id, { rir: on ? null : v })}
                        className={`display flex-1 text-[12px] py-1.5 border cursor-pointer ${
                          on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted hover:text-ink"
                        }`}
                      >
                        {v === 5 ? "5+" : v === -1 ? "✗" : v}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[10px] text-faint mt-1">✗ = form broke. Leave blank if you&apos;re not sure — it stays unrecorded.</div>
              </div>
            )}
          </div>
        )}
        {isInfoOnly && ex.note && !showNote && (
          <div className="text-[13px] text-muted leading-relaxed mt-5 border-l-[3px] border-hold pl-3">
            {ex.note}
          </div>
        )}

        {/* Skip or swap — for today only; the plan is untouched. */}
        {!isInfoOnly && !skipped && !swappedFrom && !added && (
          <SkipOrSwap
            ex={ex}
            onSkip={(reason) => {
              setRec(ex.id, { skipped: true, skipReason: reason });
              goTo(idx + 1);
            }}
            onSwap={(name, altId) => {
              const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "sub";
              const known = Object.values(sessions)
                .flatMap((s) => s.exercises)
                .find((e) => (altId ? e.id === altId : e.name.toLowerCase() === name.trim().toLowerCase()));
              const id = known && known.id !== ex.id ? known.id : `x_${slug}`;
              setRec(ex.id, { skipped: true, skipReason: `swapped for ${name.trim()}` });
              setRec(id, {
                name: known?.name ?? name.trim(),
                substitutedFor: { id: ex.id, name: ex.name },
                loadType: known ? defaultRecord(known).loadType : "external",
                ...(known?.loadBasis ? { loadBasis: known.loadBasis } : {}),
              });
            }}
          />
        )}

        <AddLift library={library} inSession={new Set(exercises.map((e) => e.id))} onAdd={addLift} />

        {/* Sets filled in but never ticked: only ticked sets are saved, so ask
            before they silently drop out. */}
        {leaveAsk?.idx === idx && (
          <div className="mt-6 border border-hold p-3.5">
            <div className="text-[13px] text-ink leading-snug">
              {`${leaveAsk.keys.length} set${leaveAsk.keys.length === 1 ? "" : "s"} you changed but didn't tick. Only ticked sets are saved.`}
            </div>
            <div className="flex gap-2 mt-3">
              <Button
                size="md"
                className="flex-1"
                onClick={() => {
                  const keys = leaveAsk.keys;
                  setDoneSets((d) => ({ ...d, ...Object.fromEntries(keys.map((k) => [k, true])) }));
                  setLeaveAsk(null);
                  const lastKey = `${ex.id}_s${rows - 1}`;
                  if (keys.includes(lastKey) && needsRirAsk(ex.id) && rec?.rir == null) setRirAsk(ex.id);
                  else advance();
                }}
              >
                Log {leaveAsk.keys.length === 1 ? "it" : "them"}
              </Button>
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                onClick={() => {
                  setLeaveAsk(null);
                  advance();
                }}
              >
                Leave out
              </Button>
            </div>
          </div>
        )}

        {/* Nav */}
        <div className="flex gap-2.5 mt-8">
          <Button variant="secondary" size="md" className="flex-1" onClick={() => goTo(idx - 1)}>
            ← {idx === 0 ? "Intro" : "Prev"}
          </Button>
          <Button
            size="md"
            className="flex-[2]"
            onClick={() => {
              const unticked =
                skipped || isInfoOnly
                  ? []
                  : Array.from({ length: rows }, (_, i) => `${ex.id}_s${i}`).filter((k) => {
                      const e = log.sets[k];
                      return !doneSets[k] && touched[k] && !!e && !!(e.reps || e.weight || e.duration || e.assistWeight);
                    });
              if (unticked.length && leaveAsk?.idx !== idx) {
                setLeaveAsk({ idx, keys: unticked });
                return;
              }
              advance();
            }}
          >
            {idx === exercises.length - 1 ? "Finish →" : "Next →"}
          </Button>
        </div>

        {restEndsAt && !rirAsk && (
          <RestTimer endsAt={restEndsAt} onDismiss={() => setRestEndsAt(null)} voice={voiceOn} label={restLabel} />
        )}
        {rirAsk === ex.id && (
          <RirSheet
            name={ex.name}
            onPick={(v) => {
              setRec(ex.id, { rir: v });
              setRirAsk(null);
            }}
            onSkip={() => setRirAsk(null)}
          />
        )}
      </div>
    );
  }

  // ── CHECKPOINT — after the last essential lift ──
  if (stage.name === "checkpoint") {
    return (
      <div className="px-5 pb-8 fade-up">
        <div className="pt-6">
          <button onClick={onClose} className="label hover:text-muted cursor-pointer">
            ← Exit
          </button>
        </div>
        <div className="mt-8 border border-accent bg-accent/[0.06] p-5">
          <div className="label !text-accent-dim mb-2.5">✓ Essential work done</div>
          <div className="text-[16px] text-ink leading-snug mb-1.5">That&apos;s a complete session.</div>
          <div className="text-[13px] text-muted leading-relaxed">
            Keep going for the useful and optional work, or save here — this already counts.
          </div>
        </div>
        <Button
          size="lg"
          className="mt-5"
          onClick={() => {
            pastCheckpoint.current = true;
            goTo(lastEssentialIdx + 1);
          }}
        >
          Keep going — useful next →
        </Button>
        <Button
          variant="secondary"
          size="lg"
          className="mt-2.5"
          onClick={() => {
            pastCheckpoint.current = true;
            setStage({ name: "finish" });
          }}
        >
          Save session
        </Button>
      </div>
    );
  }

  // ── FINISH ──
  if (stage.name === "finish") {
    return (
      <div className="px-5 pb-8 fade-up">
        {dayQuestion}
        <div className="pt-6">
          <button
            onClick={() => goTo(exercises.length - 1)}
            className="label hover:text-muted cursor-pointer"
          >
            ← Back
          </button>
        </div>
        <h2 className="display-i text-[44px] text-ink mt-5">
          Bring it
          <br />
          home
        </h2>
        <AddLift library={library} inSession={new Set(exercises.map((e) => e.id))} onAdd={addLift} />

        {session.cooldown.length > 0 && (
        <div className="mt-6 border border-line p-3.5">
          <SectionLabel>
            Cooldown · {log.cooldownCount}/{session.cooldown.length}
          </SectionLabel>
          {session.cooldown.map((item, i) => (
            <label key={i} className="flex items-start gap-2.5 text-[13px] text-ink mb-2 cursor-pointer">
              <input
                type="checkbox"
                checked={log.cooldownCount > i}
                onChange={(e) => setField("cooldownCount", e.target.checked ? i + 1 : i)}
                className="mt-0.5 accent-[#d8ff3e]"
              />
              {item}
            </label>
          ))}
        </div>
        )}

        <div className="grid grid-cols-2 gap-3 mt-4">
          <Field label="Knee end (0–10)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={log.kneeEnd ?? ""}
              placeholder="—"
              onChange={(e) => setField("kneeEnd", e.target.value.trim() === "" ? null : Number(e.target.value))}
              className={`${inputClass} stat-num !text-[22px] text-center`}
            />
          </Field>
          <Field label="Date">
            <input
              type="date"
              value={log.date}
              onChange={(e) => setField("date", e.target.value)}
              className={`${inputClass} num`}
            />
          </Field>
        </div>

        {/* How hard it actually was. Load says what she moved; this says what it
            cost — and it's what decides whether a lift progresses next time. */}
        <div className="mt-4 border border-line p-3.5">
          <SectionLabel>How it went</SectionLabel>
          <div className="label !text-[9px] mb-2">Session effort</div>
          <div className="grid grid-cols-3 gap-1.5">
            {RPE_OPTIONS.map((o) => (
              <button
                key={o.value}
                onClick={() => setField("sessionRPE", log.sessionRPE === o.value ? null : o.value)}
                className={`border px-1 py-2 cursor-pointer transition-colors ${
                  log.sessionRPE === o.value
                    ? "bg-accent text-accent-ink border-accent"
                    : "border-line-strong text-muted hover:text-ink"
                }`}
              >
                <span className="stat-num text-[16px] block leading-none">{o.value}</span>
                <span className="label !text-[8px] !text-inherit block mt-1">{o.label}</span>
              </button>
            ))}
          </div>

          <div className="label !text-[9px] mt-4 mb-2">Time on the floor</div>
          <div className="flex items-center gap-2 flex-wrap">
            {[30, 45, 60, 75].map((m) => (
              <button
                key={m}
                onClick={() => setField("durationMin", m)}
                className={`display text-[12px] tracking-[0.06em] border px-2.5 py-1.5 cursor-pointer transition-colors ${
                  log.durationMin === m
                    ? "bg-accent text-accent-ink border-accent"
                    : "border-line-strong text-muted hover:text-ink"
                }`}
              >
                {m === 75 ? "75+" : m} min
              </button>
            ))}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="min"
              value={log.durationMin ?? ""}
              onChange={(e) =>
                setField("durationMin", e.target.value ? Number(e.target.value) : undefined)
              }
              className={`${inputClass} num !py-1.5 !px-2.5 !text-[13px] w-20`}
            />
          </div>
        </div>

        <Field label="Session notes" className="mt-4">
          <textarea
            rows={3}
            value={log.notes}
            onChange={(e) => setField("notes", e.target.value)}
            placeholder="Knee response, form, fatigue..."
            className={`${inputClass} resize-y`}
          />
        </Field>

        {/* Recovery — moved off the Today screen to its natural moment. Optional;
            what you set here goes to your coach. */}
        <div className="mt-4 border border-line p-3.5">
          <div className="flex items-center justify-between mb-2.5">
            <SectionLabel>Recovery</SectionLabel>
            <span className="label !text-[8px] !text-accent-dim">Coach reads this</span>
          </div>
          <div className="label !text-[9px] mb-2">Food after this session</div>
          <ChipGroup
            cols={3}
            options={FUEL_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={postFuel}
            onChange={(v) => setPostFuel((v as FuelStatus) ?? null)}
          />
          <div className="label !text-[9px] mt-3 mb-2">Protein floor yesterday</div>
          <ChipGroup
            cols={4}
            options={[
              { value: "yes", label: "Yes" },
              { value: "close", label: "Close" },
              { value: "no", label: "No" },
              { value: "unknown", label: "Not sure" },
            ]}
            value={proteinFloor}
            onChange={(v) => setProteinFloor((v as typeof proteinFloor) ?? null)}
          />
        </div>

        {error && <div className="text-xs text-stop mt-3">{error}</div>}
        <Button size="lg" className="mt-5" onClick={handleSave} disabled={saving}>
          {retrying ? "Trying again…" : saving ? "Saving…" : "Save session →"}
        </Button>
      </div>
    );
  }

  // ── SAVED ──
  const row = stage.row;
  const data = row.data as SessionLogData;
  // Volume counts only FULL sessions (a short or home session can't inflate it),
  // and records only compare like with like (lib/sets.ts).
  const vol = mode === "full" ? sessionVolumeLb(data) : 0;
  const prevVol = mode === "full" && prev && (prev.data.mode ?? "full") === "full" ? sessionVolumeLb(prev.data) : 0;
  const prs = sessionPRs(logs, row as LogRow & { data: SessionLogData });
  const skippedNames = Object.values(data.exercises ?? {}).filter((r) => r.skipped).map((r) => r.name);
  return (
    <div className="px-5 pb-8 fade-up">
      <div className="pt-6 flex justify-between items-baseline">
        <span className="display text-[15px] tracking-[0.08em] text-accent">LOGGED</span>
        <span className="label">{data.date}</span>
      </div>
      <h2 className="display-i text-[52px] text-ink mt-4">
        Session
        <br />
        done.
      </h2>

      <div className="grid grid-cols-2 gap-px bg-line border border-line mt-6">
        <div className="bg-surface p-3">
          <div className="stat-num text-[24px] text-ink">
            {vol >= 1000 ? `${Math.round(vol / 100) / 10}K` : vol}
          </div>
          <div className="label mt-1.5">{mode === "full" ? "Volume lbs" : `${MODE_LABEL[mode]} · no volume`}</div>
          {prevVol > 0 && (
            <div className="mt-1">
              <Delta value={Math.round(((vol - prevVol) / prevVol) * 100)} unit="%" />
            </div>
          )}
        </div>
        <div className="bg-surface p-3">
          <div className={`stat-num text-[24px] ${prs.length ? "text-accent" : "text-ink"}`}>
            {prs.length}
          </div>
          <div className="label mt-1.5">New PRs</div>
        </div>
      </div>

      {prs.length > 0 && (
        <div className="mt-4 border border-accent/50 p-3.5">
          <div className="label !text-accent mb-2">Personal records</div>
          {prs.map((pr) => (
            <div key={pr.name + pr.equipment} className="flex justify-between items-baseline mb-1">
              <span className="text-[13px] text-ink font-semibold">
                {pr.name}
                {pr.equipment ? <span className="text-faint font-normal"> · {pr.equipment}</span> : null}
              </span>
              <span className="num text-[13px] text-accent">
                {pr.previous} → {pr.top} {pr.unit}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="text-xs text-muted mt-4">
        {MODE_LABEL[mode]} · knee {data.kneeStart ?? "—"}→{data.kneeEnd ?? "—"}
        {data.ptDone ? " · PT done" : ""} · cooldown {data.cooldownCount}/{data.cooldownTotal}
        {skippedNames.length ? ` · skipped: ${skippedNames.join(", ")}` : ""}
      </div>
      {mode === "full" && planConfig.check.enabled && planConfig.check.sessions.includes(sessionKey) && (
        <div className="text-xs text-faint mt-1.5">Tomorrow morning, Today asks how the stairs felt. That answer decides the next step.</div>
      )}

      <div className="flex gap-2.5 mt-6">
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          onClick={() => navigator.clipboard?.writeText(formatLogAsText(row))}
        >
          Copy
        </Button>
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          onClick={() =>
            askCoach(
              `Here's the session I just logged:\n\n${formatLogAsText(row)}\n\nHow did this look?`,
            )
          }
        >
          Ask coach
        </Button>
        <Button size="md" className="flex-1" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
