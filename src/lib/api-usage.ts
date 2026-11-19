// What the Anthropic API costs this app, and the monthly budget that keeps it
// in bounds (2026-11-18: the key's monthly cap was reached in one evening of
// plan-writing dry runs, taking the morning brief offline until Dec 1).
//
// Every call records its tokens (hrl_api_usage). Optional calls (rewrites, the
// Sunday week, the brief's retry, the weekly judge, program reviews, dry runs)
// ask budgetAllows("optional") first and stop at 70% of the month's budget;
// essential ones (the morning brief, chat) stop at 100%. The budget is
// API_MONTHLY_BUDGET_USD, default $20; set it at or below the console cap.

import { supabase } from "@/lib/supabase";

/** List prices per million tokens [input, output] (Claude API, 2026-11). */
// Haiku 5.5's rate is for prompts up to 100K tokens; this app's stay well under.
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-4-8": [5, 25],
  "claude-sonnet-4-6": [3, 15],
  "claude-haiku-4-5-20251001": [1, 5],
  "claude-haiku-4-5": [1, 5],
};

export type TokenUsage = { input: number; output: number; cacheWrite: number; cacheRead: number };

export const ZERO_USAGE: TokenUsage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };

/** Add one API response's `usage` to a running total. */
export function addUsage(total: TokenUsage, u: unknown): TokenUsage {
  const r = (u ?? {}) as Record<string, number | null | undefined>;
  return {
    input: total.input + (r.input_tokens ?? 0),
    output: total.output + (r.output_tokens ?? 0),
    cacheWrite: total.cacheWrite + (r.cache_creation_input_tokens ?? 0),
    cacheRead: total.cacheRead + (r.cache_read_input_tokens ?? 0),
  };
}

/** Cost at list price: cache writes at 1.25× input, cache reads at 0.1×. */
export function costUSD(model: string, u: TokenUsage): number {
  const [inp, out] = PRICES[model] ?? [5, 25];
  return (u.input * inp + u.cacheWrite * inp * 1.25 + u.cacheRead * inp * 0.1 + u.output * out) / 1_000_000;
}

export const MONTHLY_BUDGET_USD = Math.max(1, Number(process.env.API_MONTHLY_BUDGET_USD) || 20);
/** Share of the budget after which optional calls stop. */
export const OPTIONAL_SHARE = 0.7;

export type Surface =
  | "brief"
  | "brief_retry"
  | "chat"
  | "rewrite"
  | "weekly"
  | "plan_dry_run"
  | "eval"
  | "voice_gate"
  | "program_review"
  | "weekly_review"
  | "other";

/** Record one call (or one multi-turn run). Never throws: a failed write must
 *  not break the coach. */
export async function recordUsage(input: { surface: Surface; model: string; usage: TokenUsage; turns?: number; seconds?: number; ok?: boolean }): Promise<void> {
  try {
    await supabase()
      .from("hrl_api_usage")
      .insert({
        surface: input.surface,
        model: input.model,
        input_tokens: input.usage.input,
        output_tokens: input.usage.output,
        cache_write_tokens: input.usage.cacheWrite,
        cache_read_tokens: input.usage.cacheRead,
        turns: input.turns ?? 1,
        seconds: input.seconds ?? null,
        cost_usd: Math.round(costUSD(input.model, input.usage) * 10_000) / 10_000,
        ok: input.ok ?? true,
      });
  } catch (e) {
    console.error("[api-usage] couldn't record:", e);
  }
}

/** First instant of the current month, UTC (the console's limits run on UTC). */
export function monthStartISO(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export type MonthSpend = { usd: number; calls: number; bySurface: Record<string, number>; budget: number };

export async function monthSpend(): Promise<MonthSpend> {
  const { data, error } = await supabase().from("hrl_api_usage").select("surface, cost_usd").gte("created_at", monthStartISO());
  if (error) throw new Error(error.message);
  const bySurface: Record<string, number> = {};
  let usd = 0;
  for (const r of data ?? []) {
    const c = Number(r.cost_usd) || 0;
    usd += c;
    bySurface[r.surface as string] = (bySurface[r.surface as string] ?? 0) + c;
  }
  return { usd, calls: data?.length ?? 0, bySurface, budget: MONTHLY_BUDGET_USD };
}

/** May a call of this kind run? Optional calls stop at 70% of the month's
 *  budget, essential ones at 100%. If the spend can't be read, essential calls
 *  go ahead and optional ones don't. */
export async function budgetAllows(kind: "essential" | "optional"): Promise<boolean> {
  try {
    const { usd } = await monthSpend();
    return usd < MONTHLY_BUDGET_USD * (kind === "optional" ? OPTIONAL_SHARE : 1);
  } catch {
    return kind === "essential";
  }
}

export class BudgetError extends Error {
  constructor(what: string) {
    super(`Skipped ${what}: this month's API budget is used up.`);
    this.name = "BudgetError";
  }
}
