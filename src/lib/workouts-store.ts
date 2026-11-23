// What the four rotating workouts need from the database (2026-11-23): her
// lift library with its last loads, the block's targets for the week, the
// latest planned target for each lift, and which lifts have stalled. No model.

import { buildLibrary } from "@/lib/library";
import { getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import { supabase } from "@/lib/supabase";
import { isSessionLog, type LogRow, type SessionLogData } from "@/lib/types";
import { daysBetween } from "@/lib/week-plan";
import { SHEET_HOLDS } from "@/lib/week-writer";
import {
  stalledLifts,
  topSets,
  workoutDay,
  type LiftInfo,
} from "@/lib/workouts";
import type { PlanBlock, PlanSession } from "@/lib/plan-view";

export type WorkoutMaker = (
  key: string,
  date: string,
) => ReturnType<typeof workoutDay>;

/** A builder for workout A–D on a date, from her record as it stands today. */
export async function workoutMaker(
  block: PlanBlock,
  sessions: PlanSession[],
  today: string,
): Promise<WorkoutMaker> {
  const db = supabase();
  const [program, { config }, logsRes] = await Promise.all([
    getResolvedProgram(),
    getActivePlanConfig(),
    db
      .from("hrl_logs")
      .select("id, logged_at, kind, session_key, data, created_at")
      .eq("kind", "session")
      .order("logged_at", { ascending: true }),
  ]);
  if (logsRes.error) throw new Error(logsRes.error.message);
  const logs = (logsRes.data ?? []) as LogRow[];
  const library = buildLibrary({
    logs,
    sessions: program,
    rotation: config.sequence,
  });

  // The plan's latest target for each lift (the coach set these from her record).
  const planned = new Map<string, string>();
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date)))
    for (const l of s.lifts ?? [])
      if (l.exerciseId && l.target) planned.set(l.exerciseId, l.target);

  const stalled = stalledLifts(
    topSets(
      logs
        .filter(isSessionLog)
        .map((r) => ({
          logged_at: r.logged_at,
          sets: (r.data as SessionLogData).sets,
        })),
    ),
    today,
  );
  const holds = SHEET_HOLDS.map((h) => new RegExp(h.pattern, "i"));

  return (key, date) => {
    const week = Math.max(0, Math.floor(daysBetween(block.startsOn, date) / 7));
    const lifts: Record<string, LiftInfo> = {};
    for (const e of library) {
      const inBlock = block.lifts.find((b) => b.exerciseId === e.id)?.byWeek[
        week
      ];
      lifts[e.id] = {
        id: e.id,
        name: e.name,
        loadType: e.loadType,
        loadBasis: e.loadBasis,
        increment: e.increment,
        lastWeightLb: e.lastWeightLb,
        lastAssistLb: e.lastAssistLb,
        lastDate: e.lastDate,
        target: inBlock ?? planned.get(e.id) ?? null,
      };
    }
    return workoutDay(key, date, week, lifts, stalled, today, holds);
  };
}
