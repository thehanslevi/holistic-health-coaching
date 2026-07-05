"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { formatLogAsText } from "@/lib/format";
import {
  EXERCISE_THERAPY,
  PHASE,
  PT_CIRCUIT,
  SESSIONS,
  todayISO,
  type Exercise,
  type SessionKey,
} from "@/lib/program";
import type { LogRow, SessionLogData, SetEntry } from "@/lib/types";
import {
  Button,
  Card,
  Field,
  ScreenHeader,
  SectionLabel,
  inputClass,
} from "@/components/ui";
import SavedSummary from "@/components/train/SavedSummary";
import { useApp } from "@/components/AppShell";

function SetRow({
  ex,
  setIdx,
  entry,
  onChange,
}: {
  ex: Exercise;
  setIdx: number;
  entry: SetEntry;
  onChange: (v: SetEntry) => void;
}) {
  const weighted = ex.weighted !== false;
  const smallInput = `${inputClass} !w-20 !px-2.5 text-center num`;
  return (
    <div className="flex items-center gap-2 mb-1.5">
      <span className="text-[11px] text-faint w-9 num shrink-0">S{setIdx + 1}</span>
      {ex.timed ? (
        <input
          type="text"
          placeholder="45 sec"
          value={entry.duration ?? ""}
          onChange={(e) => onChange({ ...entry, duration: e.target.value })}
          className={`${inputClass} !w-28 !px-2.5 num`}
        />
      ) : (
        <>
          <input
            type="number"
            inputMode="numeric"
            placeholder="reps"
            value={entry.reps ?? ""}
            onChange={(e) => onChange({ ...entry, reps: e.target.value })}
            className={smallInput}
          />
          <span className="text-[11px] text-faint">×</span>
        </>
      )}
      {weighted && (
        <input
          type="number"
          inputMode="decimal"
          placeholder="lbs"
          value={entry.weight ?? ""}
          onChange={(e) => onChange({ ...entry, weight: e.target.value })}
          className={smallInput}
        />
      )}
    </div>
  );
}

function ExerciseCard({
  ex,
  sets,
  onSetChange,
}: {
  ex: Exercise;
  sets: Record<string, SetEntry>;
  onSetChange: (key: string, v: SetEntry) => void;
}) {
  const [showNote, setShowNote] = useState(false);
  return (
    <Card className="p-3.5 mb-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-ink">{ex.name}</div>
          <div className="text-[11px] text-muted mt-0.5 num">
            {ex.sets} × {ex.reps}
            <span className="text-accent ml-2">{ex.target}</span>
          </div>
        </div>
        {ex.note && (
          <button
            onClick={() => setShowNote((s) => !s)}
            aria-label="Coach note"
            className={`text-[11px] px-2 py-1 rounded-md border cursor-pointer shrink-0 ${
              showNote
                ? "bg-accent/10 border-accent/30 text-accent"
                : "bg-surface-2 border-line text-faint hover:text-muted"
            }`}
          >
            note
          </button>
        )}
      </div>
      {showNote && ex.note && (
        <div className="text-xs text-muted leading-relaxed mt-2 pt-2 border-t border-line">
          {ex.note}
        </div>
      )}
      <div className="mt-3">
        {Array.from({ length: ex.sets }).map((_, i) => {
          const key = `${ex.id}_s${i}`;
          return (
            <SetRow
              key={key}
              ex={ex}
              setIdx={i}
              entry={sets[key] ?? {}}
              onChange={(v) => onSetChange(key, v)}
            />
          );
        })}
      </div>
    </Card>
  );
}

