import { runningOnHold } from "@/lib/holds";
import { sleepUntracked, trackedSleep } from "@/lib/sleep";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { daysAgoISO, todayISO } from "@/lib/day";
import { formatHealthSeries } from "@/lib/health-series";
import { formatLogAsText } from "@/lib/format";
import {
  SESSIONS,
  SESSION_ORDER,
  ROLLING_TARGETS,
  ROLLING_RULES,
  PHASE_MODEL_SUMMARY,
  runTraffic,
  type SessionKey,
  type Tier,
} from "@/lib/program";
import { catalogOf, findExerciseIn } from "@/lib/program-resolve";
import { applyProgramEdit, getActivePlanConfig, getResolvedProgram } from "@/lib/program-server";
import { planSessions, type PlanConfig } from "@/lib/plan";
import { supabase } from "@/lib/supabase";
import { isRunLog, isSessionLog, type LogRow } from "@/lib/types";

// The coach's hands.
//
// Everything here answers a question the coach ASKED, rather than being pushed
// at it up front. That is the whole point: a fixed 14-day digest can only
// support questions someone anticipated, so the coach ends up reciting the
// digest. With these, it can go look — arbitrary windows, full history, real
// baselines — and reason about what it finds.
//
// Nothing here returns a conclusion. Tools return observations and arithmetic;
// judgment is the model's job. That division is deliberate — a stored
// conclusion ("ankle improving") is stale the moment it's written, while a
// series re-derived on demand never is.

const MAX_TOOL_CHARS = 12000;

function truncate(text: string, label: string): string {
  if (text.length <= MAX_TOOL_CHARS) return text;
  return `${text.slice(0, MAX_TOOL_CHARS)}\n\n[…${label} truncated. Narrow the window or add a filter to see more.]`;
}

// Dates resolve in the athlete's timezone, not the server's — see lib/day.ts.

// Cosmetic, sync, base-template only — used for the "Pulling your X history…"
// status line. A coach-added exercise simply misses and falls back to generic
// wording, which is fine for a label but never acceptable for tool logic. Tool
// logic always goes through getResolvedProgram().
function baseExerciseName(exerciseId: string): string | null {
  for (const sk of SESSION_ORDER) {
    const ex = SESSIONS[sk].exercises.find((e) => e.id === exerciseId);
    if (ex) return ex.name;
  }
  return null;
}

// ─── query_logs ───────────────────────────────────────────────────────────────

