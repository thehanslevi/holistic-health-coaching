import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCoachAnalysis } from "@/lib/coach-analysis";
import { cycleContextLine, deriveCycleState, type CycleDay } from "@/lib/cycle";
import { freshness } from "@/lib/freshness";
import { readHealthRow } from "@/lib/sleep";
import { formatLogAsText } from "@/lib/format";
import { ATHLETE_TZ, daysAgoISO, formatAthleteTime, mondayOf, todayISO } from "@/lib/day";
import {
  PHASE,
  PHASE_MODEL_SUMMARY,
  ROLLING_RULES,
  runTraffic,
  type SessionKey,
  type Tier,
} from "@/lib/program";
import { activeDaysInWindow, storedActivity, watchKind, watchLabel, watchNotLogged } from "@/lib/analytics";
import { isStrengthLog, nextWorkout, type ScheduleMove } from "@/lib/schedule";
import { restartStatus, restartStatusText } from "@/lib/restart";
import { planConfigOf } from "@/lib/plan";
import { decideNext } from "@/lib/decision";
import { workoutCalls } from "@/lib/progress";
import { doseHistory, type ProgramChangeLite } from "@/lib/plan-history";

const tierWord = (t?: Tier): string =>
  t === "B" ? "Useful" : t === "C" ? "Optional" : "Essential";

// The cycle phase is estimated forward from the last logged period. If nothing
// has synced in weeks, we genuinely can't tell late-luteal from an unlogged new
// period, so the coach must not assert a phase (it told her "you're in luteal
// phase" off 3-week-old data). Hedge hard past ~3 weeks of silence.
function cycleLineFor(days: CycleDay[], today: string): string | null {
  const line = cycleContextLine(deriveCycleState(days, today));
  if (!line) return null;
  const latest = days.reduce<string | null>((m, d) => (m == null || d.date > m ? d.date : m), null);
  const f = freshness(latest, 21, today);
  if (f.stale && f.ageDays != null) {
    return `no cycle data has synced in ${f.ageDays} days, so any phase estimate is unreliable — do NOT state or lead with a cycle phase; if it comes up, just say the tracking is behind.`;
  }
  return line;
}
import { resolveProgram } from "@/lib/program-resolve";
import { supabase } from "@/lib/supabase";
import {
  isRunLog,
  type Checkin,
  type CoachContextSummary,
  type HealthRow,
  type LogRow,
  type ProfileEntry,
  type ProgramOverride,
} from "@/lib/types";

// The living profile Hannah maintains — authoritative, current, and overrides
// anything older in the static system prompt.
export function profileBlock(entries: ProfileEntry[]): string {
  if (!entries.length) return "";
  const active = entries.filter((e) => e.status === "active");
  const resolved = entries.filter((e) => e.status === "resolved");
  const label = (k: string) => (k === "priority" ? "priority" : k === "constraint" ? "constraint" : "note");
  const lines = [
    "HANNAH'S CURRENT STATUS — she maintains this herself. It is CURRENT and AUTHORITATIVE. It OVERRIDES anything older in your background profile; where they conflict, THIS wins. Do not apply an old constraint she has marked resolved.",
  ];
  if (active.length) {
    lines.push("Current (id in brackets — call resolve_fact with it to retire one she clearly says no longer applies):");
    for (const e of active) lines.push(`- [${e.id}] [${label(e.kind)}] ${e.text}`);
  }
  if (resolved.length) {
    lines.push("Resolved / no longer a factor (do NOT program around these):");
    for (const e of resolved) lines.push(`- ${e.text}`);
  }
  return lines.join("\n") + "\n";
}

const WINDOW_DAYS = 21;
const MAX_CONTEXT_CHARS = 9000;

// Dates resolve in the athlete's timezone, not the server's — see lib/day.ts.

// ─── Core context (tool-enabled chat coach) ───────────────────────────────────
//
// The chat coach gets a SMALL always-on context and a set of tools, rather than
// a fixed digest of everything. This block holds only what is true right now and
// cheap to state — who she is today, where the week stands, the latest readings.
// Anything historical, per-lift, or trend-shaped is deliberately absent: the
// coach fetches that itself, so it reads the real series instead of a summary of
// a summary that was computed once and frozen.
//
// buildCoachContext (below) is unchanged and still serves the brief and review.

const mean = (ns: number[]) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0);

