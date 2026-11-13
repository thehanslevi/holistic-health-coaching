"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { PROFILE_STALE_DAYS, type Recalibration, type StaleProfileItem } from "@/lib/recalibration";
import { Button } from "@/components/ui";

// Workstream #5 — the monthly recalibration, surfaced inline on Progress.
// Profile notes unconfirmed for 45+ days, each confirmed or retired in place
// with one tap. Nothing changes without her tap. Nothing stale renders nothing.
export default function RecalibrationCard() {
  const [recal, setRecal] = useState<Recalibration | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Recalibration>("/api/recalibration").then(setRecal).catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!recal) return null;

  const total = recal.stale_profile.length;
  if (total === 0) return null;

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const confirmProfile = (e: StaleProfileItem) =>
    run(e.id, async () => {
      await api(`/api/profile/${e.id}`, { method: "PATCH", body: JSON.stringify({ status: "active" }) });
      setRecal((r) => r && { ...r, stale_profile: r.stale_profile.filter((x) => x.id !== e.id) });
    });
  const resolveProfile = (e: StaleProfileItem) =>
    run(e.id, async () => {
      await api(`/api/profile/${e.id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved" }) });
      setRecal((r) => r && { ...r, stale_profile: r.stale_profile.filter((x) => x.id !== e.id) });
    });

  return (
    <div className="border border-accent border-l-[3px] bg-accent/[0.04] p-3.5 mb-5">
      <div className="flex items-baseline justify-between">
        <div className="display-i text-[18px] text-accent">Monthly recalibration</div>
        <div className="num text-[13px] text-accent">{total}</div>
      </div>
      <div className="text-[12px] text-muted leading-snug mt-1 mb-3.5">
        {total === 1
          ? `Profile note not confirmed in ${PROFILE_STALE_DAYS} days. Check it's still true.`
          : `Profile notes not confirmed in ${PROFILE_STALE_DAYS} days. Check they're still true.`}
      </div>

      {recal.stale_profile.map((e) => (
        <div key={e.id} className="border-t border-line py-2.5">
          <div className="text-[13px] text-ink leading-snug">{e.text}</div>
          <div className="text-[11px] text-faint mt-0.5 capitalize">
            {e.kind} · confirmed {e.age_days} days ago
          </div>
          <div className="flex gap-2 mt-2">
            <Button size="sm" onClick={() => confirmProfile(e)} disabled={busy === e.id}>
              {busy === e.id ? "…" : "Still true"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => resolveProfile(e)} disabled={busy === e.id}>
              Done with it
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