const queryLogs = betaTool({
  name: "query_logs",
  description:
    "Read her actual training logs over any window you choose — not just the recent past. Call this whenever the answer depends on what she actually did: how a session went, whether she trained this week, what she noted at the time, how a block of training unfolded. Returns full log detail including per-set reps and weights, pain ratings, and her own notes. Prefer a narrow window plus a filter over a broad sweep.",
  inputSchema: {
    type: "object",
    properties: {
      kind: {
        type: "string",
        enum: ["session", "run", "xtrain"],
        description:
          "Filter by log type: 'session' = a strength workout, 'run' = a run, 'xtrain' = cross-training (bike, swim, yoga, walk). Omit for all types.",
      },
      from: {
        type: "string",
        description: "Start date, inclusive, as YYYY-MM-DD. Omit for no lower bound.",
      },
      to: {
        type: "string",
        description: "End date, inclusive, as YYYY-MM-DD. Omit for no upper bound.",
      },
      session_key: {
        type: "string",
        enum: ["A", "B", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "C1", "G1"],
        description:
          "Only return strength sessions of this type. Current plan: A = Full Body A, B = Full Body B (alternating), S1 = short version, H1 = home fallback. Older plans, kept for history: R1 = Strength Restart, L1 = Lower Strength, U1 = Upper Strength, L2 = Lower Hypertrophy, U2 = Upper Hypertrophy, C1 = Core + Stability, G1 = Glute Focus.",
      },
      limit: {
        type: "integer",
        description: "Maximum logs to return, newest first. Defaults to 20.",
      },
    },
    additionalProperties: false,
  },
  run: async (args) => {
    const db = supabase();
    let q = db
      .from("hrl_logs")
      .select("*")
      .order("logged_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(Math.min(args.limit ?? 20, 60));

    if (args.kind) q = q.eq("kind", args.kind);
    if (args.from) q = q.gte("logged_at", args.from);
    if (args.to) q = q.lte("logged_at", args.to);
    if (args.session_key) q = q.eq("session_key", args.session_key);

    const { data, error } = await q;
    if (error) return `Error reading logs: ${error.message}`;

    const rows = (data ?? []) as LogRow[];
    if (!rows.length) return "No logs match that query.";

    const body = rows.map((r) => formatLogAsText(r)).join("\n\n");
    return truncate(`${rows.length} log(s), newest first:\n\n${body}`, "logs");
  },
});

// ─── get_exercise_progression ─────────────────────────────────────────────────

const getExerciseProgression = betaTool({
  name: "get_exercise_progression",
  description:
    "Get the full logged history of one lift — every session, every set, all the way back — alongside its prescribed target and any current override. Call this before making a progression call (add weight, hold, back off) so you are reading the real curve rather than the last two data points. If the exercise_id is wrong you get the valid list back.",
  inputSchema: {
    type: "object",
    properties: {
      exercise_id: {
        type: "string",
        description:
          "The program's exercise id, e.g. 'l1_leg_press', 'u1_bench', 'u1_pullup', 'l1_rdl'. Call get_program if you need to look one up.",
      },
    },
    required: ["exercise_id"],
    additionalProperties: false,
  },
  run: async ({ exercise_id }) => {
    const program = await getResolvedProgram();
    const found = findExerciseIn(program, exercise_id);
    if (!found) {
      const list = catalogOf(program)
        .map((e) => `${e.id} — ${e.name} (${e.sessionKey})`)
        .join("\n");
      return `No exercise with id "${exercise_id}". Valid ids:\n\n${list}`;
    }
    const { ex, sessionKey } = found;

    const db = supabase();
    const { data, error } = await db
      .from("hrl_logs")
      .select("*")
      .eq("kind", "session")
      .order("logged_at", { ascending: true });
    if (error) return `Error reading logs: ${error.message}`;

    const rows = (data ?? []) as LogRow[];
    const lines: string[] = [];
    for (const row of rows) {
      if (!isSessionLog(row)) continue;
      const sets: string[] = [];
      for (let i = 0; i < ex.sets; i += 1) {
        const s = row.data.sets[`${ex.id}_s${i}`];
        if (!s) continue;
        if (ex.timed && s.duration) sets.push(`${s.duration}${s.weight ? ` × ${s.weight}lb` : ""}`);
        else if (ex.loadType === "assistance" && (s.reps || s.assistWeight))
          // Spelled out: this is help being given, so DOWN is progress.
          sets.push(`${s.reps ?? "?"} reps @ ${s.assistWeight ?? "?"}lb assist`);
        else if (s.reps || s.weight) sets.push(`${s.reps ?? "?"}×${s.weight ?? "BW"}`);
      }
      if (sets.length) lines.push(`${row.logged_at}: ${sets.join(" | ")}`);
    }

    const { data: ovr } = await db
      .from("hrl_program_overrides")
      .select("target, note")
      .eq("exercise_id", exercise_id)
      .maybeSingle();

    const header = [
      `${ex.name} (${sessionKey}) — id: ${ex.id}`,
      `Prescribed: ${ex.sets} × ${ex.reps} @ ${ex.target}`,
      ovr?.target ? `CURRENT OVERRIDE (this is the active target): ${ovr.target}${ovr.note ? ` — ${ovr.note}` : ""}` : null,
      ex.note ? `Program note: ${ex.note}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    if (!lines.length) return `${header}\n\nNo sets logged for this exercise yet.`;

    return truncate(
      `${header}\n\nLogged history (oldest first, format reps×lbs per set):\n${lines.join("\n")}`,
      "history",
    );
  },
});

// ─── get_run_history ──────────────────────────────────────────────────────────

const getRunHistory = betaTool({
  name: "get_run_history",
  description:
    "Get her full run history with the next-morning joint response for each one — distance, time, knee and ankle during the run, knee and ankle the following morning. This is the core dataset for any run-volume decision: it shows how the ankle has actually responded to each distance over time, so you can judge tolerance from the trend rather than from the last run alone.",
  inputSchema: {
    type: "object",
    properties: {
      limit: {
        type: "integer",
        description: "Maximum runs to return, most recent first. Omit for the full history.",
      },
    },
    additionalProperties: false,
  },
  run: async ({ limit }) => {
    const db = supabase();
    const { data, error } = await db
      .from("hrl_logs")
      .select("*")
      .eq("kind", "run")
      .order("logged_at", { ascending: false })
      .limit(Math.min(limit ?? 100, 100));
    if (error) return `Error reading runs: ${error.message}`;

    const runs = ((data ?? []) as LogRow[]).filter(isRunLog).reverse();
    if (!runs.length) return "No runs logged.";

    const lines = runs.map((r) => {
      const d = r.data;
      const t = runTraffic(d.run_am_knee, d.run_am_ankle);
      const amKnee = String(d.run_am_knee).trim() || "not yet rated";
      const amAnkle = String(d.run_am_ankle).trim() || "not yet rated";
      return [
        `${r.logged_at}: ${d.run_dist || "?"} mi in ${d.run_time || "?"}`,
        `  during — knee ${d.run_knee_end || "?"}/10, ankle ${d.run_ankle || "?"}/10`,
        `  next AM — knee ${amKnee}/10, ankle ${amAnkle}/10 → ${t.light === "none" ? "no next-morning check (NOT a green light)" : t.light}`,
        d.run_notes ? `  note: ${d.run_notes}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    });

    return truncate(
      `${runs.length} run(s), oldest first. Traffic light: green = both signals ≤2, yellow = 3, red = ≥4.\n\n${lines.join("\n")}`,
      "run history",
    );
  },
});

