"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { ACTION_LABEL, WILL_WRITE, parseUpload, type ParseResult, type PlannedRow } from "@/lib/hae-import";
import { Button } from "@/components/ui";
import { useApp } from "@/components/AppShell";

// Apple Health workouts via Health Auto Export: the workout-summary CSV, alone
// or in the ZIP the app shares. The file is read here on the phone; only the
// workout rows (type, times, distance, energy, average HR) are sent — never GPS
// routes or other health data. Nothing is written until she presses Import.

const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const mins = (s: number) => `${Math.round(s / 60)} min`;

export default function ImportWorkouts() {
  const { refreshLogs } = useApp();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [plan, setPlan] = useState<PlannedRow[] | null>(null);
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setDone(null);
    setPlan(null);
    setExclude(new Set());
    setBusy(true);
    try {
      const res = await parseUpload(f.name, new Uint8Array(await f.arrayBuffer()));
      setFile(f.name);
      setParsed(res);
      if (res.workouts.length) {
        const r = await api<{ plan: PlannedRow[] }>("/api/import/workouts", {
          method: "POST",
          body: JSON.stringify({ workouts: res.workouts, dryRun: true }),
        });
        setPlan(r.plan);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!parsed) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ plan: PlannedRow[]; result: { workoutsAdded: number; logsCreated: number; linked: number; skipped: number } }>(
        "/api/import/workouts",
        { method: "POST", body: JSON.stringify({ workouts: parsed.workouts, dryRun: false, exclude: [...exclude] }) },
      );
      setDone(
        `Imported ${r.result.workoutsAdded} workout${r.result.workoutsAdded === 1 ? "" : "s"} · ${r.result.logsCreated} new log${r.result.logsCreated === 1 ? "" : "s"} · ${r.result.linked} linked · ${r.result.skipped} skipped.`,
      );
      setPlan(null);
      setParsed(null);
      await refreshLogs();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  const writes = plan?.filter((r) => WILL_WRITE.has(r.action) && !exclude.has(r.key)).length ?? 0;

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="w-full text-left border border-line p-3.5 mb-5 cursor-pointer hover:border-accent">
        <div className="display text-[13px] tracking-[0.06em] text-accent">Import Apple Health workouts</div>
        <div className="text-[11px] text-muted mt-0.5">Health Auto Export workout CSV, or its ZIP. Preview first.</div>
      </button>
    );

  return (
    <div className="border border-line-strong p-4 mb-5">
      <div className="flex items-center justify-between">
        <span className="label">Import workouts</span>
        <button onClick={() => setOpen(false)} className="label !text-faint hover:!text-muted cursor-pointer">
          close
        </button>
      </div>
      <div className="text-[12px] text-muted mt-2 leading-snug">
        In Health Auto Export: Export → Workouts → CSV (a ZIP is fine). Only the workout summary is read here; routes and other
        health data are skipped and never uploaded.
      </div>
      <label className="block mt-3">
        <input type="file" accept=".csv,.zip,text/csv,application/zip" onChange={(e) => pick(e.target.files?.[0])} className="text-[12px] text-muted" />
      </label>
      {busy && <div className="text-[12px] text-faint mt-2">Reading…</div>}
      {err && <div className="text-[12px] text-stop mt-2">{err}</div>}
      {done && <div className="text-[12px] text-accent mt-2">{done}</div>}

      {parsed && (
        <div className="mt-4">
          <div className="label !text-muted">
            {file} · {parsed.workouts.length} workouts
            {parsed.repeatedInFile ? ` · ${parsed.repeatedInFile} repeated in the file` : ""}
          </div>
          {parsed.skippedFiles.length > 0 && (
            <div className="text-[11px] text-faint mt-1.5">
              Skipped: {parsed.skippedFiles.map((f) => `${f.name.split("/").pop()} (${f.reason})`).join("; ")}
            </div>
          )}
          {parsed.problems.length > 0 && (
            <div className="mt-2 border-l-[3px] border-hold pl-2.5">
              <div className="label !text-hold mb-1">Couldn&apos;t read {parsed.problems.length} row{parsed.problems.length === 1 ? "" : "s"}</div>
              {parsed.problems.slice(0, 8).map((p, i) => (
                <div key={i} className="text-[11px] text-muted">
                  Line {p.line}: {p.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {plan && (
        <div className="mt-3 space-y-1.5">
          {plan.map((r) => {
            const writes = WILL_WRITE.has(r.action);
            const off = exclude.has(r.key);
            return (
              <label key={r.key} className={`flex items-start gap-2.5 text-[12px] border border-line p-2 ${!writes || off ? "opacity-55" : ""}`}>
                <input
                  type="checkbox"
                  disabled={!writes}
                  checked={writes && !off}
                  onChange={(e) =>
                    setExclude((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.delete(r.key);
                      else n.add(r.key);
                      return n;
                    })
                  }
                  className="mt-0.5 accent-[#d8ff3e]"
                />
                <span className="flex-1">
                  <span className="text-ink">
                    {fmt(r.localDate)} · {r.type} · {mins(r.durationS)}
                    {r.distanceMi != null ? ` · ${r.distanceMi} mi` : ""}
                  </span>
                  <br />
                  <span className={r.action === "likely-duplicate" || r.action === "already-imported" ? "text-hold" : "text-faint"}>
                    {ACTION_LABEL[r.action]}
                    {"note" in r ? ` — ${r.note}` : ""}
                    {r.action === "watch-only-strength" ? " — kept apart from detailed lift logs" : ""}
                  </span>
                </span>
              </label>
            );
          })}
          <Button size="md" className="mt-3" onClick={run} disabled={busy || writes === 0}>
            {busy ? "Importing…" : writes ? `Import ${writes}` : "Nothing new to import"}
          </Button>
        </div>
      )}
    </div>
  );
}
