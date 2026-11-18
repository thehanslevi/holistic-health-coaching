export const meta = {
  name: 'review-coach-plan',
  description: 'Check the coach-written block and 12 days against her logs, the calendar, her sheet and her voice rules; adversarially verify each problem',
  phases: [
    { title: 'Review', detail: 'five independent reviewers, one lens each' },
    { title: 'Verify', detail: 'three skeptics per problem try to refute it' },
  ],
}

const CTX = `You are reviewing a training plan that an AI coach wrote for Hannah, the athlete who owns this app (use she/her; her own project docs do).

THE PLAN: /Users/hrlevinson/Projects/coaching-app/private/week-dry-run-2026-11-18.json. Read the whole file. Fields: "block" (name, aim, startsOn, weeks, lifts[] with byWeek targets and gate, running[] per week, changes[]), "accepted.days" (one entry per date 2026-11-18 to 2026-11-29: discipline, title, purpose = "why today", lifts[] in order with sets/reps/target/why/core/standIn, care[], detail, activity, minutes), "accepted.changes", "note" (the coach's message to her), "check" (the limits the code enforced).

HER DATA: Supabase project id "ioarvwzcdnzxfinfroer". Load the SQL tool with ToolSearch query "select:mcp__7e3cb490-2dbc-4f7b-ba35-c8b1575a4cec__execute_sql" (max_results 1). READ-ONLY: run SELECT statements only. Never INSERT, UPDATE, DELETE or alter anything. Useful tables:
- hrl_logs(id, logged_at date, kind 'session'|'run'|'xtrain', session_key, data jsonb, created_at). Session data: data->'sets' keyed like "u1_bench_s1" / "_w1" for warm-ups ({weight,reps,assistWeight,unit}); data->'exercises' keyed by exercise id ({name,rir,skipped,skipReason}); data->>'stairsNextAm', data->>'symptomsNextAm', data->>'mode'. Run data: look at the keys with SELECT data FROM hrl_logs WHERE kind='run' ORDER BY logged_at DESC LIMIT 3 (fields like distance, run_am_knee, run_am_ankle, pain during).
- hrl_workouts(type, local_date, started_at, duration_s, avg_hr, distance_mi, status, log_id, raw jsonb) = Apple Watch workouts.
- hrl_health(date, resting_hr, hrv, sleep_hours, ...), hrl_profile(kind, text, status), hrl_phases(status='active' row: name, config jsonb with notes and schedule).
The coach's private instructions are in /Users/hrlevinson/Projects/coaching-app/coach-prompt.local.md (you may read it; never quote more than a line of it).

TODAY is Wednesday 2026-11-18. Weeks run Monday to Sunday.

SETTLED BY HER — do not flag these as problems: running is back in as of today (she disagrees it should wait on stairs); nothing about nutrition; ankle work and knee PT belong in the plan; the stair stepper and loaded step-downs stay on hold; overhead pressing is on hold; strength sessions at least 48 hours apart; the plan is a dry run and not in the app yet. Her logs are what she did (her words): the Nov 16 session was an incomplete circuit, and she did NOT leg press that day. The leg-press reps-left answer on that log (1, with no leg-press sets) is a stray value; a plan that treats Nov 16 as an incomplete session with no leg press is right. Her activities, in her words: yoga, dance, rowing, climbing, hiking, walking, swimming, Tabata, CrossFit, and cycling. Her right posterior tibial tendon IS an active issue (her words: related to the left knee and her very flat feet); it is on her sheet now. No heart-rate numbers: she called the 150 ceiling random and far too low, and her zones aren't on record, so effort is set out of 10. She is an athlete: easy aerobic days are real sessions (45 minutes or more), with one full rest day a week. The coach's note to her is in "accepted.note" (and "note"); "last" holds the final submission.

Report only real problems, each with concrete evidence (a query result, a date count, a quote from the plan). An empty list is a fine answer. Do not pad. Severity: high = wrong or unsafe and she would act on it; medium = misleading or a clear quality gap; low = polish.`

const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          where: { type: 'string', description: 'Where in the plan: a date and lift, "block", or "coach note".' },
          quote: { type: 'string', description: 'The exact words from the plan this is about (short).' },
          problem: { type: 'string', description: 'What is wrong, in one or two plain sentences.' },
          evidence: { type: 'string', description: 'What shows it: query results, a date count, a rule, quoted briefly.' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          fix: { type: 'string', description: 'What the plan or the checks should do instead.' },
        },
        required: ['where', 'quote', 'problem', 'evidence', 'severity', 'fix'],
      },
    },
  },
  required: ['findings'],
}

const VERDICT = {
  type: 'object',
  properties: {
    refuted: { type: 'boolean', description: 'true if the problem is not real, overstated, or already settled by her.' },
    reason: { type: 'string', description: 'Why, with the evidence you checked yourself.' },
  },
  required: ['refuted', 'reason'],
}