// ─── get_health_series ────────────────────────────────────────────────────────

const getHealthSeries = betaTool({
  name: "get_health_series",
  description:
    "Get an Apple Health metric over a window, with its baseline computed from that same window (median, recent mean, range). Use this instead of assuming a baseline: a reading only means something relative to her own recent norm, and that norm moves. Call it whenever readiness, recovery, or session intensity is in question.",
  inputSchema: {
    type: "object",
    properties: {
      metric: {
        type: "string",
        enum: ["hrv", "sleep_hours", "resting_hr", "steps", "active_energy"],
        description: "Which metric to pull.",
      },
      days: {
        type: "integer",
        description:
          "How many days back to look. Defaults to 60, which is usually the right window for a stable baseline. Use a shorter window only when you specifically want recent behavior.",
      },
    },
    required: ["metric"],
    additionalProperties: false,
  },
  run: async ({ metric, days }) => {
    const window = Math.min(days ?? 60, 365);
    const db = supabase();
    const { data, error } = await db
      .from("hrl_health")
      .select(`date, ${metric}`)
      .gte("date", daysAgoISO(window))
      .order("date", { ascending: false });
    if (error) return `Error reading health data: ${error.message}`;

    const raw = (data ?? []) as unknown as Record<string, string | number | null>[];
    // Nights under 2h read as "not tracked" (lib/sleep.ts), not short nights.
    const untracked = metric === "sleep_hours" ? raw.filter((r) => sleepUntracked(r[metric])).length : 0;
    const rows = raw
      .filter((r) => (metric === "sleep_hours" ? trackedSleep(r[metric]) != null : r[metric] != null))
      .map((r) => ({ date: String(r.date), value: Number(r[metric]) }));

    const series = formatHealthSeries(metric, rows, todayISO(), window);
    const note = untracked
      ? `\n${untracked} night(s) in this window had under 2h recorded: treated as not tracked (likely the Watch wasn't worn), not as short nights, and left out above.`
      : "";
    return truncate(series + note, "series");
  },
});

// ─── get_program ──────────────────────────────────────────────────────────────

/** How the active plan progresses, in the coach's terms. */
function planProgressionLines(plan: { config: PlanConfig }): string[] {
  const p = plan.config.progression;
  if (p.mode === "double") {
    return [
      `Progression (rep range, then weight — offer ONE change at a time and apply it only after she says yes; the live per-lift calls are in your RIGHT NOW context):`,
      `  • a lift earns the smallest practical weight step after the top of its rep range at ${p.minRir}+ clean reps in reserve across ${p.exposures} exposures (or once with ${p.easyRir}+ in reserve), with no worse next-morning symptoms`,
      `  • lower-body steps also need a same or steadier next-morning stairs answer; a missing answer holds them — never treat it as fine`,
      `  • fewer than 2 clean reps left → suggest the smallest step down`,
      `  • set counts don't change; never require failure; weights are first-session trial ranges, not limits`,
    ];
  }
  if (p.mode === "hold") return ["Progression: on hold — offer no changes unless she asks."];
  return [
    `Restart progression ladder (offer ONE step at a time, only once earned, and apply it only after she says yes — the stairs answer the morning after each full session earns it):`,
    ...p.ladder.map((st) => `  • after ${st.after} well-tolerated gym sessions: ${st.offer}`),
    ...(p.afterLadder ? [`  • then: ${p.afterLadder}`] : []),
    `  • stairs "shakier" the next morning → return to the last dose she tolerated (undo the most recent step).`,
  ];
}

