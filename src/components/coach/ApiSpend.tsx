"use client";

// One line on the Coach screen: what the coach has cost this month against its
// budget, and what stops when it runs low (API spend rules, 2026-11-18).

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Spend = { usd: number; calls: number; budget: number; optionalShare: number };

export default function ApiSpend() {
  const [s, setS] = useState<Spend | null>(null);
  useEffect(() => {
    api<Spend>("/api/usage").then(setS).catch(() => {});
  }, []);
  if (!s) return null;
  const share = s.usd / s.budget;
  const tone = share >= 1 ? "text-stop" : share >= s.optionalShare ? "text-hold" : "text-faint";
  return (
    <div className="mb-4 text-[11px] leading-snug">
      <span className="label">API this month</span>{" "}
      <span className={`num ${tone}`}>
        ${s.usd.toFixed(2)} of ${s.budget}
      </span>
      {share >= 1 ? (
        <span className="text-stop"> · the coach is off until next month</span>
      ) : share >= s.optionalShare ? (
        <span className="text-hold"> · plan rewrites are paused; the brief and chat still run</span>
      ) : null}
    </div>
  );
}