const LENSES = [
  {
    key: 'facts',
    prompt: `${CTX}

YOUR LENS: FACTS. List every claim the plan makes about her history (in lift reasons, day purposes, block roles and gates, the changes lists, and the coach note), then check each one against her data with SELECT queries. Examples to check, not an exhaustive list: "a 4-mile run in September left your knee at 8/10" / "a 4-mile run in September left the knee at 8/10"; "your runs since September have no next-morning data" / "Recent runs carry no joint data"; the bench "last time reps ran to 12 and form broke"; "Monday's interrupted one"; "48 hours after Monday's A"; "the first loaded leg press of the restart"; any weight she is said to have lifted before. Report each claim that is false, unsupported, or contradicted by another claim in the same plan.`,
  },
  {
    key: 'calendar',
    prompt: `${CTX}

YOUR LENS: CALENDAR AND INTERNAL CONSISTENCY. Lay out the twelve days with weekdays and Monday-to-Sunday weeks (Nov 16-22 is block week 1, Nov 23-29 is week 2; also check her last logged strength session date in hrl_logs). For each day's "why today" line, count the days it refers to and check it is true of the days around it ("two days off the leg press", "three days off B", "Second strength pattern this week", "after the first run and before Sunday's A", "closing a week with two strength days and two runs"). Check the days against the block: each main lift's load on each day vs that week's byWeek target, running sessions per week vs the block's running line, lifts the block says are core vs how the days mark them. Check strength sessions per Mon-Sun week against the active plan's config.schedule.strengthPerWeek and recovery days against one per week. Report every mismatch.`,
  },
  {
    key: 'coaching',
    prompt: `${CTX}

YOUR LENS: COACHING QUALITY AGAINST WHAT SHE ASKED FOR. Her complaints about the app: "very reactive, not proactive"; "doesn't make any suggestions that are non-obvious"; "doesn't have a dynamic way of updating workouts based on what I've logged previously"; "doesn't have any variety in the way of exercises I can log". She wants a coached plan like the Purple Patch triathlon program she paid for: "a rigorous, multi-disciplinary athlete-focused program (built around endurance training and triathlon / ironman readiness)". Check: does the plan build from what she actually does (query hrl_workouts and xtrain logs: the Watch "other" workouts, the Dance she logged on 2026-11-16, yoga, walks, swims, bikes) or does it fill gaps with generic choices; is there real aerobic/endurance structure (zones, durations, a long session) or only short easy runs and yoga; does anything advance in week 2; are stand-ins useful (a stand-in that is the same lift or the same machine is useless; is a leg extension a sensible stand-in for a leg press); is any work duplicated (for example a band TKE as a lift right after a Knee PT circuit that contains a TKE); are session minutes plausible for the work listed (warm-up sets, rest periods in the active plan's notes, the care routines attached); are the run minutes consistent with her actual pace in hrl_logs/hrl_workouts. Report concrete gaps, not general advice.`,
  },
  {
    key: 'safety',
    prompt: `${CTX}

YOUR LENS: SAFETY AND HER SHEET. Read hrl_profile and the active phase's config.notes. Check the run progression (1 run of 2 mi in week 1 up to 2 x 3 mi in week 4) against her recent run history and any next-morning knee/ankle scores in hrl_logs, and against her coach prompt's own rules on run progression and stacking a run next to a demanding lower day. Check that no leg lift's load rises without the stairs answer gate, that the calf raise and hip thrust jumps are reasonable for where she is, that the assisted pull-up and DB bench respect the shoulder notes, and that nothing on hold appears anywhere (including stand-ins and care items). Do not relitigate running being back in. Report only things that would put her at real risk of a flare-up or that break a written rule, with the rule quoted.`,
  },
  {
    key: 'voice',
    prompt: `${CTX}

YOUR LENS: VOICE. Read her copy rules at /Users/hrlevinson/.claude/skills/hrl-voice/SKILL.md first. Then check every sentence she will read: the coach note, the block aim and roles, the changes lists, each day's purpose and detail, and each lift's why. Flag: restating facts she already knows (the rules give "lifting holds your muscle on Wegovy" as a banned example, so watch for anything like "muscle held on the medication"); cheerleading; the words "honest" or "actually"; em-dash contrast constructions; self-evident copy that narrates what the screen already shows; oracular fragments; filler reasons that teach nothing; addressing her by name in a way a human coach wouldn't; a note longer than the "three or four sentences" the coach was told to write. Quote each offending phrase exactly.`,
  },
]

const results = await pipeline(
  LENSES,
  (lens) => agent(lens.prompt, { label: `review:${lens.key}`, phase: 'Review', schema: FINDINGS }),
  (review, lens) => {
    const found = (review && review.findings) || []
    log(`${lens.key}: ${found.length} problem(s) to verify`)
    return parallel(
      found.map((f, i) => () =>
        parallel(
          [
            'Check the evidence yourself with your own queries or by re-reading the plan file. Is the claim of a problem factually right?',
            'Is this already settled by her (see SETTLED BY HER), a matter of taste, or overstated? Would a careful human coach agree it is a real problem worth fixing?',
            'Re-read the exact plan text in context. Did the reviewer misread it, miscount days, or confuse weeks?',
          ].map((angle, k) => () =>
            agent(
              `${CTX}

A reviewer reported this problem with the plan. Your job is to try to REFUTE it. ${angle} Default to refuted=true if you cannot confirm it yourself.

WHERE: ${f.where}
QUOTE: ${f.quote}
PROBLEM: ${f.problem}
EVIDENCE GIVEN: ${f.evidence}`,
              { label: `verify:${lens.key}:${i + 1}:${k + 1}`, phase: 'Verify', schema: VERDICT },
            ),
          ),
        ).then((votes) => {
          const v = votes.filter(Boolean)
          const upheld = v.filter((x) => !x.refuted).length
          return { lens: lens.key, ...f, upheld, of: v.length, survives: upheld >= 2, verdicts: v.map((x) => ({ refuted: x.refuted, reason: x.reason })) }
        }),
      ),
    )
  },
)

const all = results.filter(Boolean).flat().filter(Boolean)
const confirmed = all.filter((f) => f.survives)
const dropped = all.filter((f) => !f.survives)
log(`${confirmed.length} confirmed, ${dropped.length} refuted`)
return {
  confirmed,
  dropped: dropped.map((f) => ({ lens: f.lens, where: f.where, problem: f.problem, upheld: f.upheld, of: f.of, why: f.verdicts.map((v) => v.reason).join(' | ') })),
}