export default function SessionLogger({
  sessionKey,
  onClose,
}: {
  sessionKey: SessionKey;
  onClose: () => void;
}) {
  const session = SESSIONS[sessionKey];
  const { addLog, askCoach } = useApp();
  const [log, setLog] = useState<SessionLogData>({
    date: todayISO(),
    sessionKey,
    kneeStart: 0,
    kneeEnd: 0,
    bikeMin: 0,
    ptDone: false,
    exerciseTherapyDone: false,
    sets: {},
    cooldownCount: 0,
    cooldownTotal: session.cooldown.length,
    notes: "",
  });
  const [showPt, setShowPt] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRow, setSavedRow] = useState<LogRow | null>(null);

  const setField = <K extends keyof SessionLogData>(field: K, val: SessionLogData[K]) =>
    setLog((l) => ({ ...l, [field]: val }));

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const row = await api<LogRow>("/api/logs", {
        method: "POST",
        body: JSON.stringify({
          logged_at: log.date,
          kind: "session",
          session_key: sessionKey,
          data: log,
        }),
      });
      addLog(row);
      setSavedRow(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (savedRow) {
    return (
      <div className="px-4">
        <ScreenHeader title="Session saved" onBack={onClose} />
        <SavedSummary
          title={`${session.label} logged`}
          text={formatLogAsText(savedRow)}
          onDone={onClose}
          onAskCoach={(text) =>
            askCoach(`Here's the session I just logged:\n\n${text}\n\nHow did this look?`)
          }
        />
      </div>
    );
  }

  return (
    <div className="px-4 pb-6 fade-up">
      <ScreenHeader
        title={`${session.label}`}
        subtitle={`${session.subtitle} · ${PHASE}`}
        onBack={onClose}
      />

      {/* Meta */}
      <Card className="p-3.5 mb-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input
              type="date"
              value={log.date}
              onChange={(e) => setField("date", e.target.value)}
              className={`${inputClass} num`}
            />
          </Field>
          <Field label="Bike warm-up (min)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={log.bikeMin}
              onChange={(e) => setField("bikeMin", +e.target.value)}
              className={`${inputClass} num`}
            />
          </Field>
          <Field label="Knee start (0–10)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={log.kneeStart}
              onChange={(e) => setField("kneeStart", +e.target.value)}
              className={`${inputClass} num`}
            />
          </Field>
          <Field label="Knee end (0–10)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={log.kneeEnd}
              onChange={(e) => setField("kneeEnd", +e.target.value)}
              className={`${inputClass} num`}
            />
          </Field>
        </div>
      </Card>

      {/* PT compliance */}
      <Card className="p-3.5 mb-3">
        <div className="flex items-center justify-between">
          <SectionLabel>PT compliance</SectionLabel>
          <button
            onClick={() => setShowPt((s) => !s)}
            className="text-[11px] text-faint hover:text-muted cursor-pointer mb-2"
          >
            {showPt ? "hide protocol" : "view protocol"}
          </button>
        </div>
        {(
          [
            { field: "ptDone", label: "PT Circuit done as warm-up (Spear — 18 min, after bike)" },
            { field: "exerciseTherapyDone", label: "Exercise Therapy done separately today (AM / midday)" },
          ] as const
        ).map(({ field, label }) => (
          <label key={field} className="flex items-start gap-2.5 text-[13px] text-ink mb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={log[field]}
              onChange={(e) => setField(field, e.target.checked)}
              className="mt-0.5 accent-[#ffb454]"
            />
            {label}
          </label>
        ))}
        {showPt && (
          <div className="mt-2 pt-2 border-t border-line space-y-2">
            <div>
              <div className="text-[11px] font-semibold text-muted mb-1">PT Circuit</div>
              {PT_CIRCUIT.map((p) => (
                <div key={p.name} className="text-xs text-muted">
                  {p.name} — {p.sets}×{p.reps}
                  {p.note ? ` · ${p.note}` : ""}
                </div>
              ))}
            </div>
            <div>
              <div className="text-[11px] font-semibold text-muted mb-1">Exercise Therapy</div>
              {EXERCISE_THERAPY.map((p) => (
                <div key={p.name} className="text-xs text-muted">
                  {p.name} — {p.duration}
                  {p.note ? ` · ${p.note}` : ""}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Exercises */}
      <SectionLabel>Exercises</SectionLabel>
      {session.exercises.map((ex) => (
        <ExerciseCard
          key={ex.id}
          ex={ex}
          sets={log.sets}
          onSetChange={(key, v) => setLog((l) => ({ ...l, sets: { ...l.sets, [key]: v } }))}
        />
      ))}

      {/* Cooldown */}
      <Card className="p-3.5 my-3">
        <SectionLabel>
          Cooldown · {log.cooldownCount}/{session.cooldown.length}
        </SectionLabel>
        {session.cooldown.map((item, i) => (
          <label key={i} className="flex items-start gap-2.5 text-[13px] text-ink mb-2 cursor-pointer">
            <input
              type="checkbox"
              checked={log.cooldownCount > i}
              onChange={(e) => setField("cooldownCount", e.target.checked ? i + 1 : i)}
              className="mt-0.5 accent-[#ffb454]"
            />
            {item}
          </label>
        ))}
      </Card>

      <Field label="Session notes" className="mb-4">
        <textarea
          rows={3}
          value={log.notes}
          onChange={(e) => setField("notes", e.target.value)}
          placeholder="Knee response, form, fatigue..."
          className={`${inputClass} resize-y`}
        />
      </Field>

      {error && <div className="text-xs text-stop mb-3">{error}</div>}
      <Button size="lg" onClick={handleSave} disabled={saving}>
        {saving ? "Saving…" : "Save session"}
      </Button>
    </div>
  );
}