const getProgram = betaTool({
  name: "get_program",
  description:
    "Read the prescribed program: the rolling training model (session rotation, ~7–10 day cycle targets, and sequencing rules), or the full spec for one session (every exercise with sets, reps, target load, and the coaching note behind it), merged with any current override. Overrides are the active target and beat the base program. Nothing is pinned to a weekday — recommend the next session from the rotation and how she's recovering. Call this when you need to know what she is supposed to be doing, or to look up an exercise_id.",
  inputSchema: {
    type: "object",
    properties: {
      session_key: {
        type: "string",
        enum: ["A", "B", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "C1", "G1"],
        description:
          "Which session to detail. Omit to get the weekly schedule and a compact index of every exercise id.",
      },
    },
    additionalProperties: false,
  },
  run: async ({ session_key }) => {
    // Resolved, so this reflects any exercise the coach has already swapped in
    // or dropped — not the code template.
    const program = await getResolvedProgram();
    const plan = await getActivePlanConfig();

    if (!session_key) {
      const t = ROLLING_TARGETS;
      const model = [
        `ROLLING MODEL (no fixed weekdays — recommend the next session from the rotation + how she's recovering)`,
        ``,
        `Current plan: ${plan.name}. ${plan.config.progression.mode === "ladder" ? PHASE_MODEL_SUMMARY : ""}`,
        `Strength rotation: ${plan.config.sequence.join(" → ")}. Current sessions: ${planSessions(plan.config).join(", ")}${plan.config.shortCoreOnly ? " (short version = the next workout's core lifts only)" : ""}. ${planSessions(plan.config).includes("P1") ? "" : "P1 (PT Strength) is her PT plan's gym block (2026-12-10); the rotating workouts lead with its lifts. "}Other sessions (${SESSION_ORDER.filter((k) => k !== "P1" && !planSessions(plan.config).includes(k)).join(", ")}) are earlier plans' — kept for history only; don't prescribe them unless she asks to go back to that plan.`,
        ``,
        `Weekly targets — these are RATES PER WEEK, not a count for any fixed window. Scale them yourself to whatever span you're judging:`,
        `  • ${t.strength} strength sessions/week, at least ${t.minHoursBetweenStrength} hours apart`,
        `  • Easy aerobic work: counted, no weekly target`,
        runningOnHold()
          ? `  • Running: on hold until her right ankle is assessed (January 2027), from her PT plan (2026-12-10). Her aerobic work is swimming, pain-free cycling, walking and dance`
          : t.run === 0
            ? `  • Running: back in (her decision, Nov 18, 2026). No weekly quota; plan runs from her run history and next-morning scores`
            : `  • ${t.run} run progression/week`,
        `  • ${t.recovery} complete recovery day/week — one, not two; more than one full rest day reads as under-training, not extra recovery. PT/joint-prep throughout`,
        ``,
        `Judging pace: count what she ACTUALLY logged over the span you care about (query_logs) and compare to the weekly rate scaled to that span. Example: ${t.strength}/week is about ${Math.round((t.strength * 10) / 7)} across 10 days, so ${Math.round((t.strength * 10) / 7)} strength sessions in 10 days is on pace — NOT "over." Never read a target as a raw count against a mismatched window.`,
        `Trust the logs over any summary or on-screen number. If a figure you're shown disagrees with what the logs say, the logs win — go with them and say so.`,
        ``,
        `Plan rules:`,
        ...(plan.config.notes.length ? plan.config.notes : ROLLING_RULES).map((r) => `  • ${r}`),
        ``,
        ...planProgressionLines(plan),
      ].join("\n");
      const index = catalogOf(program)
        .map((e) => `  ${e.id} — ${e.name} (${e.sessionKey})`)
        .join("\n");
      return truncate(
        `${model}\n\nEXERCISE INDEX (pass an id to get_exercise_progression or edit_program)\n${index}`,
        "program",
      );
    }

    const s = program[session_key as SessionKey];
    const lines = [`${session_key} — ${s.label}: ${s.subtitle}`, ""];
    for (const ex of s.exercises) {
      lines.push(`${ex.name} (id: ${ex.id})`);
      lines.push(`  Prescribed: ${ex.sets} × ${ex.reps} @ ${ex.target}`);
      if (ex.note) lines.push(`  Note: ${ex.note}`);
      lines.push("");
    }
    lines.push(`Cooldown: ${s.cooldown.join("; ")}`);
    return truncate(lines.join("\n"), "session spec");
  },
});

/**
 * Failure wording for the write tools.
 *
 * This is load-bearing. A bare "Could not record the change: ..." reads as a
 * soft aside, and the model opened its reply with "Done — hammer curls are out"
 * before mentioning at the bottom that nothing saved. Claiming a change landed
 * when it didn't is the worst failure this feature has: she'd walk into the gym
 * expecting a program she doesn't have. State it flatly and up front so it
 * cannot be mistaken for a partial success.
 */
function failed(error: string): string {
  return `FAILED — HER PROGRAM WAS NOT CHANGED. Nothing was saved; the program is exactly as it was. Do not tell her the change was made. Tell her it failed and that you'll need to try again. Reason: ${error}`;
}

// ─── Changing the program ─────────────────────────────────────────────────────
//
// The coach may edit unprompted — her explicit call. A real coach doesn't ask
// permission to swap an exercise; they do it and tell you why. What makes that
// safe is not a gate beforehand but visibility after: every edit records a
// rationale, shows up in her Program screen, and undoes in one tap.