function medianOf(ns: number[]): number {
  if (!ns.length) return 0;
  const s = [...ns].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** How the week card counts each kind of Watch workout (analytics.weekMix). */
const CARD_COUNT: Record<ReturnType<typeof watchKind>, string> = {
  strength: "counts as Strength",
  run: "counts as Aerobic",
  aerobic: "counts as Aerobic",
  other: "a day moved, not Strength or Aerobic",
};

/** Each Watch workout with how the card counted it. Watch strength counts once
 *  a day, so a second Watch lift that day says so. */
function cardNotes(watch: { date: string; type: string; activity?: string | null; min: number }[]): string[] {
  const liftDays = new Set<string>();
  return watch.map((w) => {
    const kind = watchKind(w);
    let note = CARD_COUNT[kind];
    if (kind === "strength") {
      if (liftDays.has(w.date)) note = "same day as another Watch lift; Strength counted once";
      liftDays.add(w.date);
    }
    return `${w.date.slice(5).replace("-", "/")} ${watchLabel(w)} ${w.min}m (${note})`;
  });
}

export async function buildCoachCore(): Promise<string> {
  const db = supabase();
  const monday = mondayOf();
  const today = todayISO();

  const [weekRes, checkinRes, healthRes, hrvRes, recoveryRes, cycleRes, profileRes, decisions, lastRunRes, recentRes, ovrRes, phaseRes, progRes, changesRes, watchRes, movesRes] =
    await Promise.all([
      db.from("hrl_logs").select("logged_at, kind, session_key").gte("logged_at", monday),
      db.from("hrl_checkins").select("*").order("date", { ascending: false }).limit(1),
      db.from("hrl_health").select("*").order("date", { ascending: false }).limit(1),
      db
        .from("hrl_health")
        .select("hrv")
        .gte("date", daysAgoISO(60))
        .order("date", { ascending: false }),
      db.from("hrl_recovery").select("*").order("date", { ascending: false }).limit(1),
      db
        .from("hrl_cycle")
        .select("date, is_period, flow")
        .gte("date", daysAgoISO(180))
        .order("date", { ascending: true }),
      db.from("hrl_profile").select("*").order("status", { ascending: true }).order("created_at", { ascending: true }),
      fetchOpenDecisions(db),
      db
        .from("hrl_logs")
        .select("*")
        .eq("kind", "run")
        .order("logged_at", { ascending: false })
        .limit(1),
      db
        .from("hrl_logs")
        .select("id, logged_at, kind, session_key, data, created_at")
        .gte("logged_at", daysAgoISO(21))
        .order("logged_at", { ascending: false })
        .limit(50),
      db.from("hrl_program_overrides").select("exercise_id, target, note"),
      db.from("hrl_phases").select("id, name, phase_number, program_snapshot, started_on, activated_on, config").eq("status", "active").limit(1),
      // Every progression session ever logged (small) — the restart ladder counts
      // from the phase start, which can be further back than the 21-day window.
      db
        .from("hrl_logs")
        .select("id, logged_at, kind, session_key, data, created_at")
        .eq("kind", "session")
        .order("logged_at", { ascending: true }),
      db
        .from("hrl_program_changes")
        .select("id, created_at, reverted_at, session_key, phase_id, summary"),
      // Watch workouts with no Volt log behind them (walks, classes, Watch-only
      // lifting): the coach counted Volt logs only, so a week the Watch
      // recorded read as empty.
      db
        .from("hrl_workouts")
        .select("type, started_at, local_date, duration_s, source, activity:raw->>activity, raw_type:raw->>type")
        .is("log_id", null)
        .neq("status", "dismissed")
        .gte("started_at", `${daysAgoISO(21)}T00:00:00Z`)
        .order("started_at", { ascending: false }),
      // "Move it" notes, so the next workout matches the one Today shows.
      db.from("hrl_schedule_moves").select("*"),
    ]);

  const week = (weekRes.data ?? []) as { logged_at: string; kind: string; session_key: string | null }[];
  const sessions = week.filter((w) => w.kind === "session");
  const runs = week.filter((w) => w.kind === "run");
  const xtrain = week.filter((w) => w.kind === "xtrain");

  const md = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}`;
  /** Whole days from a calendar date to today. */
  const daysSince = (iso: string) =>
    Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T12:00:00Z`)) / 86_400_000);
  const ago = (iso: string) => {
    const n = daysSince(iso);
    return n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  };
  // Unlinked in the database doesn't mean unlogged: drop Watch workouts that
  // are a same-day Volt log of the same kind (the weekly-floor rule).
  const watch = watchNotLogged(
    (recentRes.data ?? []) as unknown as LogRow[],
    ((watchRes.data ?? []) as unknown as { type: string; started_at: string; local_date: string | null; duration_s: number | null; source: string | null; activity: string | null; raw_type: string | null }[]).map(
      (w) => ({
        date: w.local_date ?? todayISO(new Date(w.started_at)),
        type: w.type,
        activity: storedActivity(w),
        min: Math.round((w.duration_s ?? 0) / 60),
      }),
    ),
  );
  const watchWeek = watch.filter((w) => w.date >= monday);

  const lines: string[] = [
    "RIGHT NOW — auto-generated, current as of this message. This is a summary, not the data. You have tools; use them to look at the actual logs, lift histories, run responses, and health series before making a call. Do not answer a question about a trend, a progression, or how something has been going from this block alone — go read it.",
    `Today: ${today} (week starting ${monday})`,
    `Current program phase: ${(phaseRes.data?.[0] as { name?: string; phase_number?: number } | undefined)?.name ? `Phase ${(phaseRes.data?.[0] as { phase_number?: number }).phase_number}: ${(phaseRes.data?.[0] as { name?: string }).name}` : PHASE}`,
    "",
    `This week so far, logged in Volt: ${sessions.length} strength session(s)${
      sessions.length ? ` (${sessions.map((s) => s.session_key).filter(Boolean).join(", ")})` : ""
    }, ${runs.length} run(s), ${xtrain.length} cross-training.${
      watchWeek.length
        ? ` Recorded by the Watch with no Volt log: ${cardNotes(watchWeek).join(", ")}. These count as activity (Watch-only strength counts once a day toward the weekly floor); don't call the week empty. The note after each is how her week card counted it.`
        : ""
    }`,
  ];

  // How long since she last lifted in Volt, and what the Watch saw since: after
  // a long gap this is a comeback, and the trial ranges are the starting point.
  const allSessions = (progRes.data ?? []) as unknown as LogRow[];
  const lastLift = [...allSessions].reverse().find(isStrengthLog);
  if (lastLift) {
    const watchLiftsSince = watch.filter((w) => watchKind(w) === "strength" && w.date > lastLift.logged_at);
    lines.push(
      `Last strength session logged in Volt: ${lastLift.logged_at} (${ago(lastLift.logged_at)}).${
        watchLiftsSince.length ? ` Watch-recorded strength since (last 21 days): ${watchLiftsSince.map((w) => md(w.date)).join(", ")}.` : ""
      }`,
    );
  }
  lines.push(
    `Days with any activity in the last 7 (Volt logs or Watch): ${activeDaysInWindow(
      (recentRes.data ?? []) as unknown as LogRow[],
      7,
      new Date(`${today}T12:00:00`),
      watch.map((w) => w.date),
    )}.`,
  );

  const checkin = (checkinRes.data?.[0] ?? null) as Checkin | null;
  // An old check-in is not today's readiness (the last one was months old and
  // was being handed over as "latest").
  lines.push(
    !checkin
      ? "No readiness check-in recorded. Today's readiness is unknown."
      : checkin.date === today
        ? `Readiness check-in today: ${checkin.readiness.toUpperCase()}${checkin.note ? ` — "${checkin.note}"` : ""}`
        : `No readiness check-in today, so today's readiness is unknown. The last one was ${checkin.readiness.toUpperCase()} on ${checkin.date} (${ago(checkin.date)}); don't treat it as today's.`,
  );

  const healthRaw = (healthRes.data?.[0] ?? null) as HealthRow | null;
  const health = healthRaw ? readHealthRow(healthRaw) : null;
  if (health) {
    const bits = [
      health.sleep_hours != null
        ? `sleep ${health.sleep_hours}h`
        : health.sleep_untracked
          ? "sleep not tracked (under 2h recorded; likely the Watch wasn't worn, not a short night)"
          : null,
      health.hrv != null ? `HRV ${health.hrv}` : null,
      health.resting_hr != null ? `resting HR ${health.resting_hr}` : null,
      health.steps != null ? `${health.steps} steps` : null,
    ].filter(Boolean);
    if (bits.length) {
      // Freshness is load-bearing, and its absence caused a real failure: the
      // coach read a day-old HRV of 28.7 and told her it had "dropped hard
      // overnight". The date was right here in the context; nothing said to care.
      //
      // Two facts make same-day health data untrustworthy. Her export syncs
      // sporadically (often late at night, sometimes not before the 8am brief),
      // so the newest row is frequently yesterday's. And it REVISES past days as
      // more samples land — that same 28.7 was later corrected to 42.4. A reading
      // is provisional until the day is over.
      if (health.date === today) {
        // Same-day sleep is the dangerous one — it consolidates over the morning,
        // so an early figure can be a third of the real total. Keep steps (stable
        // same-day) but do not hand over a sleep/HRV number to be quoted.
        const stableBits = [
          health.steps != null ? `${health.steps} steps` : null,
        ].filter(Boolean);
        lines.push(
          `Apple Health for today (${health.date}) is PROVISIONAL — Apple Health is still consolidating last night. Sleep especially is often only partly recorded this early and can more than double by midday; HRV and resting HR also swing as samples land. Do NOT quote today's sleep, HRV, or resting-HR figure or build a call on it${stableBits.length ? ` (steps, ${stableBits.join(", ")}, are steadier)` : ""}. For a recovery read, call get_health_series — it separates today from the settled readings — and lean on her readiness check-in.`,
        );
      } else {
        lines.push(
          `Apple Health — the most recent readings are from ${health.date}, which is NOT today (${today}). Today's have not synced yet. These are ${bits.join(", ")}. Do NOT describe them as this morning's, and do NOT say anything "dropped overnight" — you do not know what happened overnight. If today's recovery matters to your answer, say plainly that today's numbers aren't in yet.`,
        );
      }
    }
  }

  // Baseline is COMPUTED, never remembered — it moves, and a stale one is worse
  // than none. Stated here only so a flagged reading is legible at a glance.
  const hrvs = ((hrvRes.data ?? []) as { hrv: number | null }[])
    .map((r) => r.hrv)
    .filter((v): v is number => v != null);
  if (hrvs.length >= 5) {
    lines.push(
      `HRV baseline over the last 60 days: median ${Math.round(medianOf(hrvs))}, last-7 mean ${Math.round(
        mean(hrvs.slice(0, 7)),
      )} (n=${hrvs.length}). Judge today's reading against this, not against a remembered number.`,
    );
  }

  const recovery = (recoveryRes.data?.[0] ?? null) as {
    date: string;
    fueled: boolean | null;
    post_run_protocol: boolean | null;
    vipassana: number | null;
    sleep_quality: number | null;
    post_training_fuel: string | null;
    protein_floor: string | null;
  } | null;
  if (recovery) {
    const bits = [
      recovery.fueled != null ? `fueled: ${recovery.fueled ? "yes" : "no"}` : null,
      recovery.post_run_protocol != null
        ? `ankle post-run protocol: ${recovery.post_run_protocol ? "done" : "not done"}`
        : null,
      recovery.sleep_quality != null ? `sleep quality: ${recovery.sleep_quality}/5` : null,
      recovery.post_training_fuel ? `post-training fuel: ${recovery.post_training_fuel}` : null,
      recovery.protein_floor ? `protein floor yesterday: ${recovery.protein_floor}` : null,
    ].filter(Boolean);
    if (bits.length) {
      const old = daysSince(recovery.date) > 3;
      lines.push(
        `Recovery check (${recovery.date}, ${ago(recovery.date)}): ${bits.join(", ")}.${old ? " Too old to describe how she's eating or recovering now." : ""}`,
      );
    }
  }

  const cycleLine = cycleLineFor((cycleRes.data ?? []) as CycleDay[], today);
  if (cycleLine) lines.push(`Menstrual cycle: ${cycleLine}`);

  const lastRun = ((lastRunRes.data ?? []) as LogRow[]).find(isRunLog);
  if (lastRun) {
    const t = runTraffic(lastRun.data.run_am_knee, lastRun.data.run_am_ankle);
    lines.push(
      `Most recent run: ${lastRun.logged_at} (${ago(lastRun.logged_at)}), ${lastRun.data.run_dist || "?"} mi — ${
        t.light !== "none"
          ? `next-AM signal ${t.light}`
          : daysSince(lastRun.logged_at) === 0
            ? "next-morning check not due until tomorrow"
            : "no next-morning check recorded (missing, not fine)"
      }. Call get_run_history before any volume decision; one run is not a trend.`,
    );
  } else {
    lines.push("No runs logged.");
  }

  // A wider always-on skeleton of what she's actually done lately, so the coach
  // isn't reasoning off "this week so far" alone early in the week. Dates + what,
  // no weights or trends — it still goes to the tools for the detail.
  const recent = (recentRes.data ?? []) as {
    logged_at: string;
    kind: string;
    session_key: string | null;
    data: Record<string, unknown> | null;
  }[];
  if (recent.length || watch.length) {
    const label = (r: (typeof recent)[number]): string => {
      if (r.kind === "session") return r.session_key || "session";
      if (r.kind === "run") {
        const d = r.data?.run_dist;
        return d ? `run ${d}mi` : "run";
      }
      if (r.kind === "xtrain") {
        const m = r.data?.modality;
        return m ? String(m) : "xtrain";
      }
      return r.kind;
    };
    const items = [
      ...recent.map((r) => ({ date: r.logged_at, text: label(r) })),
      ...watch.map((w) => ({ date: w.date, text: `Watch ${watchLabel(w)} ${w.min}m (no Volt log)` })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    lines.push(
      "",
      `RECENT TRAINING (last 21 days, newest first) — a skeleton, not the detail. For weights, reps, and how it went, use query_logs / get_run_history / get_exercise_progression: ${items
        .map((i) => `${md(i.date)} ${i.text}`)
        .join(" · ")}`,
    );
  }

  // The upcoming strength session's ACTUAL prescription, resolved from the live
  // program (+ her overrides). Without this the coach invented loads from her
  // most recent log, carrying a strength load from one session onto a
  // higher-rep session, which is both wrong and unsafe. Any load the coach names
  // for the next session must come from HERE, not from the last log.
  //
  // Which session, and when, is the plan's own call: the same nextWorkout() the
  // Today screen runs (rotation from the last FULL session, spacing from the
  // last strength session, "Move it" notes), in her timezone. The coach used to
  // work this out itself from 21 days of logs and could name a different
  // workout than Today after a gap.
  const activeConfig = planConfigOf(
    (phaseRes.data?.[0] as { config?: unknown } | undefined)?.config ?? null,
    (phaseRes.data?.[0] as { phase_number?: number } | undefined)?.phase_number,
  );
  const resolved = resolveProgram(
    (phaseRes.data?.[0] as { program_snapshot?: unknown } | undefined)?.program_snapshot ?? null,
    (ovrRes.data ?? []) as ProgramOverride[],
  );
  const next = nextWorkout({
    logs: allSessions,
    sessions: resolved,
    config: activeConfig,
    moves: (movesRes.data ?? []) as ScheduleMove[],
    today,
    now: new Date(),
    zone: ATHLETE_TZ,
  });
  const nextKey: SessionKey = next.sessionKey;
  const nextSession = resolved[nextKey];
  if (nextSession) {
    const list = nextSession.exercises
      .map((e) => `- ${e.name}: ${e.sets}×${e.reps} @ ${e.target} [${tierWord(e.tier)}]`)
      .join("\n");
    const minHours = activeConfig.schedule.minHoursBetween;
    // The spacing window can open later than the workout's date when she moved
    // it earlier ("Move it" allows any day from today): say so, so the coach
    // never endorses lifting inside the 48h.
    const openDay = next.opensAt ? todayISO(new Date(next.opensAt)) : null;
    const spacing = next.opensAt ? `the plan's ${minHours}h spacing opens ${formatAthleteTime(next.opensAt)}` : null;
    const moved = next.why === "moved" ? ", where she moved it" : "";
    let when: string;
    if (next.date <= today) {
      if (!next.opensAt) when = `today${moved}`;
      else if (openDay === today) when = `today${moved}, from ${formatAthleteTime(next.opensAt)} (${minHours}h after the last strength session)`;
      else when = `today${moved}, but ${spacing}; don't recommend lifting before then`;
    } else {
      const rel = -daysSince(next.date) === 1 ? "tomorrow" : `in ${-daysSince(next.date)} days`;
      when = `${next.date} (${rel})${moved}${spacing && openDay && openDay >= next.date ? `; ${spacing}` : ""}; until then it's a rest day by the plan`;
    }
    const minutes = activeConfig.schedule.targetMinutes ? activeConfig.schedule.targetMinutes.join("–") : String(next.minutes);
    const short = activeConfig.shortSession
      ? resolved[activeConfig.shortSession]?.label ?? activeConfig.shortSession
      : activeConfig.shortCoreOnly
        ? "Core only (this workout's Tier A lifts)"
        : null;
    const home = activeConfig.homeSession ? resolved[activeConfig.homeSession]?.label ?? activeConfig.homeSession : null;
    lines.push(
      "",
      `NEXT STRENGTH SESSION: ${nextKey} — ${nextSession.label} (${nextSession.subtitle}), about ${minutes} min. When: ${when}. This is the same next workout her Today screen shows; name this one, not another.${
        short || home ? ` Her plan's fallbacks: ${[short ? `short version: ${short}` : null, home ? `home: ${home}` : null].filter(Boolean).join("; ")} (they count for the habit, never advance progression).` : ""
      } These are THIS session's prescribed loads — the authoritative plan for it:\n${list}\nWhen you name a weight or rep count for this session, take it from HERE. Every load here belongs to this session and its rep range; never carry a load or rep count from a different session, rep range or earlier plan into it. Tier A is the essential core; B is useful; C is optional. The tiers exist so SHE can decide what to cut on a bad day — they are not a cue for you. Do not tell her to skip, trim, or reorder exercises "if you run out of time": you do not know her schedule, and this session fits comfortably in a normal gym visit. Only suggest trimming to Tier A when her own readiness check-in is Low, and say it's because of readiness, not time.`,
    );
  }

  // The plan's progression: where she is, what's earned, what isn't, and the
  // computed decision for the next full session. Facts + the rule.
  const phaseRow = phaseRes.data?.[0] as
    | { id?: string; phase_number?: number; started_on?: string; activated_on?: string | null; config?: unknown }
    | undefined;
  const planConfig = planConfigOf(phaseRow?.config ?? null, phaseRow?.phase_number);
  const allChanges = (changesRes.data ?? []) as ProgramChangeLite[];
  const { lastDoseChange, lastLadderChange } = doseHistory(allChanges, phaseRow?.id ?? null, planConfig.fullSession);
  const full = resolved[planConfig.fullSession];
  if (full) {
    const since = phaseRow?.activated_on ?? phaseRow?.started_on ?? null;
    const progLogs = (progRes.data ?? []) as unknown as LogRow[];
    const d = decideNext({ logs: progLogs, full, config: planConfig, since, lastDoseChange, lastLadderChange, today: todayISO(), next: resolved[nextKey] });
    if (planConfig.progression.mode === "ladder") {
      const st = restartStatus(progLogs, full, { since, lastDoseChange, config: planConfig });
      lines.push("", `PHASE MODEL: ${PHASE_MODEL_SUMMARY}`, restartStatusText(st));
    } else {
      const calls = workoutCalls({ logs: progLogs, session: resolved[nextKey] ?? full, config: planConfig, since, today: todayISO() });
      lines.push(
        "",
        "PLAN RULES (hers — apply them, don't invent thresholds):",
        ...(planConfig.notes.length ? planConfig.notes : ROLLING_RULES).map((n) => `- ${n}`),
        "",
        `LIFT-BY-LIFT for the next workout (${nextKey}), computed from her logs:`,
        ...calls.filter((c) => c.status || c.hold || c.change).map((c) => `- ${c.change ? `${c.change.direction === "up" ? "EARNED" : "STEP DOWN"}: ${c.change.reason}` : c.hold ? `HOLD: ${c.hold}` : c.status}`),
      );
    }
    lines.push(
      `- DECISION FOR THE NEXT FULL SESSION (computed from her logs and the plan's rules — offer exactly this; she confirms it in the app): ${d.verdict.toUpperCase()} — ${d.reason}`,
    );
  }

  const profile = profileBlock((profileRes.data ?? []) as ProfileEntry[]);
  const open = decisionsBlock(decisions);
  return [profile, open, lines.join("\n")].filter(Boolean).join("\n");
}

// The coach's open decisions. Shared by chat, brief, review, program review.
//
// This replaced a flat "persistent memory" list of sentences the model rewrote
// after every turn. That design stored CONCLUSIONS ("ankle trending up",
// "baseline HRV ~43") which were true when written and rotted afterward — and
// rewriting the whole list each turn made it drift besides. Durable facts about
// her now live in hrl_profile, which she maintains; anything derivable from her
// data is computed on demand via the coach's tools.
//
// What remains worth carrying between sessions is the coach's own reasoning:
// what it decided, why, and what would change its mind. That is append-only, so
// it cannot drift, and it is small enough to sit in front of the coach on every
// surface rather than waiting behind a tool call.
export type OpenDecision = {
  id: string;
  created_at: string;
  decision: string;
  rationale: string;
  review_trigger: string | null;
};

export async function fetchOpenDecisions(db: SupabaseClient): Promise<OpenDecision[]> {
  const { data } = await db
    .from("hrl_decisions")
    .select("id, created_at, decision, rationale, review_trigger")
    .eq("status", "open")
    .order("created_at", { ascending: true });
  return (data ?? []) as OpenDecision[];
}

export function decisionsBlock(decisions: OpenDecision[]): string {
  if (!decisions.length) return "";
  const days = (iso: string) =>
    Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000));
  return [
    "YOUR OPEN DECISIONS — calls you made in earlier sessions that are still standing. This is your own reasoning, not a fact about her. Pick these threads back up: if a review trigger has been met, go check the data and close it with close_decision. If one is stale or was overtaken by events, close it honestly. Do not silently contradict an open decision — if you are changing your mind, say so and close it.",
    ...decisions.map((d) =>
      [
        `- [${d.id}] ${d.decision} (made ${days(d.created_at)}d ago)`,
        `    why: ${d.rationale}`,
        d.review_trigger ? `    revisit when: ${d.review_trigger}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    ),
    "",
  ].join("\n");
}

// Assembles the dynamic context block the coach sees on every message.
// Lives in a second, UNCACHED system block so the cached SYSTEM_PROMPT
// prefix stays byte-identical across requests.
export async function buildCoachContext(): Promise<{
  block: string;
  summary: CoachContextSummary;
}> {
  const since = daysAgoISO(WINDOW_DAYS);
  const db = supabase();

  const cycleSince = daysAgoISO(180);
  const trendSince = daysAgoISO(28);
  const [logsRes, checkinRes, decisions, healthRes, ovrRes, recoveryRes, cycleRes, trendRes, profileRes] =
    await Promise.all([
      db
        .from("hrl_logs")
        .select("*")
        .gte("logged_at", since)
        .order("logged_at", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(40),
      db.from("hrl_checkins").select("*").order("date", { ascending: false }).limit(1),
      fetchOpenDecisions(db),
      db.from("hrl_health").select("*").order("date", { ascending: false }).limit(14),
      db.from("hrl_program_overrides").select("exercise_id, target, note"),
      db.from("hrl_recovery").select("*").order("date", { ascending: false }).limit(1),
      db.from("hrl_cycle").select("date, is_period, flow").gte("date", cycleSince).order("date", { ascending: true }),
      db
        .from("hrl_logs")
        .select("*")
        .gte("logged_at", trendSince)
        .order("logged_at", { ascending: false })
        .limit(80),
      db
        .from("hrl_profile")
        .select("*")
        .order("status", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
  if (logsRes.error) throw new Error(logsRes.error.message);

  const logs = (logsRes.data ?? []) as LogRow[];
  const latestCheckin = (checkinRes.data?.[0] ?? null) as Checkin | null;
  // Nights under 2h read as "not tracked" (lib/sleep.ts).
  const health = (
    (healthRes.data ?? []) as {
      date: string;
      sleep_hours: number | null;
      steps: number | null;
      resting_hr: number | null;
      hrv: number | null;
    }[]
  ).map(readHealthRow);

  const lastRun = logs.find(isRunLog);
  const traffic = lastRun
    ? runTraffic(lastRun.data.run_am_knee, lastRun.data.run_am_ankle)
    : null;

  const sessionCount = logs.filter((l) => l.kind === "session").length;
  const runCount = logs.filter((l) => l.kind === "run").length;
  const xtrainCount = logs.filter((l) => l.kind === "xtrain").length;

  const lines: string[] = [
    `DYNAMIC CONTEXT — auto-generated from the athlete's tracker (last ${WINDOW_DAYS} days). Read before responding; takes precedence over defaults.`,
    `Current date: ${todayISO()}`,
    latestCheckin
      ? `Latest readiness check-in: ${latestCheckin.readiness.toUpperCase()} on ${latestCheckin.date}${latestCheckin.note ? ` — "${latestCheckin.note}"` : ""}`
      : "No readiness check-ins recorded.",
    traffic && lastRun
      ? `Run traffic light: ${traffic.label} (last run ${lastRun.logged_at}, ${lastRun.data.run_dist || "?"} mi)`
      : "No runs logged in window.",
    `Window totals: ${sessionCount} strength sessions, ${runCount} runs, ${xtrainCount} cross-training.`,
  ];

  const recovery = (recoveryRes.data?.[0] ?? null) as {
    date: string;
    fueled: boolean | null;
    post_run_protocol: boolean | null;
    vipassana: number | null;
    sleep_quality: number | null;
    post_training_fuel: string | null;
    protein_floor: string | null;
  } | null;
  if (recovery) {
    const bits = [
      recovery.fueled != null ? `fueled: ${recovery.fueled ? "yes" : "no"}` : null,
      recovery.post_run_protocol != null
        ? `ankle post-run protocol: ${recovery.post_run_protocol ? "done" : "not done"}`
        : null,
      recovery.sleep_quality != null ? `sleep quality: ${recovery.sleep_quality}/5` : null,
      recovery.post_training_fuel ? `post-training fuel: ${recovery.post_training_fuel}` : null,
      recovery.protein_floor ? `protein floor yesterday: ${recovery.protein_floor}` : null,
    ].filter(Boolean);
    if (bits.length) lines.push(`Recovery check (${recovery.date}): ${bits.join(", ")}.`);
  }

  const overrides = (ovrRes.data ?? []) as {
    exercise_id: string;
    target: string | null;
    note: string | null;
  }[];
  if (overrides.length) {
    lines.push(
      "",
      "PROGRAM ADJUSTMENTS (current working targets that override the base program; treat these as the active plan):",
      ...overrides
        .filter((o) => o.target)
        .map((o) => `- ${o.exercise_id}: ${o.target}${o.note ? ` (${o.note})` : ""}`),
    );
  }

  if (health.length) {
    const latest = health[0];
    const slept = health.filter((h) => h.sleep_hours != null);
    const avgSleep = slept.length
      ? (slept.reduce((s, h) => s + (h.sleep_hours ?? 0), 0) / slept.length).toFixed(1)
      : null;
    const bits = [
      latest.sleep_hours != null
        ? `sleep ${latest.sleep_hours}h (avg ${avgSleep}h)`
        : latest.sleep_untracked
          ? `sleep not tracked${avgSleep ? ` (avg ${avgSleep}h on tracked nights)` : ""}`
          : null,
      latest.steps != null ? `${latest.steps} steps` : null,
      latest.resting_hr != null ? `resting HR ${latest.resting_hr}` : null,
      latest.hrv != null ? `HRV ${latest.hrv}` : null,
    ].filter(Boolean);
    if (bits.length)
      lines.push(`Apple Health (as of ${latest.date}): ${bits.join(", ")}.`);
  }

  const cycleLine = cycleLineFor((cycleRes.data ?? []) as CycleDay[], todayISO());
  if (cycleLine) lines.push(`Menstrual cycle: ${cycleLine}`);

  if (logs.length) {
    lines.push("", "--- RECENT LOGS (newest first) ---");
    let used = lines.join("\n").length;
    for (const row of logs) {
      const text = formatLogAsText(row);
      if (used + text.length > MAX_CONTEXT_CHARS) {
        lines.push(`[…older logs truncated at ${MAX_CONTEXT_CHARS} chars]`);
        break;
      }
      lines.push(text, "");
      used += text.length + 1;
    }
  } else {
    lines.push("", "No logs in the window yet.");
  }

  const open = decisionsBlock(decisions);
  const profile = profileBlock((profileRes.data ?? []) as ProfileEntry[]);
  const analysis = buildCoachAnalysis((trendRes.data ?? []) as LogRow[], health as HealthRow[]);
  const blockBody = `${lines.join("\n")}\n\n${analysis}`;
  return {
    block: [profile, open, blockBody].filter(Boolean).join("\n"),
    summary: {
      sessionCount,
      runStatus: traffic && traffic.light !== "none" ? traffic.light : null,
      sinceDays: WINDOW_DAYS,
      lastLogDate: logs[0]?.logged_at ?? null,
    },
  };
}
