// This month's API spend, from hrl_api_usage. Free: reads the database only.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types scripts/api-usage.ts

import { MONTHLY_BUDGET_USD, monthSpend } from "@/lib/api-usage";

const s = await monthSpend();
console.log(`This month: $${s.usd.toFixed(2)} of $${MONTHLY_BUDGET_USD} (${s.calls} recorded calls).`);
for (const [k, v] of Object.entries(s.bySurface).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(16)} $${v.toFixed(2)}`);
console.log("Recording began 2026-11-18; earlier spend is only in the Anthropic console.");