const editProgram = betaTool({
  name: "edit_program",
  description:
    "Change the structure of a session — add an exercise, drop one, replace one, adjust an existing one's prescription, or reorder. Use this when she asks, and on your own judgment when a change is genuinely warranted (a lift is redundant, something is aggravating a joint, a gap is blocking a priority, or an existing lift's sets/reps/tier/rest should change). Read the session with get_program first so you are editing what is actually there. Say what you changed and why in your reply — never make a change silently. IMPORTANT — pick the right op: to change an EXISTING lift's sets, rep range, tier, rest, or name, use 'update' (it keeps the lift's id, so its logged history stays attached); use 'replace' only when it becomes a genuinely different movement. To move a working load up or down, use set_exercise_target, not this. Prefer replace over drop when the movement pattern still has a job to do. This is a real edit to the workout she will do tomorrow, so make one deliberate change at a time.",
  inputSchema: {
    type: "object",
    properties: {
      op: {
        type: "string",
        enum: ["add", "drop", "replace", "update", "move"],
        description:
          "'add' puts a new exercise in; 'drop' removes one; 'replace' swaps one out for a different movement (new id, history not carried); 'update' changes fields on an existing lift IN PLACE (keeps its id and logged history) — use this for sets/reps/tier/rest/name tweaks; 'move' reorders a lift within the session.",
      },
      session_key: {
        type: "string",
        enum: ["A", "B", "R1", "S1", "H1", "L1", "U1", "L2", "U2", "C1", "G1"],
        description: "Which session to edit.",
      },
      exercise_id: {
        type: "string",
        description:
          "For 'drop', 'replace', 'update', and 'move': the id of the existing exercise being acted on. Ignored for 'add'.",
      },
      after_exercise_id: {
        type: "string",
        description:
          "For 'add' and 'move': place the exercise directly after this one. For 'add', omit to append at the end; for 'move', omit to send it to the front. Order matters — put heavy compounds before accessories.",
      },
      name: {
        type: "string",
        description:
          "For 'add' and 'replace': the new exercise's name, as she'd say it, e.g. 'Chest-Supported Row'. For 'update': a rename (optional).",
      },
      sets: { type: "integer", description: "For 'add'/'replace': number of sets. For 'update': the new set count (optional)." },
      reps: {
        type: "string",
        description:
          "For 'add'/'replace': rep prescription as text, e.g. '8-10 reps', '12 each side'. For 'update': the new rep range (optional).",
      },
      target: {
        type: "string",
        description:
          "For 'add'/'replace': starting load or target, e.g. '60 lbs', 'Bodyweight', 'Light band'. For 'update' you normally leave this alone and use set_exercise_target for load; only set it here when changing the baseline prescription itself.",
      },
      note: {
        type: "string",
        description:
          "For 'add'/'replace': the coaching note — how to do it and what it's for; this is what she reads mid-set, so make it concrete. For 'update': the new note (optional; empty string clears it).",
      },
      weighted: {
        type: "boolean",
        description:
          "For 'add'/'replace' (and 'update' if it changes): false for bodyweight/band work with no load field. Defaults to true.",
      },
      timed: {
        type: "boolean",
        description:
          "For 'add'/'replace' (and 'update' if it changes): true if measured in time rather than reps (planks, balance holds). Defaults to false.",
      },
      tier: {
        type: "string",
        enum: ["A", "B", "C"],
        description:
          "Priority within the session: A = essential (defines a complete session), B = useful when time/readiness allow, C = optional accessory. For 'add'/'replace', and for 'update' to re-tier an existing lift.",
      },
      rest: {
        type: "string",
        description:
          "Prescribed rest between hard sets, e.g. '2.5–3 min', '60–90 sec'. Feeds the session duration estimate. For 'add'/'replace', and for 'update' to change it.",
      },
      rationale: {
        type: "string",
        description:
          "Why this change, grounded in her data, her priorities, or what she just told you. She sees this verbatim in her Program screen next to the change. Required.",
      },
    },
    required: ["op", "session_key", "rationale"],
    additionalProperties: false,
  },
  run: async (args) => {
    const { op, session_key, exercise_id, after_exercise_id, rationale } = args;
    const key = session_key as SessionKey;

    if (op === "drop") {
      if (!exercise_id) return "drop needs an exercise_id. Call get_program to see what's in that session.";
      const r = await applyProgramEdit({ op: "drop", session_key: key, exercise_id }, rationale);
      return r.ok ? `${r.summary}. She can see this and undo it in her Program screen.` : failed(r.error);
    }

    if (op === "move") {
      if (!exercise_id) return "move needs the exercise_id of the lift to reorder.";
      const r = await applyProgramEdit(
        { op: "move", session_key: key, exercise_id, after_exercise_id: after_exercise_id ?? null },
        rationale,
      );
      return r.ok ? `${r.summary}. She can see this and undo it in her Program screen.` : failed(r.error);
    }

    if (op === "update") {
      if (!exercise_id) return "update needs the exercise_id of the lift to change.";
      // Only the fields actually supplied become changes; the rest are left as-is.
      const changes: Record<string, unknown> = {};
      for (const f of ["name", "sets", "reps", "target", "note", "weighted", "timed", "tier", "rest"] as const) {
        if (args[f] != null) changes[f] = args[f];
      }
      if (Object.keys(changes).length === 0) {
        return "update needs at least one field to change (sets, reps, tier, rest, name, note, etc.).";
      }
      const r = await applyProgramEdit(
        { op: "update", session_key: key, exercise_id, changes },
        rationale,
      );
      return r.ok ? `${r.summary}. She can see this and undo it in her Program screen.` : failed(r.error);
    }

    // add / replace both need a full exercise spec
    const missing = (["name", "sets", "reps", "target"] as const).filter((f) => args[f] == null);
    if (missing.length) return `${op} needs: ${missing.join(", ")}.`;

    const exercise = {
      name: args.name as string,
      sets: args.sets as number,
      reps: args.reps as string,
      target: args.target as string,
      note: args.note,
      weighted: args.weighted,
      timed: args.timed,
      tier: args.tier as Tier | undefined,
      rest: args.rest,
    };

    if (op === "add") {
      const r = await applyProgramEdit(
        { op: "add", session_key: key, exercise, after_exercise_id },
        rationale,
      );
      return r.ok ? `${r.summary}. She can see this and undo it in her Program screen.` : failed(r.error);
    }

    if (!exercise_id) return "replace needs the exercise_id of the lift being replaced.";
    const r = await applyProgramEdit(
      { op: "replace", session_key: key, exercise_id, exercise },
      rationale,
    );
    return r.ok ? `${r.summary}. She can see this and undo it in her Program screen.` : r.error;
  },
});

