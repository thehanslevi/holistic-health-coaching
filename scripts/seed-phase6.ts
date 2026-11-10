// Create the Phase 6 full-body A/B plan and (optionally) switch to it.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/seed-phase6.ts --dry                       # show what would be written
//   ... scripts/seed-phase6.ts                           # create it (inactive), idempotent
//   ... scripts/seed-phase6.ts --activate https://<app>  # create if needed, then switch
//
// Run --activate only AFTER the Phase 6 code is deployed to that app: older
// builds don't know sessions A/B. Activation goes through the app's own
// plan-switch route, which archives the current plan with its working targets
// (restorable by reactivating it) and starts this one with none — so old
// targets like "bench 75" can't mask the new trial ranges. No workout log is
// touched; verify with scripts/verify-history.ts <backup> --live afterwards.

import { createClient } from "@supabase/supabase-js";
import { ROLLING_RULES } from "@/lib/program";
import { baseSessions, phase6Config, planSessions } from "@/lib/plan";
import { todayISO } from "@/lib/day";

const NAME = "Full-Body A/B Strength";
const FOCUS = "Alternate A → B, two a week 48h+ apart; first four lifts are the core; trial-range weights; stairs gate lower-body steps";

const dry = process.argv.includes("--dry");
const activateAt = (() => {
  const i = process.argv.indexOf("--activate");
  return i >= 0 ? process.argv[i + 1] : null;
})();

const sessions = baseSessions();
const config = phase6Config([...ROLLING_RULES]);
const row = {
  phase_number: 6,
  name: NAME,
  focus: FOCUS,
  started_on: todayISO(),
  status: "inactive",
  program_snapshot: sessions,
  config,
  overrides_snapshot: [],
};

if (dry) {
  console.log(JSON.stringify({ ...row, program_snapshot: Object.fromEntries(planSessions(config).map((k) => [k, sessions[k]])) }, null, 2));
  process.exit(0);
}

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: existing } = await db.from("hrl_phases").select("id, status").eq("name", NAME).maybeSingle();
let id = existing?.id as string | undefined;
if (!id) {
  const { data, error } = await db.from("hrl_phases").insert(row).select("id").single();
  if (error) throw new Error(error.message);
  id = data.id as string;
  console.log(`created ${NAME} (${id}), inactive`);
} else {
  console.log(`${NAME} already exists (${id}, ${existing!.status})`);
}

if (activateAt) {
  const res = await fetch(`${activateAt.replace(/\/$/, "")}/api/phases/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ activate: true }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`activation failed: ${res.status} ${JSON.stringify(body)}`);
  console.log(`activated: ${body.name} · status ${body.status} · activated_on ${body.activated_on}`);
}
