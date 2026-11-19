import { runCoach } from "@/lib/coach-run";
import { budgetAllows } from "@/lib/api-usage";
import { COACH_UNATTENDED_TOOLS } from "@/lib/coach-tools";
import { supabase } from "@/lib/supabase";
import { todayISO } from "@/lib/day";
import { lintVoice, rewriteInVoice } from "@/lib/voice";
import { guardBrief, violationsSummary, type Violation } from "@/lib/brief-guard";

/** Full weekday name for a YYYY-MM-DD date. Anchored at noon UTC so the calendar
 *  day is stable regardless of where the code runs. */
function weekdayName(dateISO: string): string {
  return new Date(`${dateISO}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
}

// The coach's morning brief. One per date (2026-11-18, API spend rules): a
// later readiness check-in no longer writes a second one; the Today card shows
// the check-in itself.
// Shared by GET /api/brief (Today screen) and the daily push sender.
export type BriefInputs = {
  generated_at: string;
  model: string;
  context: string;
  /** What the coach looked up, with what came back (truncated) — so a judge can
   *  verify a claim like "3×12 three sessions running" instead of calling it
   *  invented because it isn't in the summary block. */
  lookups: { name: string; input: unknown; result?: string }[];
  /** What the guard caught on the first draft (empty = clean first time), and
   *  whether a second draft was needed. Kept so the eval harness can see how
   *  often the model needs correcting, per rule. */
  guard?: {
    first_draft_violations: Violation[];
    retried: boolean;
    final_violations: Violation[];
    /** Rules the voice rewrite broke that the draft kept (after any retry). */
    voice_violations?: Violation[];
    voice_retried?: boolean;
    /** The rewrite broke a rule the draft kept twice, so the draft was saved. */
    used_draft?: boolean;
    draft_voice_hits?: string[];
    draft_words?: number;
  };
  /** The coach's own text before the voice rewrite. */
  draft?: string;
};

export async function getOrCreateDailyBrief(forceRefresh = false): Promise<{
  content: string;
  cached: boolean;
  inputs: BriefInputs | null;
}> {
  const db = supabase();
  const today = todayISO();

  const [briefRes, checkinRes] = await Promise.all([
    db.from("hrl_briefs").select("*").eq("brief_date", today).eq("kind", "daily").maybeSingle(),
    db.from("hrl_checkins").select("readiness").eq("date", today).maybeSingle(),
  ]);
  const readiness: string | null = checkinRes.data?.readiness ?? null;

  if (!forceRefresh && briefRes.data) {
    return { content: briefRes.data.content, cached: true, inputs: (briefRes.data.inputs ?? null) as BriefInputs | null };
  }
  if (!(await budgetAllows("essential"))) {
    if (briefRes.data) return { content: briefRes.data.content, cached: true, inputs: (briefRes.data.inputs ?? null) as BriefInputs | null };
    return { content: "The coach is offline until next month: this month's API budget is used up. Your plan for today stands as written.", cached: true, inputs: null };
  }

  const today_weekday = weekdayName(today);

  // Same model, thinking, and tools as the chat coach — it goes and looks before
  // it writes, instead of paraphrasing a digest someone else pre-chewed for it.
  const briefPrompt = `Write my morning brief for today (${today_weekday}). My readiness check-in today: ${readiness ?? "not recorded yet"}.

There is NO fixed weekday schedule. Which workout is next, and whether today is a rest day by the plan's spacing, is already worked out in the NEXT STRENGTH SESSION block: it's the same call my Today screen shows. Lead with that session; never pick a different one. Then go look before you write: what I've actually done lately (Volt logs and Watch workouts), my recovery against my own baseline, and any open decision of yours that's now due. get_program gives you the plan's sessions and rules. Two or three lookups is normal. Do not write this from the summary alone.

TODAY'S OVERNIGHT NUMBERS ARE NOT REAL YET. It is early; Apple Health is still consolidating last night. Sleep in particular often shows as a partial block right now and will be two or three times higher by lunchtime, and same-day HRV and resting HR swing as more samples land. get_health_series marks today's row PROVISIONAL and gives you the settled readings separately — use those. NEVER quote a specific same-day sleep, HRV, or resting-HR figure, and never build the day's call on one; you have said "you slept three hours" off a number that was eight by noon. If you need a recovery read this morning, use my readiness check-in (I logged it myself) and the trend of settled days, and speak in direction ("last night ran short", "HRV's been low this week"), not a number.

If a decision of yours is due or overtaken, close it (close_decision) and let that drive today's line. If today's call is one you'll want to hold me to for more than today, record it (record_decision). The brief must be consistent with your open decisions — you have told me to drop pull-up assist while your own standing decision said to wait for one more clean session. Never contradict one; change it first or honor it.

Then write the brief itself.

LENGTH: 40 words maximum, two sentences maximum. This lands on my lock screen — everything past the first line or two is cut off. Say the useful thing in the fewest words that still carry the specifics.

WHAT THE BRIEF MUST DO — give me information I'd act on, not encouragement:
- LEAD with today's session and the ONE prescription that matters most for it: the primary lift's target LOAD and REPS for THIS session, taken straight from the "NEXT STRENGTH SESSION" block in your context (e.g. "Full Body A: leg press 2×8–10 @ 155–175"). Never a load or rep count from a different session, rep range or earlier plan. If you're not certain of a number, name the session and lift without inventing a weight.
- If your context has a RETURN line, this is her first lift after a break. Open with the gap once, in a few words, by date (e.g. "Last lift Oct 15."), then today's session. Give no load for it: she picks each weight after its warm-up sets. No comeback talk, no "welcome back", no "ease in". This replaces the load-and-reps lead for this session only.
- If YESTERDAY names a workout (a run, a yoga class), you may name it in a few words when it bears on today. Never as praise, never as a tally.
- If the block says the next workout opens later (a rest day by the plan's spacing), say that plainly and when it opens; don't prescribe lifting today.
- THEN, only if there's a real one, add a single concrete cue I'd act on: a lift that's earned a load bump (name it and the new number) or a readiness-driven trim. One, not a list.
- BANNED — motivational filler and empty coaching register. Never "stop short", "don't grind", "stay strong", "trust the process", "keep it clean", "protect the ankle", "show up". If you have nothing specific to add beyond the session and its target, stop there — a short accurate brief beats a padded one.
- BANNED — invented logistics. Never tell me to skip, trim, or reorder exercises "if you run out of time" or cite a session length; you don't know my schedule and the sessions are short by design. Never restate the exercise order — it's on my screen. A trim is only worth saying when my readiness check-in is yellow or red, and then say it's because of readiness ("HRV's been low all week. The first four lifts are a complete day."), not time.
- No recap of numbers I can already see on my own screen.
- If readiness is yellow or red, lead with the concrete change: the core-only version (the first four lifts, optional work dropped), no PRs.
- If you state the progression rule, it is reps LEFT in the tank, never reps done: "5+ clean reps left after the warm-up, go up a little; fewer than 2 left, go down." Never "if you get 5+ reps".
- Outside the RETURN rule above, if there's little or no recent training, don't mention it or refer to logs/data/"blank slate" — just give one concrete line for today.
- Name the actual session (e.g. "Full Body A today", "rest day: B opens tomorrow evening"), never a weekday. Rest days come from the plan's spacing, not the day of the week.

Plain text only. No preamble, no headers, no lists. Return only the brief — nothing about what you looked up. Obey the voice and banned-word rules in your instructions.`;

  let run = await runCoach({ tools: COACH_UNATTENDED_TOOLS, maxTokens: 8000, prompt: briefPrompt, effort: "medium", surface: "brief" });

  // Guard before anything is saved. The prompt says "never"; this is what makes
  // it true. One retry with the violations named — a second miss is stored as-is
  // (with the violations) so the eval harness sees it, rather than looping.
  const first = guardBrief(run.text, run.context, readiness);
  let retried = false;
  // The retry is optional spend: it stops at 70% of the month's budget.
  if (first.length && (await budgetAllows("optional"))) {
    retried = true;
    run = await runCoach({
      tools: COACH_UNATTENDED_TOOLS,
      maxTokens: 8000,
      effort: "medium",
      surface: "brief_retry",
      prompt: `${briefPrompt}

YOUR PREVIOUS DRAFT WAS REJECTED. It read: "${run.text}"
It broke these rules: ${violationsSummary(first)}.
Write it again without those errors. Same brief, same constraints, corrected.`,
    });
  }
  const final = guardBrief(run.text, run.context, readiness);

  // Voice gate: the brief lands on her lock screen, so it's the surface where a
  // single AI-ism is most glaring. Rewrite to coach voice, holding the 40-word cap.
  // The rewrite is a second model, so it gets the same guard: if it breaks a
  // rule the draft kept (a dropped "left", a garbled range), the draft ships.
  const introducedBy = (text: string) =>
    guardBrief(text, run.context, readiness).filter((x) => !final.some((y) => y.rule === x.rule));
  let voiced = await rewriteInVoice(run.text, { maxWords: 40 });
  let introduced = introducedBy(voiced);
  let voiceRetried = false;
  if (introduced.length) {
    // One more rewrite (cheap) before giving up on the voice pass.
    voiceRetried = true;
    voiced = await rewriteInVoice(run.text, { maxWords: 40 });
    introduced = introducedBy(voiced);
  }
  const usedDraft = introduced.length > 0;
  const draftLint = lintVoice(run.text);
  const content = usedDraft ? draftLint.text || run.text : voiced;
  const guard = {
    first_draft_violations: first,
    retried,
    final_violations: final,
    voice_violations: introduced,
    voice_retried: voiceRetried,
    used_draft: usedDraft,
    // What the draft would carry if it ships: banned words lintVoice can't
    // remove, and its length against the 40-word cap.
    ...(usedDraft ? { draft_voice_hits: draftLint.hits, draft_words: run.text.trim().split(/\s+/).length } : {}),
  };
  const inputs: BriefInputs = {
    generated_at: run.generated_at,
    model: run.model,
    context: run.context,
    lookups: run.lookups,
    guard,
    draft: run.text,
  };
  if (content) {
    await db.from("hrl_briefs").upsert(
      {
        brief_date: today,
        kind: "daily",
        readiness,
        content,
        // What it saw, so "why did it say that?" is answerable later.
        inputs,
      },
      { onConflict: "brief_date,kind" },
    );
  }
  return { content, cached: false, inputs };
}
