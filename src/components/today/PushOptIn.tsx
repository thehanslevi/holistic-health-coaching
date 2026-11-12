"use client";

import { useEffect, useState } from "react";
import { apiRaw } from "@/lib/client";

// "Morning coach" push opt-in. Shows a full card until enabled, then collapses
// to a one-line strip with Test / Off. All setup is one tap: request
// permission → subscribe → store on the server (see /api/push/subscribe).

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "loading" | "unsupported" | "denied" | "off" | "on";

export default function PushOptIn() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  // When a morning push last reached this device. "On" alone only means the
  // browser holds a subscription; it said "on" through 46 silent days.
  // stale: more than 36h since the last morning push (or none ever arrived).
  const [delivery, setDelivery] = useState<{ lastArrived: string | null; stale: boolean } | null>(null);
  useEffect(() => {
    if (!sub) return;
    apiRaw(`/api/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`)
      .then((r) => r.json())
      .then((d: { known: boolean; last_success_at: string | null; created_at: string | null }) => {
        // The phone holds a subscription the server lost (pruned, or a failed
        // save): register it again, so mornings can reach it.
        if (!d.known) {
          apiRaw("/api/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON() }) }).catch(() => {});
        }
        const day = 36 * 3_600_000;
        const now = Date.now();
        // A brand-new subscription hasn't had a morning yet: nothing to flag.
        const fresh = !d.last_success_at && d.created_at != null && now - Date.parse(d.created_at) < day;
        const stale = !fresh && (!d.last_success_at || now - Date.parse(d.last_success_at) > day);
        setDelivery({ lastArrived: d.last_success_at, stale });
      })
      .catch(() => setDelivery(null));
  }, [sub]);
  const stale = delivery?.stale ?? false;
  const lastArrived = delivery?.lastArrived ?? null;
  // The cron fires at 12:00 UTC: 7 AM Eastern in winter, 8 AM in summer.
  // (The strip only renders after the client has checked the subscription, so
  // this reads the device's clock, never the server's.)
  const [sendHour] = useState(() => {
    const d = new Date();
    d.setUTCHours(12, 0, 0, 0);
    return d.toLocaleTimeString("en-US", { hour: "numeric" });
  });

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setState("unsupported");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        const existing = await reg.pushManager.getSubscription();
        if (cancelled) return;
        if (existing) {
          setSub(existing);
          setState("on");
        } else if (Notification.permission === "denied") {
          setState("denied");
        } else {
          setState("off");
        }
      } catch {
        if (!cancelled) setState("unsupported");
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) throw new Error("missing vapid key");
      const next = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
      await apiRaw("/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ subscription: next.toJSON() }),
      });
      setSub(next);
      setState("on");
    } catch {
      if (Notification.permission === "denied") setState("denied");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const endpoint = sub?.endpoint;
      await sub?.unsubscribe();
      await apiRaw("/api/push/subscribe", {
        method: "DELETE",
        body: JSON.stringify(endpoint ? { endpoint } : { all: true }),
      });
      setSub(null);
      setState("off");
    } catch {
      /* leave as-is; user can retry */
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setTestMsg("Sending…");
    try {
      if (!sub) throw new Error("no subscription");
      const res = await apiRaw("/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ test: true, endpoint: sub.endpoint }),
      });
      const r = (await res.json()) as { sent?: number; total?: number };
      setTestMsg(
        r.sent
          ? "Sent — check your lock screen."
          : r.total
            ? "The push service refused it."
            : "This phone isn't registered. Reopen the app.",
      );
    } catch {
      setTestMsg("Couldn't send. Try again.");
    }
    setTimeout(() => setTestMsg(null), 4000);
  };

  if (state === "loading" || state === "unsupported") return null;

  if (state === "denied") {
    return (
      <div className="mt-5 border border-line bg-surface px-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="text-hold text-[13px] leading-none">🔔</span>
          <span className="display text-[13px] tracking-[0.1em] text-ink">
            Morning coach blocked
          </span>
        </div>
        <div className="text-[12.5px] text-muted mt-1.5 leading-relaxed">
          Notifications are turned off for Volt. Enable them in iOS Settings →
          Notifications → Volt, then reopen the app.
        </div>
      </div>
    );
  }

  if (state === "on") {
    return (
      <div className="mt-5 border border-line bg-surface px-3.5 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${stale ? "bg-hold" : "bg-accent"}`} />
          <span className="display text-[12.5px] tracking-[0.1em] text-ink truncate">
            Morning push on
          </span>
          {stale ? (
            <span className="label !text-[10px] !text-hold shrink-0">
              · {lastArrived ? `last arrived ${new Date(lastArrived).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "nothing arrived yet"}
            </span>
          ) : (
            <span className="label !text-[10px] shrink-0">· {sendHour}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {testMsg ? (
            <span className="text-[11px] text-faint">{testMsg}</span>
          ) : (
            <button
              onClick={sendTest}
              disabled={busy}
              className="display text-[11px] tracking-[0.08em] text-muted border border-line-strong px-2 py-1 hover:text-accent hover:border-accent transition-colors cursor-pointer"
            >
              Test
            </button>
          )}
          <button
            onClick={disable}
            disabled={busy}
            className="display text-[11px] tracking-[0.08em] text-faint border border-line-strong px-2 py-1 hover:text-stop hover:border-stop/50 transition-colors cursor-pointer"
          >
            Off
          </button>
        </div>
      </div>
    );
  }

  // state === "off"
  return (
    <div className="mt-5 border border-line-strong bg-surface p-3.5">
      <div className="flex items-center gap-2">
        <span className="text-accent text-[14px] leading-none">🔔</span>
        <span className="display text-[13px] tracking-[0.1em] text-ink">
          Morning coach
        </span>
      </div>
      <div className="text-[12.5px] text-muted mt-2 leading-relaxed">
        Get your brief, red-flag signals, and reminders pushed to your phone every
        morning at 8 AM. One tap — that&apos;s all the setup.
      </div>
      <button
        onClick={enable}
        disabled={busy}
        className="display w-full bg-accent text-accent-ink text-[14px] tracking-[0.1em] py-3 mt-3 hover:brightness-110 disabled:bg-surface-3 disabled:text-faint transition-colors cursor-pointer"
      >
        {busy ? "Turning on…" : "Turn on morning coach"}
      </button>
    </div>
  );
}