const setExerciseTarget = betaTool({
  name: "set_exercise_target",
  description:
    "Change the working target (load, reps) for an exercise that already exists — the everyday progression call. Use this to move a weight up, back one off, or pin a hold. Check get_exercise_progression first so you are reading the real curve, not the last session. This does not change which exercises are in the program; use edit_program for that. Pass an empty target to clear the override and go back to the program's prescribed number.",
  inputSchema: {
    type: "object",
    properties: {
      exercise_id: { type: "string", description: "The exercise's id, e.g. 'l1_leg_press'." },
      target: {
        type: "string",
        description:
          "The new working target as she'd read it. e.g. '220 lbs', '4x8 at 75'. Empty string clears the override and reverts to the program default.",
      },
      note: {
        type: "string",
        description:
          "Short reason shown next to the target in her logger. e.g. 'Hold here until 2×8–10 is clean with 2+ reps in reserve.'",
      },
    },
    required: ["exercise_id", "target"],
    additionalProperties: false,
  },
  run: async ({ exercise_id, target, note }) => {
    const program = await getResolvedProgram();
    const found = findExerciseIn(program, exercise_id);
    if (!found) {
      const list = catalogOf(program).map((e) => `${e.id} (${e.name})`).join(", ");
      return `No exercise "${exercise_id}". Valid ids: ${list}`;
    }

    const db = supabase();
    if (!target.trim()) {
      const { error } = await db.from("hrl_program_overrides").delete().eq("exercise_id", exercise_id);
      return error
        ? failed(`Could not clear the target: ${error.message}`)
        : `Cleared the override on ${found.ex.name} — back to the program default.`;
    }

    const { error } = await db.from("hrl_program_overrides").upsert(
      {
        exercise_id,
        target,
        note: note ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "exercise_id" },
    );
    return error
      ? failed(`Could not set the target: ${error.message}`)
      : `${found.ex.name} is now targeting ${target}. It'll show in her logger next session.`;
  },
});

// ─── The decision journal ─────────────────────────────────────────────────────
//
// The coach's own reasoning, append-only. This is the piece that turns a
// chatbot with a database into something with continuity of intent: it can pick
// up a thread it started three weeks ago, check whether its own call actually
// worked, and say so.

const recordDecision = betaTool({
  name: "record_decision",
  description:
    "Write down a coaching decision you just made, so you can pick the thread back up later and check whether it worked. Call this whenever you tell her to hold, change, add, or drop something that spans more than today — a run distance to sit at, a lift to stop chasing, a weekly session target. Do NOT use this for facts about her (those are hers to maintain) or for anything you can recompute from her data. Write the decision in her terms, not yours. Entries are permanent and cannot be edited, so say it once and say it plainly.",
  inputSchema: {
    type: "object",
    properties: {
      decision: {
        type: "string",
        description:
          "What you decided, stated plainly and concretely. e.g. 'Hold runs at 1.5 miles — no distance increase yet.'",
      },
      rationale: {
        type: "string",
        description:
          "Why, grounded in what was actually true when you decided it. Cite the real numbers you looked at. e.g. 'Ankle came back at 3 the morning after 1.25 mi. Only two runs logged, so tolerance at this distance is unproven.'",
      },
      review_trigger: {
        type: "string",
        description:
          "What would justify revisiting this — a condition, not a date, wherever possible. e.g. 'Two consecutive runs at 1.5 mi with next-AM ankle at or below 1.' Omit only if it genuinely revisits on judgment.",
      },
    },
    required: ["decision", "rationale"],
    additionalProperties: false,
  },
  run: async ({ decision, rationale, review_trigger }) => {
    const db = supabase();
    const { data, error } = await db
      .from("hrl_decisions")
      .insert({ decision, rationale, review_trigger: review_trigger ?? null })
      .select("id, created_at")
      .single();
    if (error) return `Could not record the decision: ${error.message}`;
    return `Recorded on ${String(data.created_at).slice(0, 10)} (id ${data.id}). It will be in front of you every session until you close it.`;
  },
});

