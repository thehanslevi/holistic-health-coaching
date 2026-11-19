// Guard for any script that calls the coach (API spend rules, 2026-11-18).
//
// - Refuses to run without --spend, so no session runs one by accident.
// - Refuses while another coach script holds the lock (two plan runs at once
//   are how the key's monthly cap went in one evening).
// - Refuses when this month's recorded spend is past the optional share of the
//   budget (src/lib/api-usage.ts), unless --over-budget is also given.
// - Prints what the run cost when it ends.

import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { MONTHLY_BUDGET_USD, OPTIONAL_SHARE, monthSpend } from "@/lib/api-usage";
import { supabase } from "@/lib/supabase";

const LOCK = "private/.coach-run.lock";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export async function guardSpend(what: string): Promise<() => Promise<void>> {
  const args = process.argv;
  if (!args.includes("--spend")) {
    console.error(
      `${what} calls the coach on the app's API key (Opus, several minutes, often a dollar or more).\nRe-run with --spend once Hannah has OK'd it. Check scripts/api-usage.ts for this month's spend first.`,
    );
    process.exit(2);
  }
  if (existsSync(LOCK)) {
    const pid = Number(readFileSync(LOCK, "utf8").trim());
    if (pid && alive(pid)) {
      console.error(`Another coach script is running (pid ${pid}). One at a time.`);
      process.exit(2);
    }
  }
  const spend = await monthSpend();
  const line = `This month: $${spend.usd.toFixed(2)} of a $${MONTHLY_BUDGET_USD} budget.`;
  if (spend.usd >= MONTHLY_BUDGET_USD * OPTIONAL_SHARE && !args.includes("--over-budget")) {
    console.error(`${line} Past ${Math.round(OPTIONAL_SHARE * 100)}%: scripts stop here unless run with --over-budget, on her OK.`);
    process.exit(2);
  }
  console.log(line);
  writeFileSync(LOCK, String(process.pid));
  const started = new Date().toISOString();
  const release = async () => {
    if (existsSync(LOCK)) unlinkSync(LOCK);
    const { data } = await supabase().from("hrl_api_usage").select("cost_usd, input_tokens, output_tokens, cache_read_tokens").gte("created_at", started);
    const cost = (data ?? []).reduce((m, r) => m + Number(r.cost_usd), 0);
    const tok = (data ?? []).reduce((m, r) => m + r.input_tokens + r.output_tokens + r.cache_read_tokens, 0);
    console.log(`\nThis run: $${cost.toFixed(2)} (${tok.toLocaleString()} tokens across ${data?.length ?? 0} recorded calls).`);
  };
  process.on("SIGINT", () => void release().then(() => process.exit(130)));
  return release;
}
