// Store an accepted dry run as the coached plan's block and first days.
//
//   node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types \
//     scripts/save-plan.ts private/week-dry-run-2026-11-19.json [--write]
//
// Without --write it prints what it would store and stores nothing. Refuses a
// plan the check didn't accept. The block before it (if any) and its planned
// sessions from the first date on are marked replaced, never deleted.

import { readFileSync } from "node:fs";
import { saveFirstWeek } from "@/lib/plan-store";
import { supabase } from "@/lib/supabase";
import type { BlockDraft, WeekDraft } from "@/lib/week-plan";

const file = process.argv[2];
const write = process.argv.includes("--write");
if (!file) {
  console.error("Usage: save-plan.ts <dry-run.json> [--write]");
  process.exit(1);
}
const run = JSON.parse(readFileSync(file, "utf8")) as {
  from: string;
  to: string;
  seconds?: number;
  model?: string;
  block: BlockDraft | null;
  accepted: WeekDraft | null;
};
if (!run.block || !run.accepted) {
  console.error(`${file}: the check didn't accept this plan; nothing stored.`);
  process.exit(1);
}
const { data: phase } = await supabase().from("hrl_phases").select("id, name").eq("status", "active").maybeSingle();
console.log(`Block "${run.block.name}" (${run.block.weeks} weeks from ${run.block.startsOn}), ${run.accepted.days.length} sessions ${run.from}–${run.to}, under plan "${phase?.name ?? "none"}".`);
if (!write) {
  console.log("Dry run: add --write to store it.");
  process.exit(0);
}
const saved = await saveFirstWeek({
  block: run.block,
  week: run.accepted,
  from: run.from,
  to: run.to,
  phaseId: (phase?.id as string | undefined) ?? null,
  model: run.model,
  seconds: run.seconds,
});
console.log(`Stored: block ${saved.blockId}, ${saved.sessions} sessions (write ${saved.rewriteId}).`);