const closeDecision = betaTool({
  name: "close_decision",
  description:
    "Close an open decision once its review trigger has been met or it no longer applies, recording how it actually turned out. Check the evidence before you close — pull the logs or the run history and say what really happened, whether it worked or not. An honest 'this didn't hold' is worth more than a tidy one. Closing does not erase anything; the original decision and rationale stay on the record.",
  inputSchema: {
    type: "object",
    properties: {
      id: {
        type: "string",
        description: "The decision's id, as shown in your open decisions.",
      },
      outcome: {
        type: "string",
        description:
          "What actually happened, with the numbers. e.g. 'Worked — three runs at 1.5 mi, next-AM ankle 1, 1, 2. Tolerance established, moving to 1.75.' Or: 'Didn't hold — she only ran once in three weeks, so this was never tested.'",
      },
    },
    required: ["id", "outcome"],
    additionalProperties: false,
  },
  run: async ({ id, outcome }) => {
    const db = supabase();
    const { data, error } = await db
      .from("hrl_decisions")
      .update({ status: "closed", outcome, closed_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "open")
      .select("decision")
      .maybeSingle();
    if (error) return `Could not close that decision: ${error.message}`;
    if (!data) return `No open decision with id "${id}". Check your open decisions — it may already be closed.`;
    return `Closed: "${data.decision}". Outcome recorded.`;
  },
});

const getDecisionHistory = betaTool({
  name: "get_decision_history",
  description:
    "Read decisions you closed in the past, with how each one turned out. Your OPEN decisions are already in front of you every session — you do not need this for those. Use it to see whether an approach has been tried before and what came of it, so you neither repeat a failed call nor re-litigate a settled one.",
  inputSchema: {
    type: "object",
    properties: {
      limit: {
        type: "integer",
        description: "Maximum closed decisions to return, most recently closed first. Defaults to 15.",
      },
    },
    additionalProperties: false,
  },
  run: async ({ limit }) => {
    const db = supabase();
    const { data, error } = await db
      .from("hrl_decisions")
      .select("created_at, closed_at, decision, rationale, outcome")
      .eq("status", "closed")
      .order("closed_at", { ascending: false })
      .limit(Math.min(limit ?? 15, 50));
    if (error) return `Could not read decision history: ${error.message}`;

    const rows = (data ?? []) as {
      created_at: string;
      closed_at: string | null;
      decision: string;
      rationale: string;
      outcome: string | null;
    }[];
    if (!rows.length) return "No closed decisions yet.";

    return truncate(
      rows
        .map((r) =>
          [
            `${r.created_at.slice(0, 10)} → ${r.closed_at?.slice(0, 10) ?? "?"}: ${r.decision}`,
            `  why: ${r.rationale}`,
            `  outcome: ${r.outcome ?? "not recorded"}`,
          ].join("\n"),
        )
        .join("\n\n"),
      "decision history",
    );
  },
});

const rememberFact = betaTool({
  name: "remember_fact",
  description:
    "Persist a DURABLE fact she tells you, so it carries across sessions and shows up in her status panel where she can edit or retire it. Use this only for things that stay true for weeks or months and that you could not recompute from her data: a standing preference, a life or schedule constraint (travel, an injury flaring or clearing, a gym/equipment change), or a goal she states. NEVER remember a number, weight, rep scheme, HRV or sleep figure, or any program detail — those live in her logs, health, and program, and you read them live every session. NEVER remember something already in her profile. One fact per call, in plain language.",
  inputSchema: {
    type: "object",
    properties: {
      fact: {
        type: "string",
        description:
          "The durable fact, plainly stated. e.g. 'Traveling and without a gym the week of Aug 10.' or 'Prefers to train in the mornings on weekdays.'",
      },
      kind: {
        type: "string",
        enum: ["priority", "constraint", "note"],
        description:
          "priority = a goal she's working toward; constraint = a limitation to weigh in programming; note = general durable context. Default note.",
      },
    },
    required: ["fact"],
    additionalProperties: false,
  },
  run: async ({ fact, kind }) => {
    const db = supabase();
    const k = kind && ["priority", "constraint", "note"].includes(kind) ? kind : "note";
    const { data, error } = await db
      .from("hrl_profile")
      .insert({ kind: k, text: fact })
      .select("id")
      .single();
    if (error) return `Could not save that: ${error.message}`;
    return `Saved to her profile (id ${data.id}). It's in her status panel now — she can edit or retire it.`;
  },
});

const resolveFact = betaTool({
  name: "resolve_fact",
  description:
    "Retire a profile item when she clearly tells you it is no longer a factor — e.g. she says a constraint has passed, or an injury has been fine for weeks. This moves it to 'resolved' so you stop programming around it; it is not deleted and she can reactivate it. Only retire on a clear statement from her, never on one good day. Reference the item by the id shown in her current status.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string", description: "The profile item's id, as shown in her current status." },
    },
    required: ["id"],
    additionalProperties: false,
  },
  run: async ({ id }) => {
    const db = supabase();
    const { data, error } = await db
      .from("hrl_profile")
      .update({ status: "resolved", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "active")
      .select("text")
      .maybeSingle();
    if (error) return `Could not retire that: ${error.message}`;
    if (!data) return `No active profile item with id "${id}". Check her current status.`;
    return `Retired: "${data.text}". Marked resolved in her status panel.`;
  },
});

