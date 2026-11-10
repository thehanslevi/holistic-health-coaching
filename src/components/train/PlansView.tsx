"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { SESSION_ORDER, type Exercise, type SessionKey, type Tier } from "@/lib/program";
import { makeExerciseId } from "@/lib/program-resolve";
import { planSessions, type PlanConfig, type PlanDraft } from "@/lib/plan";
import { Button, Dots, inputClass, ScreenHeader } from "@/components/ui";
import { useApp } from "@/components/AppShell";

// Plans: Restart, Build, Maintenance — whatever she makes. Create (by
// duplicating), edit, switch, and bring an old plan back for future workouts.
//
// Editing works on a local draft; nothing is saved until she has read the
// preview (the server's own diff) and pressed Apply. A plan change never
// touches a logged workout: sessions render from what was recorded.

type PlanListItem = {
  id: string;
  phase_number: number;
  status: string;
  started_on: string;
  ended_on: string | null;
  activated_on: string | null;
  edited: boolean;
  draft: PlanDraft;
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const fmt = (d: string | null) =>
  d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
const small = `${inputClass} !py-1.5 !px-2 !text-[12px]`;

export default function PlansView({ onClose }: { onClose: () => void }) {
  const { refreshPhase, refreshChanges } = useApp();
  const [plans, setPlans] = useState<PlanListItem[] | null>(null);
  const [editing, setEditing] = useState<PlanListItem | null>(null);
  const [dupFrom, setDupFrom] = useState<string | null>(null);
  const [dupName, setDupName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmSwitch, setConfirmSwitch] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPlans(await api<PlanListItem[]>("/api/plans"));
    } catch {
      setPlans([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const duplicate = async () => {
    if (!dupFrom || !dupName.trim()) return;
    setBusy("dup");
    setErr(null);
    try {
      const { id } = await api<{ id: string }>("/api/plans", {
        method: "POST",
        body: JSON.stringify({ from: dupFrom, name: dupName.trim() }),
      });
      const list = await api<PlanListItem[]>("/api/plans");
      setPlans(list);
      setDupFrom(null);
      setDupName("");
      const created = list.find((p) => p.id === id);
      if (created) setEditing(created);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't duplicate.");
    } finally {
      setBusy(null);
    }
  };

  const activate = async (id: string) => {
    setBusy(id);
    setErr(null);
    try {
      await api(`/api/phases/${id}`, { method: "PATCH", body: JSON.stringify({ activate: true }) });
      await Promise.all([load(), refreshPhase(), refreshChanges()]);
      setConfirmSwitch(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't switch plans.");
    } finally {
      setBusy(null);
    }
  };

  if (editing)
    return (
      <PlanEditor
        plan={editing}
        onDone={async (saved) => {
          setEditing(null);
          if (saved) await Promise.all([load(), refreshPhase(), refreshChanges()]);
        }}
      />
    );

  return (
    <div className="px-5 pb-10 fade-up">
      <ScreenHeader title="Plans" onBack={onClose} />
      <div className="text-[12px] text-muted leading-snug mb-4">
        Edit a plan, copy it into a new one, or switch which plan drives your next workouts. Past workouts always read as you
        logged them.
      </div>
      {err && <div className="text-[12px] text-stop mb-3">{err}</div>}
      {!plans ? (
        <Dots />
      ) : (
        <div className="space-y-2.5">
          {plans.map((p) => {
            const c = p.draft.config;
            const active = p.status === "active";
            return (
              <div key={p.id} className={`border p-3.5 ${active ? "border-accent bg-accent/[0.04]" : "border-line"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-ink leading-tight">{p.draft.name}</div>
                    <div className="text-[11px] text-faint mt-0.5">
                      {active
                        ? `Active since ${fmt(p.activated_on ?? p.started_on)}`
                        : p.ended_on
                          ? `Used ${fmt(p.started_on)} – ${fmt(p.ended_on)}`
                          : "Not used yet"}
                    </div>
                  </div>
                  {active && <span className="display text-[10px] tracking-[0.1em] bg-accent text-accent-ink px-1.5 py-0.5">Active</span>}
                </div>
                <div className="text-[11px] text-muted mt-2 leading-snug">
                  {planSessions(c)
                    .map((k) => `${k === c.shortSession ? "Short" : k === c.homeSession ? "Home" : "Gym"}: ${p.draft.sessions[k]?.label ?? k}`)
                    .join(" · ")}
                  <br />
                  {c.schedule.strengthPerWeek}× a week · {c.schedule.minHoursBetween}h apart · progression:{" "}
                  {c.progression.mode === "hold"
                    ? "hold"
                    : c.progression.mode === "double"
                      ? "rep range, then weight"
                      : `${c.progression.ladder.length}-step ladder`}
                  {c.check.enabled ? " · next-morning check" : ""}
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => { setDupFrom(p.id); setDupName(`${p.draft.name} (copy)`); }}>
                    Duplicate
                  </Button>
                  {!active &&
                    (confirmSwitch === p.id ? (
                      <Button size="sm" onClick={() => activate(p.id)} disabled={busy === p.id}>
                        {busy === p.id ? "…" : "Yes, use it from now on"}
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => setConfirmSwitch(p.id)}>
                        {p.ended_on ? "Reactivate" : "Use this plan"}
                      </Button>
                    ))}
                </div>
                {confirmSwitch === p.id && (
                  <div className="text-[11px] text-faint mt-2 leading-snug">
                    Future workouts follow this plan. The current plan keeps its settings and can be switched back any time.
                  </div>
                )}
                {dupFrom === p.id && (
                  <div className="flex items-center gap-2 mt-3">
                    <input value={dupName} onChange={(e) => setDupName(e.target.value)} className={`${small} flex-1`} placeholder="New plan name (e.g. Build)" />
                    <Button size="sm" onClick={duplicate} disabled={busy === "dup" || !dupName.trim()}>
                      {busy === "dup" ? "…" : "Create"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Editor ───────────────────────────────────────────────────────────────────

type Tab = "schedule" | "workouts" | "progression";

function PlanEditor({ plan, onDone }: { plan: PlanListItem; onDone: (saved: boolean) => void }) {
  const [draft, setDraft] = useState<PlanDraft>(() => structuredClone(plan.draft));
  const [tab, setTab] = useState<Tab>("workouts");
  const [sessionTab, setSessionTab] = useState<SessionKey>(plan.draft.config.fullSession);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [why, setWhy] = useState("");

  const cfg = draft.config;
  const setCfg = (fn: (c: PlanConfig) => PlanConfig) => setDraft((d) => ({ ...d, config: fn(structuredClone(d.config)) }));
  const setEx = (key: SessionKey, fn: (list: Exercise[]) => Exercise[]) =>
    setDraft((d) => ({ ...d, sessions: { ...d.sessions, [key]: { ...d.sessions[key], exercises: fn(d.sessions[key].exercises.map((e) => ({ ...e }))) } } }));

  const doPreview = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ changes: string[] }>(`/api/plans/${plan.id}`, { method: "PUT", body: JSON.stringify({ draft, dryRun: true }) });
      setPreview(r.changes);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't build the preview.");
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/plans/${plan.id}`, { method: "PUT", body: JSON.stringify({ draft, rationale: why }) });
      onDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't save.");
      setBusy(false);
    }
  };

  if (preview) {
    return (
      <div className="px-5 pb-10 fade-up">
        <ScreenHeader title="Preview" onBack={() => setPreview(null)} />
        <div className="label mb-2">{draft.name} · {preview.length} change{preview.length === 1 ? "" : "s"}</div>
        {preview.length === 0 ? (
          <div className="text-[13px] text-muted">Nothing changed.</div>
        ) : (
          <ul className="space-y-1.5">
            {preview.map((c, i) => (
              <li key={i} className="text-[13px] text-ink leading-snug border-l-[3px] border-accent pl-2.5">
                {c}
              </li>
            ))}
          </ul>
        )}
        <div className="text-[11px] text-faint mt-4 leading-snug">
          Applies to {plan.status === "active" ? "your next workouts" : "this plan, whenever it's in use"}. Logged workouts stay exactly as
          recorded. Every saved change can be undone from Program &amp; phases.
        </div>
        {preview.length > 0 && (
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why (optional — kept with the change)" className={`${small} w-full mt-3`} />
        )}
        {err && <div className="text-[12px] text-stop mt-2">{err}</div>}
        <div className="flex gap-2 mt-4">
          {preview.length > 0 && (
            <Button size="md" onClick={apply} disabled={busy}>
              {busy ? "Saving…" : "Apply"}
            </Button>
          )}
          <Button size="md" variant="secondary" onClick={() => setPreview(null)}>
            Keep editing
          </Button>
        </div>
      </div>
    );
  }

  const keys = SESSION_ORDER;
  const roleOf = (k: SessionKey) =>
    k === cfg.shortSession ? "Short" : k === cfg.homeSession ? "Home" : k === cfg.fullSession || cfg.sequence.includes(k) ? "Gym" : null;
  const session = draft.sessions[sessionTab];

  return (
    <div className="px-5 pb-10 fade-up">
      <ScreenHeader title="Edit plan" onBack={() => onDone(false)} />
      <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${inputClass} !text-[15px] font-semibold w-full`} />
      <input value={draft.focus ?? ""} onChange={(e) => setDraft({ ...draft, focus: e.target.value })} placeholder="Focus (one line)" className={`${small} w-full mt-2`} />

      <div className="flex border-b border-line mt-4 mb-4">
        {(["workouts", "schedule", "progression"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`display flex-1 py-2 text-[12px] tracking-[0.1em] border-b-2 cursor-pointer ${tab === t ? "border-accent text-accent" : "border-transparent text-faint"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "schedule" && (
        <div className="space-y-4">
          <Row label="Strength sessions a week (floor)">
            <Num value={cfg.schedule.strengthPerWeek} min={0} max={7} onChange={(v) => setCfg((c) => ((c.schedule.strengthPerWeek = v), c))} />
          </Row>
          <Row label="At least this many hours apart">
            <Num value={cfg.schedule.minHoursBetween} min={0} max={168} step={12} onChange={(v) => setCfg((c) => ((c.schedule.minHoursBetween = v), c))} />
          </Row>
          <div>
            <div className="label !text-[9px] mb-2">Preferred days (none = whenever spacing allows)</div>
            <div className="flex gap-1">
              {DAYS.map((d, i) => {
                const on = cfg.schedule.preferredDays.includes(i);
                return (
                  <button
                    key={d}
                    onClick={() =>
                      setCfg((c) => {
                        const s = new Set(c.schedule.preferredDays);
                        if (s.has(i)) s.delete(i);
                        else s.add(i);
                        c.schedule.preferredDays = [...s].sort();
                        return c;
                      })
                    }
                    className={`display flex-1 text-[11px] py-2 border cursor-pointer ${on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted"}`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          <Row label="Full session length (min)">
            <div className="flex items-center gap-1">
              <Num
                value={cfg.schedule.targetMinutes?.[0] ?? 0}
                min={0}
                max={180}
                step={5}
                onChange={(v) => setCfg((c) => ((c.schedule.targetMinutes = v ? [v, Math.max(v, c.schedule.targetMinutes?.[1] ?? v)] : null), c))}
              />
              <span className="text-faint">–</span>
              <Num
                value={cfg.schedule.targetMinutes?.[1] ?? 0}
                min={0}
                max={180}
                step={5}
                onChange={(v) => setCfg((c) => ((c.schedule.targetMinutes = v ? [Math.min(v, c.schedule.targetMinutes?.[0] ?? v), v] : null), c))}
              />
            </div>
          </Row>
          <Row label="Short version = next workout's core lifts">
            <Toggle on={cfg.shortCoreOnly} onChange={(v) => setCfg((c) => ((c.shortCoreOnly = v), c))} />
          </Row>
          <div>
            <div className="label !text-[9px] mb-2">Gym rotation (tap in order; one = same workout every time)</div>
            <div className="flex gap-1 flex-wrap">
              {keys.map((k) => {
                const at = cfg.sequence.indexOf(k);
                return (
                  <button
                    key={k}
                    onClick={() =>
                      setCfg((c) => {
                        c.sequence = at >= 0 ? c.sequence.filter((x) => x !== k) : [...c.sequence, k];
                        if (!c.sequence.length) c.sequence = [c.fullSession];
                        return c;
                      })
                    }
                    className={`display text-[11px] border px-2 py-1 cursor-pointer ${at >= 0 ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted"}`}
                  >
                    {at >= 0 ? `${at + 1}·` : ""}
                    {k}
                  </button>
                );
              })}
            </div>
          </div>
          {(["fullSession", "shortSession", "homeSession"] as const).map((role) => (
            <Row key={role} label={role === "fullSession" ? "Workout the ladder changes" : role === "shortSession" ? "Short gym version" : "Home fallback"}>
              <select
                value={cfg[role] ?? ""}
                onChange={(e) =>
                  setCfg((c) => {
                    const v = (e.target.value || null) as SessionKey | null;
                    if (role === "fullSession") c.fullSession = v ?? c.fullSession;
                    else c[role] = v;
                    return c;
                  })
                }
                className={`${small} w-44`}
              >
                {role !== "fullSession" && <option value="">None</option>}
                {keys.map((k) => (
                  <option key={k} value={k}>
                    {k} · {draft.sessions[k].label}
                  </option>
                ))}
              </select>
            </Row>
          ))}
        </div>
      )}

      {tab === "workouts" && (
        <div>
          <div className="flex gap-1 flex-wrap mb-3">
            {keys
              .filter((k) => roleOf(k) || k === sessionTab)
              .map((k) => (
                <button
                  key={k}
                  onClick={() => setSessionTab(k)}
                  className={`display text-[11px] tracking-[0.06em] border px-2.5 py-1.5 cursor-pointer ${sessionTab === k ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-muted"}`}
                >
                  {roleOf(k) ?? k} · {k}
                </button>
              ))}
            <select value="" onChange={(e) => e.target.value && setSessionTab(e.target.value as SessionKey)} className={`${small} w-28`}>
              <option value="">Other…</option>
              {keys.filter((k) => !roleOf(k)).map((k) => (
                <option key={k} value={k}>
                  {k} · {draft.sessions[k].label}
                </option>
              ))}
            </select>
          </div>
          <input
            value={session.label}
            onChange={(e) => setDraft((d) => ({ ...d, sessions: { ...d.sessions, [sessionTab]: { ...d.sessions[sessionTab], label: e.target.value } } }))}
            className={`${small} w-full mb-3 font-semibold`}
          />
          <div className="space-y-2.5">
            {session.exercises.map((ex, i) => (
              <div key={ex.id} className="border border-line p-2.5">
                <div className="flex items-center gap-2">
                  <input value={ex.name} onChange={(e) => setEx(sessionTab, (l) => ((l[i].name = e.target.value), l))} className={`${small} flex-1 font-semibold`} />
                  <button aria-label="Move up" disabled={i === 0} onClick={() => setEx(sessionTab, (l) => ([l[i - 1], l[i]] = [l[i], l[i - 1]], l))} className="text-faint hover:text-ink px-1 cursor-pointer disabled:opacity-30">↑</button>
                  <button aria-label="Move down" disabled={i === session.exercises.length - 1} onClick={() => setEx(sessionTab, (l) => ([l[i + 1], l[i]] = [l[i], l[i + 1]], l))} className="text-faint hover:text-ink px-1 cursor-pointer disabled:opacity-30">↓</button>
                  <button aria-label="Remove" onClick={() => setEx(sessionTab, (l) => l.filter((_, j) => j !== i))} className="text-faint hover:text-stop px-1 cursor-pointer">✕</button>
                </div>
                <div className="grid grid-cols-[3.5rem_1fr_1fr] gap-1.5 mt-1.5">
                  <Mini label="Sets"><input type="number" min={1} value={ex.sets} onChange={(e) => setEx(sessionTab, (l) => ((l[i].sets = Math.max(1, Number(e.target.value) || 1)), l))} className={`${small} w-full`} /></Mini>
                  <Mini label="Reps"><input value={ex.reps} onChange={(e) => setEx(sessionTab, (l) => ((l[i].reps = e.target.value), l))} className={`${small} w-full`} /></Mini>
                  <Mini label="Weight"><input value={ex.target} onChange={(e) => setEx(sessionTab, (l) => ((l[i].target = e.target.value), l))} className={`${small} w-full`} /></Mini>
                </div>
                <div className="grid grid-cols-[1fr_4.5rem] gap-1.5 mt-1.5">
                  <Mini label="Rest"><input value={ex.rest ?? ""} onChange={(e) => setEx(sessionTab, (l) => ((l[i].rest = e.target.value || undefined), l))} className={`${small} w-full`} /></Mini>
                  <Mini label="Tier">
                    <select value={ex.tier ?? "A"} onChange={(e) => setEx(sessionTab, (l) => ((l[i].tier = e.target.value as Tier), l))} className={`${small} w-full`}>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </Mini>
                </div>
              </div>
            ))}
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() =>
              setEx(sessionTab, (l) => [
                ...l,
                { id: makeExerciseId(draft.sessions, sessionTab, `new ${l.length + 1}`), name: "New exercise", sets: 2, reps: "8–10 reps", target: "", tier: "A", rest: "90 sec" },
              ])
            }
          >
            + Add exercise
          </Button>
        </div>
      )}

      {tab === "progression" && (
        <div className="space-y-4">
          <Row label="Progression">
            <select value={cfg.progression.mode} onChange={(e) => setCfg((c) => ((c.progression.mode = e.target.value as "ladder" | "double" | "hold"), c))} className={`${small} w-44`}>
              <option value="double">Rep range, then weight</option>
              <option value="ladder">Ladder, one step at a time</option>
              <option value="hold">Hold — offer nothing</option>
            </select>
          </Row>
          <Row label="Next-morning check">
            <Toggle on={cfg.check.enabled} onChange={(v) => setCfg((c) => ((c.check.enabled = v), c))} />
          </Row>
          {cfg.check.enabled && (
            <>
              <input value={cfg.check.question} onChange={(e) => setCfg((c) => ((c.check.question = e.target.value), c))} className={`${small} w-full`} />
              <Row label="Hold progression while it's unanswered">
                <Toggle on={cfg.progression.requireCheck} onChange={(v) => setCfg((c) => ((c.progression.requireCheck = v), c))} />
              </Row>
            </>
          )}
          {cfg.progression.mode === "double" && (
            <>
              <Row label="Exposures at the top of the range before a step">
                <Num value={cfg.progression.exposures} min={1} max={6} onChange={(v) => setCfg((c) => ((c.progression.exposures = v), c))} />
              </Row>
              <Row label="Clean reps in reserve that count">
                <Num value={cfg.progression.minRir} min={0} max={6} onChange={(v) => setCfg((c) => ((c.progression.minRir = v), c))} />
              </Row>
              <Row label="Reps in reserve that make one exposure enough">
                <Num value={cfg.progression.easyRir} min={1} max={10} onChange={(v) => setCfg((c) => ((c.progression.easyRir = v), c))} />
              </Row>
            </>
          )}
          {cfg.progression.mode === "ladder" && (
          <Row label="Good sessions at a dose before the next step">
            <Num value={cfg.progression.atDoseMin} min={0} max={10} onChange={(v) => setCfg((c) => ((c.progression.atDoseMin = v), c))} />
          </Row>
          )}
          {cfg.progression.mode === "ladder" && (
          <div>
            <div className="label mb-2">Ladder · applied to {draft.sessions[cfg.fullSession]?.label ?? cfg.fullSession}, one confirmed step at a time</div>
            <div className="space-y-2">
              {cfg.progression.ladder.map((st, i) => (
                <div key={st.key} className="border border-line p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="label !text-[9px]">After</span>
                    <Num value={st.after} min={0} max={50} onChange={(v) => setCfg((c) => ((c.progression.ladder[i].after = v), c))} />
                    <span className="label !text-[9px]">good sessions</span>
                    <span className="flex-1" />
                    <button aria-label="Remove step" onClick={() => setCfg((c) => ((c.progression.ladder = c.progression.ladder.filter((_, j) => j !== i)), c))} className="text-faint hover:text-stop cursor-pointer">✕</button>
                  </div>
                  <textarea rows={2} value={st.offer} onChange={(e) => setCfg((c) => ((c.progression.ladder[i].offer = e.target.value), c))} className={`${small} w-full mt-1.5 resize-y`} />
                  <div className="text-[10px] text-faint mt-1">
                    Change: {st.change.kind === "add_exercise" ? `add ${st.change.exercise.name}` : `set "${st.change.match.replace(/\.\?/g, " ")}" to ${st.change.sets} sets`}
                  </div>
                </div>
              ))}
            </div>
            <AddStep
              exercises={draft.sessions[cfg.fullSession]?.exercises ?? []}
              onAdd={(step) => setCfg((c) => ((c.progression.ladder = [...c.progression.ladder, step]), c))}
            />
          </div>
          )}
          <div>
            <div className="label !text-[9px] mb-1.5">Plan notes (one per line — shown with the plan and given to the coach)</div>
            <textarea
              rows={6}
              value={cfg.notes.join("\n")}
              onChange={(e) => setCfg((c) => ((c.notes = e.target.value.split("\n").map((l) => l.trim()).filter(Boolean)), c))}
              className={`${small} w-full resize-y`}
            />
          </div>
        </div>
      )}

      {err && <div className="text-[12px] text-stop mt-3">{err}</div>}
      <div className="flex gap-2 mt-6">
        <Button size="md" onClick={doPreview} disabled={busy}>
          {busy ? "…" : "Preview changes"}
        </Button>
        <Button size="md" variant="ghost" onClick={() => onDone(false)}>
          Discard
        </Button>
      </div>
    </div>
  );
}

function AddStep({ exercises, onAdd }: { exercises: Exercise[]; onAdd: (s: PlanConfig["progression"]["ladder"][number]) => void }) {
  const [exId, setExId] = useState("");
  const [sets, setSets] = useState(2);
  const [after, setAfter] = useState(2);
  const ex = exercises.find((e) => e.id === exId);
  return (
    <div className="flex items-end gap-1.5 flex-wrap mt-2">
      <Mini label="Add a set step for">
        <select value={exId} onChange={(e) => setExId(e.target.value)} className={`${small} w-40`}>
          <option value="">Exercise…</option>
          {exercises.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </Mini>
      <Mini label="To sets"><Num value={sets} min={1} max={10} onChange={setSets} /></Mini>
      <Mini label="After"><Num value={after} min={0} max={50} onChange={setAfter} /></Mini>
      <Button
        size="sm"
        variant="secondary"
        disabled={!ex}
        onClick={() =>
          ex &&
          onAdd({
            key: `${ex.id}_sets${sets}`,
            after,
            offer: `${ex.name}: ${sets} sets.`,
            change: { kind: "set_sets", match: `^${ex.id}$`, sets },
          })
        }
      >
        Add step
      </Button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-ink">{label}</span>
      {children}
    </div>
  );
}
function Mini({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label !text-[8px] block mb-0.5">{label}</span>
      {children}
    </label>
  );
}
function Num({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <div className="flex items-stretch border border-line-strong">
      <button onClick={() => onChange(Math.max(min, value - step))} className="w-7 text-muted hover:text-accent cursor-pointer">−</button>
      <span className="stat-num text-[15px] text-ink w-9 text-center py-1">{value}</span>
      <button onClick={() => onChange(Math.min(max, value + step))} className="w-7 text-muted hover:text-accent cursor-pointer">+</button>
    </div>
  );
}
function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      aria-pressed={on}
      className={`display text-[11px] tracking-[0.08em] border px-2.5 py-1 cursor-pointer ${on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-faint"}`}
    >
      {on ? "On" : "Off"}
    </button>
  );
}