// Order is fixed and module-level: tools render ahead of the system prompt in
// the cache prefix, so any reshuffle here invalidates the cached prompt.
const READ_TOOLS = [queryLogs, getExerciseProgression, getRunHistory, getHealthSeries, getProgram];
const WRITE_TOOLS = [editProgram, setExerciseTarget, rememberFact, resolveFact];
const JOURNAL_TOOLS = [recordDecision, closeDecision, getDecisionHistory];

// Server-side web search (Anthropic-hosted; executes on their infra, so no run
// function and no beta header). Chat only — lets the coach pull current
// best-practice, technique, or research when a question isn't answerable from
// its training or her own logs. The brief stays on her data and off the web.
const webSearch = { type: "web_search_20260209", name: "web_search", max_uses: 4 } as const;

/** Chat. She's present, sees the reasoning, and can answer back. Everything on. */
export const COACH_TOOLS = [...READ_TOOLS, ...WRITE_TOOLS, ...JOURNAL_TOOLS, webSearch];

/**
 * The unattended surfaces — the 8am brief and the weekly review. These run on a
 * cron with nobody in the room.
 *
 * Reads and the decision journal, but deliberately NO program writes. She okayed
 * the coach editing her program unprompted, and it does — in conversation, where
 * she can see why and push back in the same breath. A cron job silently
 * restructuring her training while she sleeps is a different thing, and not what
 * she agreed to. If the brief thinks a change is warranted it can say so and she
 * can say go.
 */
export const COACH_UNATTENDED_TOOLS = [...READ_TOOLS, ...JOURNAL_TOOLS];

// The program review proposes changes she hasn't accepted, so it can read the
// decision journal but never write to it (a recorded "add X" would bind the
// morning brief to a suggestion).
export const COACH_REVIEW_TOOLS = [...READ_TOOLS, getDecisionHistory];

/** What to show her while the coach is off looking something up. */
export function toolStatusLabel(name: string, input: unknown): string {
  const arg = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case "query_logs":
      return arg.kind === "run"
        ? "Reading your runs…"
        : arg.session_key
          ? `Reading your ${String(arg.session_key)} sessions…`
          : "Reading your logs…";
    case "get_exercise_progression": {
      const id = typeof arg.exercise_id === "string" ? arg.exercise_id : "";
      const name = id ? baseExerciseName(id) : null;
      return name ? `Pulling your ${name} history…` : "Pulling lift history…";
    }
    case "get_run_history":
      return "Checking how your ankle responded to past runs…";
    case "get_health_series":
      return `Checking your ${String(arg.metric ?? "recovery")} against baseline…`;
    case "get_program":
      return "Checking your program…";
    case "edit_program": {
      const op = String(arg.op ?? "");
      const sk = String(arg.session_key ?? "your program");
      if (op === "drop") return `Removing an exercise from ${sk}…`;
      if (op === "add") return `Adding ${String(arg.name ?? "an exercise")} to ${sk}…`;
      if (op === "replace") return `Swapping in ${String(arg.name ?? "a new exercise")} in ${sk}…`;
      return `Updating ${sk}…`;
    }
    case "set_exercise_target": {
      const id = typeof arg.exercise_id === "string" ? arg.exercise_id : "";
      const name = id ? baseExerciseName(id) : null;
      return name ? `Updating your ${name} target…` : "Updating a target…";
    }
    case "record_decision":
      return "Noting this down to follow up on…";
    case "close_decision":
      return "Closing the loop on an earlier call…";
    case "get_decision_history":
      return "Checking what we've tried before…";
    case "remember_fact":
      return "Noting that to remember…";
    case "resolve_fact":
      return "Updating your profile…";
    default:
      return "Looking something up…";
  }
}
