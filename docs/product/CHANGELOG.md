# Volt — product changelog

What changed, why, and how it was checked. Newest first. Strategy and design
decisions live in [decisions.md](decisions.md).

## 2026-12-20 · v7.7 — Her Spear exercises: band turn-in, heel raises, hip lifts (LIVE 12-21)

Hannah, Dec 20: "1. Add: right-side band exercise, foot turned in then let out
slowly over 5 seconds, 3 × 15, once or twice a day. 2. Change heel raises: keep
3 × 12, up on both feet and down on the right over 3 to 5 seconds, on flat
floor. 3. Add: side-lying hip lifts, both sides, 3 × 10, three days a week.
4. Keep: every other Spear exercise as it is."

**Changed:**
1. **Her Spear list** (`PT_CIRCUIT` in `src/lib/program.ts`, the logger's "PT
   circuit"): the heel raise now goes down on the right; the band turn-in and
   the hip lifts are added, with how often; the hamstring sweep, both
   clamshells and the left resisted TKE are unchanged.
2. **Today's Daily PT checklist** lists her Spear exercises under the daily
   eight, tickable, in a section she named "PT" (Dec 21). They don't count toward the eight, since some are a few
   days a week.
3. **Holds:** "Calf raises" now holds raises up on one leg or loaded, not her
   heel raises up on both feet; "Resisted ankle inversion" still holds the
   gym's banded inversion, and its reason names her band turn-in as hers. Both
   still wait on the ankle assessment for everything else.
4. **The coach's care shelf** carries the three, with how often.

**Claude's calls:** the names "Banded Foot Turn-In — Right", "Heel Raises —
Down on the Right" and "Side-Lying Hip Lifts" (the doses, how often and how are
hers); showing the Spear list on Today, outside the daily count. Her Dec 10
"Right ankle" text on Today is unchanged.

**Checked:** 253 tests, typecheck, lint on the changed files (the logger's four
older errors are unchanged); the card rendered locally. No model calls.

## 2026-12-10 · v7.6 — The week stops counting against her; walks count (LIVE 12-10)

Hannah, Dec 10, on Today's week card: "it's discouraged when it has workouts
crossed out and just says 'missed' a lot if my schedule gets thrown off, and
also that it says 'moved 1 of 7 days' (which is also inaccurate, for example if
I walk 5-8 miles but don't "log" a formal workout several days of the week)".
Her Apple Health record agreed: 10,000–18,600 steps on six of the last seven
days, one logged or Watch workout.

**Changed:**
1. **Week card:** no red, no strike-through, no "missed". A session whose day
   passed stays as a quiet outline. Under each day, that day's steps ("14k").
   "Strength 0/3" is gone; two lines instead: Done (only what's done) and Ahead
   (from today on).
2. **Days moved · last 7** counts a day with 7,000+ steps as moved, as well as
   logs and Watch workouts. A day with no step count isn't counted.
3. **The run tile** shows steps a day over the last 7 settled days while
   running is on hold.
4. **The plan's week list** shows a passed session in grey, not red and
   crossed out; today's card no longer says "Missed"; a rewrite after one says
   "after the week shifted".
5. **The coach** is told the same days-moved count, walks included.

**Claude's calls:** the 7,000-step line (the 2025 Lancet Public Health
step-count meta-analysis put most of the gains near 7,000 a day), the "Done"
and "Ahead" lines, the run tile's swap to steps, "after the week shifted".

**Checked:** 252 tests, typecheck, lint on the changed files. No model calls.

## 2026-12-10 · v7.5 — Her PT plan: a daily routine on Today, PT-led workouts (LIVE 12-10)

Hannah, Dec 10: "Want you to review all the related projects I have and update
the coaching app to reflect all of my most recent priorities. Also, need to
reincorporate PT and focused muscoloskeletal exercises such as the below", with
her PT plan: a daily routine (10–15 min), gym additions (2–3 times a week),
when to load the right ankle, and how it fits her week. Her December, from her
Daily practice page: the gym 3 times a week (a short swim, lifting, sauna),
stretch or yoga daily, dance once a week, Sundays off, away about Dec 24 to
Jan 3, protect bedtime in January.

**Changed:**
1. **Daily PT checklist on Today**, every day, in her plan's words and order:
   left knee, right foot, both shoulders, 0/8 done. Cues and the right
   ankle's stages (start now, add cautiously, hold until assessed) open on
   request; the optional inward-press isometric can be ticked but isn't one of
   the 8. Ticks are kept by date in `hrl_recovery.care` (migration 0013) and on
   the phone until saved; no ticks is no value, not an empty list. The coach's
   context shows the day's count.
2. **Gym additions lead every workout.** Session P1 (PT Strength) holds them:
   left single-leg knee extension 3 × 8–12, left single-leg leg press 2–3 × 8–10,
   seated hamstring curl, hip-abduction machine, seated row, side-lying
   external rotation, supine serratus punches. The four rotating workouts open
   with the same block as their core (the warm-up first), then an optional
   press, hip lift and trunk lift; 45 minutes. Never-logged lifts start light
   (serratus: no weight). P1 is also on the Train tab as "PT".
3. **Holds** live in `src/lib/holds.ts`: running, jumping, the stair stepper,
   standing or loaded calf raises and resisted inversion until the right ankle
   is assessed (January 2027); step-downs; overhead pressing. Single-leg
   pressing came off (the left leg presses alone now). The plan checks, the
   care shelf, Sunday's copy-forward (held sessions and care aren't copied),
   the logger (a held lift in an older template is left out and named), the
   run screen's durability list and the "A run" chip all read it. A run she
   does anyway still logs from Today.
4. **Coach text follows the hold**: plan prompts, the program summary and the
   fallback rules no longer say running is back in; the block designer is told
   to write "None" for running each week. The joint-issues rule says a
   posterior tibial tendon problem is not confirmed.
5. **The care shelf** leads with the daily routine; the knee, ankle and
   shoulder routines carry its items; the run warm-up and cool-down are off
   while running is held.
6. The 45-minute floor for easy sessions applies to an aerobic session alone
   on its day, so a short swim with lifting passes.

**Claude's calls:** overhead pulling (pulldown, pull-up) out of the rotation,
from "below the painful overhead range"; the abduction-only machine
(`c1_hip_abd`) for her plan's hip-abduction machine; the leg press planned at
2 sets (the logger's add-set button gives the third); rests and the optional
lifts after the PT block; the card's labels ("Cues", "Right ankle", "Not saved
to the app yet. Kept on this phone."). "Reset" is from her checklist.

**Migration 0013 applied** Dec 10 at her go ("Yes, add the column"):
`hrl_recovery.care` exists, so ticks save.

**The next block, hand-drafted (her pick, Dec 10: "draft option b").** No
model. `src/lib/pt-block.ts` builds it and `scripts/draft-pt-block.ts` checks
it against her record with the coach's own block and week checks, then writes
`private/pt-block-2026-12-14.json` for `scripts/save-plan.ts`. "Left quad,
right foot, shoulders", 3 weeks from Dec 14 (to Jan 3): the left single-leg
knee extension and leg press found light in week 1, held in week 2, one step up
in week 3 if every set reached the top of the range with control and the knee
felt reliable; the leg curl and seated row held where her record has them (60
lb; 75 lb, a step under her September 85 after three months away); running
"None" each week. Dec 14–20: gym Mon/Wed/Fri with a 15-minute swim after,
optional pain-free stationary bike Tue (45 min), comfortable mobility Thu
(30 min), dance night Sat (her calendar, 60 min), rest Sun. Weeks 2 and 3 say
what travel allows from Dec 24; Sunday's copy-forward writes their days. Her
words: the lift objectives, the progression rule, the weekly fit, "Gentle daily
routine or recovery day". Claude's: the name, aim, minutes, effort numbers,
Wednesday's gym visit (her calendar shows Mon 14 and Fri 18), and the note.
Unit tests check both pass on her record as read Dec 10. On her live record the
rotation picks D (Mon), A (Wed), B (Fri), since her last workout was C.

The plan check's set cap now counts her PT plan's doses (P1) and the rotating
workouts' slots, not only the A/B sequence: the knee extension's 3 sets were
refused as "more than her plan's 2".

**Done Dec 10, from Claude's session at her word ("Then I'll do it from
here" after "that's not simple"), no model:**
- Deployed to production (holistic-health-coaching.vercel.app).
- `scripts/apply-pt-plan.ts --write`: her plan's week (no runs, one pain-free
  ride or dance, 2–3 short swims, Sunday rest, 4–7 h, Mon/Wed/Fri, 30–45 min)
  and notes; her profile's knee, ankle and weekly lines plus a shoulder line
  and her December; Dec 11–13 as one change with "put it back" (Friday's run
  becomes her 7:30 park walk, Saturday's Full Body C is rebuilt around the PT
  lifts, Sunday is rest). The numbers are Claude's draft from her PT plan and
  December. Backup in `private/`.
- `scripts/draft-pt-block.ts`, then `scripts/save-plan.ts --write`: the block
  and Dec 14–20 are stored.

**Still open:** her private coach prompt (COACH_SYSTEM_PROMPT, a sensitive
Vercel variable) isn't in the repo; anything in it about running being back in
now disagrees with the plan.

**Checked:** 251 tests, typecheck, and lint on the new code. No model calls.

## 2026-11-23 · v7.4 — Four strength workouts that rotate, no model (LIVE 11-23)

Hannah, Nov 23: "I still want to have more than two options of strength
circuits to pull from. How the hell is this app better than paying a trainer
if it can't come up with anything new or adaptive?" Which lifts to keep: "I
don't care and that's not something I feel qualified to decide." Claude decided.

**The decision (Claude's):** four full-body workouts, A to D in turn. Every one
has the warm-up, the left-knee band work and the bilateral leg press (the knee
rebuild and its stairs gate run through it). Every other job (hinge, push, row,
pull, calf and arch, trunk) is filled by a different lift from her own library
in each workout. Picks shift every two weeks of the block; a lift that stalls
(same top set three sessions running, the last in the past six weeks) hands its
place to the next lift in its job and says so. Nothing on hold in her sheet
goes in (stair stepper, step-downs, single-leg pressing, overhead pressing).
Leg extensions, lunges and split squats stay out of the pools for the knee.
Loads: the block's target for the week, else the plan's last target, else her
last load (a step lighter after six weeks away); never-logged lifts start easy.

**Changed:**
1. `src/lib/workouts.ts` builds the workouts (pure, tested);
   `src/lib/workouts-store.ts` feeds it her library and record.
2. The plan's order runs A → B → C → D from the last workout she did, read from
   the workout's name (the log's key says A for C and D). Sunday's copy-forward
   builds next week's strength days fresh in the same order.
3. "Or do something else" on Today offers all four workouts as they'd be today;
   picking one opens the logger on its lifts and the save is matched to the
   plan afterwards. The logger's badge shows the workout's letter.
4. Her plan this week (her ask): Mon A → C, Wed B → D, Sat A rebuilt as the new
   A, as one change with "put it back" (`scripts/apply-workouts.ts --write`).

**Checked:** 241 tests; Today, the week strip, the chips and the logger in the
browser at phone width; no extra plan changes from loading the app. No model
calls. Note: the coach's own rewrites still write A and B; the order step turns
them into the rotation.

## 2026-11-23 · v7.3 — The plan follows what she does, with or without the model (LIVE 11-23, with v7.4)

Hannah, Monday Nov 23: Today said Full Body B the day after she did B; the
week card said she had no aerobic work; "why does this app seem to become
worse and worse the more work I put into it?" What the record showed: her
Friday B was saved as Wednesday's (a workout begun Wednesday and finished
Friday kept its first date); the plan could only adjust by calling the model,
and all three tries since Friday failed on the API cap, so it stayed as
written Wednesday; and the old rotation card ("NEXT: Full Body A", counting
only what was done) sat under the plan, contradicting it.

**Her record (her OK):** the B log moved from Nov 18 to Nov 20 and linked to
that day's 50-minute Watch strength workout (5:00–5:50 pm, saved 5:48 pm).

**Changed:**
1. The logger asks which day a resumed workout belongs to when it was begun on
   an earlier day. A planned session started on another day logs on the day
   it's done.
2. No model needed for the plan to follow her: the next strength session is the
   other workout from her last one (red pen: "You did B on Friday, so A comes
   next."; a put-back sticks); a planned session done on another day of the
   same week counts (strength: the same workout); a late log turns "missed"
   into done; Watch workouts with no log count. Runs on every plan read, after
   each save and in the morning run. Sunday: when the coach can't write next
   week, this week is copied forward at the block's targets.
3. Today: the old rotation week card and "Alternate A → B" are gone when a plan
   exists; the plan's week shows each day's sessions, done or missed, anything
   done that wasn't planned, and counts by kind (aerobic included).
4. Any workout, any day: "Or do something else" under today's sessions lists
   the week's other sessions, either gym workout, a run or another activity.
   Whatever she logs is matched to the plan afterwards.

**Applied to her plan (no model):** Monday became A, Wednesday B, Saturday A.

**Checks:** build clean; 233 tests pass (new: her week's reorder, a put-back
sticking, matching across days). In the browser on her real data: Today shows
Full Body A with the reason, the week strip and the any-workout row; a resumed
draft dated Friday asked "Which day is it for?" and Today moved it; no writes
from the test tab. Not checked on her phone.

## 2026-11-18 · v7.2 — No morning brief; the cheapest model for each job (LIVE)

**Deployed** with v7.1 on her go (hrl-mkcvca8sv), budget $3 a month
(`API_MONTHLY_BUDGET_USD` on Vercel production and the code default). Checked
live: `/api/brief`, `/api/eval` and `/api/usage` return 404; the plan is
served; Today has no brief card and reads "Your plan starts Thursday".

Hannah: "Get rid of coach's morning brief - that's absurd cost and it's not
worth it because it still is a shit feature. cheapest model possible for
everything that will still be effective."

- **Brief removed:** the Today card, `/api/brief`, the brief writer, the
  "why did it say that" panel, the brief judge and its cron. The 8 am push
  names today's sessions from the plan (no model call); with a plan, it never
  falls back to the old rotation. The push card reads "Morning plan".
- **Models:** Haiku 5.5 ($0.10 / $0.50 per million tokens) for plan rewrites,
  next week's days, the weekly review and the voice rewrite; Sonnet 5.5
  ($2 / $10) for designing a block, chat and the program review. Opus is no
  longer used anywhere. The voice rewrite runs at low effort with room for
  Haiku 5.5's thinking.
- **Checks:** build clean, 229 tests pass, no new lint errors. In the browser:
  Today has no brief card and makes no brief call; the push dry run reads
  "Open Volt to see today's plan" on a day the plan has nothing. Not checked:
  Haiku's rewrites against the plan check (the key is capped until Dec 1).
  If Haiku can't pass the check, rewrites move to Sonnet 5.5.

## 2026-11-18 · v7.1 — API spend: every call recorded, a monthly budget, far fewer tokens (LIVE)

Hannah, after the key's monthly cap was reached: "why did it spend so much",
then "record it and set rules that minimize API calls and token usage much
more significantly". The cap went on Nov 18's plan-writing dry runs (about
ten Opus runs at high effort, about three hours of output, two of them stuck
on a plan that couldn't pass); daily use was small.

**Recorded:** every call writes its tokens and list-price cost to
`hrl_api_usage` (migration 0012): coach runs, chat, the brief judge, the voice
gate, dry runs. `scripts/api-usage.ts` prints the month by surface, free. Not
shown in the app: a spend line on the Coach screen was built and taken out the
same night ("I don't want that on display in the app").

**Budget:** `API_MONTHLY_BUDGET_USD` (default $20). Optional calls (rewrites,
next week, the brief's retry, reviews, dry runs) stop at 70%; the brief and
chat stop at 100% and say the coach is offline.

**Fewer tokens per call:** her context block and the conversation are now
cached inside a run (turns after the first read them at a tenth of the
price); effort medium for the brief, reviews, rewrites and dry runs; rewrites
have no lookup tools (one or two turns, not up to eight), with what she
logged written into the prompt.

**Fewer calls:** one brief a day (no second on a readiness change); the
judge weekly, no regeneration; no rewrite for a session done as planned, at
most one after-save rewrite a day, and a missed easy session is marked, not
rewritten around; dry runs need `--spend`, run one at a time, stop at 70%,
and print their cost.

**Rules for every session:** AGENTS.md "API spend rules".

**Checks:** 229 tests pass (new: cost math); typecheck and lint clean; the
dry run refuses without `--spend`.
Not checked: a real recorded call (the key is capped until Dec 1).

## 2026-11-18 · v7.0 — The coached plan in the app, direction A "the sheet" (LIVE)

Three directions were shown as rendered mocks (A the sheet, B the board, C
the call); Hannah picked A. Design and what's built: [plan-in-app.md](plan-in-app.md).

**Found first:** no plan could match her week. Her week is 9–10 sessions over
six training days, and the plan held one session per date, so the week check
added last session could never pass. Plan seven, written to that check, never
finished: last session's run of it was sent back for an hour, then stopped on
the API key's usage limit without writing anything. A second copy I started,
not knowing that run was still going, ran 37 minutes before I stopped it.

**Changed:**
- A date holds up to two sessions; rest stays alone; never two runs or two
  strength sessions on a day. The check counts sessions by what they are.
- Her answers on four activities (decisions.md) went into her week's settings
  as `countsAs`, saved through the plan editor's path (an undoable change on
  her plan): a climb or a CrossFit class counts as a strength session and
  keeps its spacing; dance takes a ride's or a swim's place; Tabata sits on
  top of the week, off run and strength days, out of her hours. `diffPlan`
  now reports changes to the week settings.
- Plan eight, written to the new format, was accepted in 15 minutes, just
  before the key's limit. Its full week (Nov 23–29) is 3 strength, 3 runs,
  2 rides (one 90 min), a swim and a rest day, 7.3 hours, with doubles on
  Tuesday, Friday and Sunday. Stored as the plan: block "Legs loaded, running
  back" (from Nov 16, 4 weeks), 14 sessions Nov 19–29
  (`private/week-dry-run-2026-11-19.json`, copy `.v8.json`). Two of its
  reasons assume a Wednesday B that isn't logged; this morning's brief still
  said "Full Body B tonight" from the old rotation.
- The app: three tables, Today's sheet, Train's week sheet, the red pen with
  "put it back", the logger on the planned lifts, rewrites after each saved
  log and each miss, and next week written on Sundays.

**Checks:** 226 tests pass (new: doubles, her four answers, a rewrite's
reasons, how a rewrite compares with the plan, the red pen, the planned
workout in the logger). Typecheck clean; lint shows no new errors.
In the browser pane, with writes blocked except one "put it back": Today
without a plan is unchanged; with plan eight, Today shows Saturday's A (lifts
in order, core marks, reasons, Start) and "Your plan starts Thursday" today;
Train shows the week, the lifts by week and the coach's note; Start opened
the logger on the planned lifts (8, 7 core, the planned targets, stand-ins
as alternatives). A hand-made change, labeled in the record as Claude's test
and not hers, showed in red pen on Thursday, and "Put it back" restored the
original (checked in the database). No real coach rewrite was run: the key
is capped.

**Deployed** 2026-11-18 evening with v6.16, on her go (hrl-j5vhrxg6f). Checked
live: the plan API serves plan eight, Today reads "Week 1 of 4 · Your plan
starts Thursday", and the morning and weekly routes refuse a caller without
the cron secret.

**Open (next session):**
1. The app's Anthropic key hit its usage limit (back Dec 1, 00:00 UTC, or
   when she raises it in the Anthropic console). Until then the live coach
   is offline (brief, chat, reviews), and every rewrite would fail; the
   screens say so. The rewrite path has never run with the coach: test it
   first once the key works.
3. The morning brief and the week card's NEXT still speak of the old
   rotation; they should read the plan.
4. A new block when this one ends (Dec 13) needs the long run; by hand
   until there's a job for it.
5. Moving or skipping a planned session from the app; the 7 am push naming
   today's sessions; editing a log unlinking it.
6. Her heart-rate zones; whether to loosen the kept knee rules; PlansView
   editing her week's settings.

## 2026-11-18 · Coached plan: the week writer (DRY RUN, not in the app)

Hannah: "I still don't think Volt is a very good app." Reactive, obvious, not
dynamic, no variety. After three rounds of mocks she chose a coached plan
(her sheet → the block → each day), with an exercise library underneath.
Decisions are in [decisions.md](decisions.md) (2026-11-18).

**What exists (all committed; nothing in the app reads it yet):**
- `src/lib/library.ts`: every lift on record or in any plan, with last set,
  date, heaviest, last effort answer (only on lifts with sets that day),
  assistance range.
- `src/lib/activities.ts`: 44 activities (the logger's 9 plus more; hers
  marked) and a care shelf (26 items, 4 routines: run warm-up, run
  cool-down, knee PT circuit, ankle routine).
- `src/lib/training-history.ts`: every run (pace, avg HR, next-morning
  scores) and other activity from logs and the Watch, for the coach.
- `src/lib/week-plan.ts`: block and day types, `checkBlock` / `checkWeek`,
  tool schemas, the coach's instructions. Checks: her holds, 48h spacing,
  her week (`config.week`), stairs gate on leg loads, one step at a time and
  two sessions at a load, effort answers (reps past the range don't cut a
  load), more assistance after 6+ weeks away, set counts as written, run
  length gated by the last run's knee and ankle, effort out of 10 and no
  heart-rate ceilings, easy sessions 45+ min, one rest day, stand-ins a
  different movement, no drill twice with the care routine, her voice rules,
  no nutrition, a note of four sentences at most.
- `src/lib/week-writer.ts`: runs the coach (same model and read tools) with
  `submit_block` and `submit_week`; anything the check rejects goes straight
  back in the same run. Streams (64k per turn) and nudges if it stops early.
- `scripts/week-dry-run.ts <from> <to>`: writes a plan to
  `private/week-dry-run-<from>.json` (gitignored). Saves nothing to the
  database. Drafts v2–v6 kept beside it; plan seven (her week) was running
  when the session ended.
- `scripts/review-coach-plan.workflow.js`: the five-lens review (facts,
  calendar, coaching, safety, voice; three skeptics per problem). Each run is
  about 100–130 agents. Run it only when she asks.

**Data changed today (her words or her OK):** profile: knee constraint says
running is back in; tendon constraint added; restart priority replaced by her
week. Active plan: notes[0] and [7] updated, strength 2 → 3, `week` added.
Nov 16 log: stray leg-press effort answer deleted.

**Reviews:** plans 1–4 each went through the review: 33, 27 and 23 confirmed
problems (plans 2–4); each round's findings became checks above. Plans 5–6
were checked only by the rules.

**Open (next session):**
1. Plan seven was NOT written: the run failed with "You have reached your
   specified API usage limits. You will regain access on 2026-12-01 at 00:00
   UTC." The app's Anthropic key is capped, so the coach (morning brief,
   chat, reviews) is offline in the live app too until Hannah raises the
   limit in the Anthropic console or Dec 1. (Later the same evening: plan
   eight, written to the new format, finished before the limit and is
   stored as the plan. See v7.0 above.)
2. Dance, climbing, Tabata and CrossFit are still never placed; ask her how
   they fit her week.
3. Put the plan in the app: store the block and days, show them on Today and
   Train, open the logger on the day's lifts, rewrite the rest of the week
   after each session or miss. Show 2–3 rendered directions first.
4. Her heart-rate zones (max HR or threshold, from Purple Patch or a test).
5. Whether to loosen the kept knee rules.
6. Deploy v6.16 (logger: add a lift, greyed hints) on her go.
7. PlansView can't edit `config.week` yet.

## 2026-11-18 · v6.16 — Logger: add any lift; weights are yours to type (LIVE, with v7.0)

Hannah: "I don't like that the lifts only have pre-existing weight ranges and
I can't input anything manually; what if I lift something that's not in the
options displayed on the screen?" She picked "A with B's hint" from three
mocked directions.

- **Add a lift (src/components/train/SessionLogger.tsx):** "+ Add a lift" on
  every exercise screen and on the finish screen. Search her library (every
  lift on record or in any plan, with its last set and date) or name a new
  one. A library lift keeps its id, so its history and last numbers come with
  it; a new one gets an `x_` id. Today only; the plan is untouched. Shown as
  "Added · not in the plan · today only" with remove.
- **Weights are hers to type:** the numbers the app suggests (the plan, last
  time's load) now sit greyed in empty boxes instead of filling them. Typing
  replaces them; +/- start from them; ticking a set she didn't type into takes
  them. Side, hold and band still fill as before.
- **Records:** an added lift saves with `added: true`, after the plan's lifts.
  History, the CSV and the coach's text show it; the coach reads "added by
  her, not in the plan".
- **Checks:** 208 tests pass (new: an added lift in history, coach text and
  export). Tried in the browser pane with every write to the API blocked:
  greyed hints (DB bench 25, pulldown 70, leg curl 55, hip thrust 60), a tick
  taking the hint, leg extension added with its Sep 8 numbers, a new "Goblet
  squat". No log written (checked in the database); test draft cleared.

## 2026-11-17 · v6.15 — Save: time limit, one retry, no duplicate; voice reads spelled-out numbers (LIVE)

Hannah: her Full Body A on Nov 16 "seemed to be stuck in the logging
process / screen for a long time"; the label was "Saving…". Then "Deploy it".

- **What the records show:** the log saved once, at 7:17:03 pm ET; the
  database took 41 ms; no errors, no duplicate. Vercel's request logs for that
  night were already gone (this plan keeps about an hour), so what stalled
  between the phone and the server is not known.
- **Cause in the app:** the save was one request with no time limit and no
  retry, so a stalled phone connection left the button on "Saving…".
- **Save now (src/lib/save-log.ts):** 10 seconds for the first try, 15 for a
  second; the session button reads "Trying again…" during the second. If
  both fail: "That didn't save. What you entered is still here. Try again."
  (Claude's wording.) Run and cross-training saves use the same code.
- **No duplicates:** each save carries a clientId, kept in the session draft.
  POST /api/logs returns the row it already has for that id instead of
  inserting another. Two tries arriving in the same instant could still both
  insert; the phone only sends the second after giving up on the first.
- **Voice (src/lib/set-speech.ts):** "Twelve reps at sixty-five" fills the set
  like "12 reps at 65". The transcriber returned the spelled-out form in a
  test against production, and the old parser read digits only.
- **Checked:** 154 tests pass (11 new). In the browser with the save request
  stalled: "Saving…", "Trying again…" at 10 s, the message at 25 s, same
  clientId on both tries, nothing written to the database. Commit 547b10e,
  deployment hrl-hjcccbhwm; the live bundle has the new code. Coach prompt
  unchanged (f2af4e2a19e9). Not yet seen: a save from her phone, or a real
  repeated save reaching the server.
- **Resolved 2026-11-18:** the Nov 16 log is complete. She says it was an
  incomplete circuit and the log is what she did; she didn't leg press. The
  leg-press effort answer on that log (1 rep left, no sets) was stray. With
  her OK it was deleted from the log on 2026-11-18 (only that field; the
  bench answer, sets and everything else unchanged).
- **Changed in the voice rewrite guide (src/lib/voice.ts),** which rewrites
  every coach message and the brief. Two style examples used the right ankle;
  both now use neutral ones (Claude's wording):
  - Plain-language list: "your ankle was sore" became "your legs were sore".
  - "Name the real thing": "Your right ankle was sore both mornings after
    last week's run." became "Leg press goes to 185 next session." The rule
    now ends "the weight, the session" instead of "the weight, the day",
    since the brief can't use weekday names.
- **Not changed:** the Run screen's ankle line (src/components/train/RunHub.tsx)
  is clinical copy and waits on Hannah.
- **Checked:** 143 tests pass; commit 2a4f3c9, deployment hrl-bupe0veft.
  Coach prompt unchanged (f2af4e2a19e9).

## 2026-11-13 · v6.13 — Brief prompt: knee and ankle leftovers removed (LIVE)

Hannah: "Remove them", then "deploy it".

- **Removed from the brief prompt (src/lib/brief.ts):** the instruction to
  look up "how my knee and ankle answered the last thing that loaded them"
  before writing. The other lookups (recent workouts, recovery against
  baseline, open decisions) stay.
- **Kept:** "protect the ankle" stays on the banned-filler list, so the
  brief still can't say it.
- **Checked:** removals only; commit a9991ec, deployment hrl-kvqordx54
  (an identical second build of the same commit, hrl-j7ii9t9ps, went out
  2 minutes earlier). Coach prompt unchanged (f2af4e2a19e9). Not yet seen: a
  brief generated with this prompt (tomorrow's is first).

## 2026-11-13 · v6.12 — Welcome back (quiet) and yesterday, on Today and in the brief (LIVE)

Hannah picked "Welcome back + 7.1" from the [round-two review](experience-review-2026-11-13.md),
then direction C (quiet) from three mocks, and "Welcome back, then A" for the brief.

- **Return:** after 7+ days with no strength session from any source (Volt
  log, Watch-only strength log, Watch strength workout), the next-workout
  card's corner reads "first since Oct 15" in volt (src/lib/return.ts).
- **Yesterday:** a small line under the card's date names yesterday's workout
  ("Yesterday: Yoga 150m"), from the same day-strip data as the week card.
- **Brief:** the coach context gains YESTERDAY and RETURN lines. The brief
  opens with the gap once, by date, and gives no load for the first session
  back (she picks weights after warm-ups). No "welcome back", "ease in" or
  comeback talk; yesterday's workout may be named, never as praise or a tally.
- **No step up on the first session back:** a weight increase or ladder step
  becomes "First lift since Oct 15: same weights, no step up this time."
  Step-downs and holds pass through. Copy is Claude's draft.
- **Checked:** 143 tests pass (3 new); local app and prod show both lines;
  the coach context built locally carries YESTERDAY and RETURN. Commit
  c2370af, deployment hrl-k846oe6nj; coach prompt unchanged (f2af4e2a19e9).
  Not yet seen: a brief generated under the new rules (tomorrow's is first).

## 2026-11-13 · v6.11 — Old profile notes deleted; same topics out of the coach prompt (LIVE)

Hannah: "remove all of those notes", then "All old notes", "Delete them", and
"Draft the removals" for the coach prompt. Data and prompt only; no app code
changed.

- **Profile notes:** 7 of 9 deleted (the pull-up goal, the right-ankle tendon
  note, the post-run ankle protocol, and the 4 already resolved: disc and
  piriformis, 3–4 lifting days, hammer curls, PT circuit graduated). Kept: the
  two Nov 10 notes (left knee/quad stop rule, strength restart). All 9 backed
  up in private/.
- **Coach prompt (10 edits):** removed the pull-up long-term goal, the right-ankle
  voice example, the ankle post-run protocol and its run-check bullet, the
  ankle PT/orthotics line, and the disc/piriformis block. "ankle" became
  "joint(s)" in run status and an output-rules example (Claude's wording).
  Kept: the assisted pull-up logging rule and the logged next-morning ankle
  stiffness field, which the run logger still records.
- **Applied at her go:** Vercel setting updated in place, deployment
  hrl-apzgctnqo; /api/coach/prompt-status reports env, fingerprint
  f2af4e2a19e9, length 30,216, which matches the local file. Previous text
  (82af4fedf96e) backed up in private/.

## 2026-11-13 · v6.10 — Coach prompt: Phase 4, knee and aerobic-base leftovers removed (LIVE)

Hannah, on what v6.9 left behind: "want them all gone." Prompt only; no app
code changed.

- **Removed:** the Phase 4 name and "transition out of rehabilitation"; the
  four-lifts-a-week rotation (L1, U1, L2, U2 + G1) and "1 run progression per
  week", with the pace example built on it; two old voice examples (L2, "all
  four sets"); the 45-minute circuit cap and bike warm-up; the hard-running
  gate "until a substantial aerobic base is established" (the whole sentence,
  so the prompt no longer bars intervals, hills or tempo; her plan still keeps
  running out while stairs feel shaky); the old progression rule (1–2 reps in
  reserve on all sets, double progression, a lift every 3–6 weeks); the old
  structure paragraph (hip thrust, face pulls on upper days, lunges,
  Bulgarians, shoulder accessories); the face-pull note, "U1 or U2", "(Phase
  4)" labels and "the fourth lift".
- **Knee wording made neutral:** "her joints", "next-morning joint response",
  "joint checks", "joint swelling". Ankle-only lines kept.
- **Three pointer lines (Claude's wording):** the current phase, strength
  sessions and spacing, and how a lift progresses all come from her active
  plan in the coach's context.
- **Applied at her go:** Vercel setting updated in place, deployment
  hrl-irfzianl3; /api/coach/prompt-status reports env, fingerprint
  82af4fedf96e, length 31,345, which matches the local file. Previous text
  (bc640364cc0c) backed up in private/.

## 2026-11-12 · v6.9 — Coach prompt: the seven open questions removed; no aerobic target (LIVE)

Hannah, on the seven open coach-prompt questions: "I want to get rid of all of
these." She chose removals only: the passages behind them come out of the live
prompt, with no other plan-fact updates.

- **Coach prompt (private, live):** removed the knee and ankle status lines, the
  Phase 4 statement of what the phase is for (priority order, "aerobic engine",
  the aerobic-base nudge), the aerobic target, the yellow-day "cut a set"
  rule, the cycle-phase prescriptions, the "Session A or C" line, and two old
  examples (runs, assisted pull-ups) with the assisted pull-up step rule.
  Leftovers that pointed at removed text were reworded minimally. Applied at
  her go: Vercel setting updated in place, deployment hrl-owqolszsu;
  /api/coach/prompt-status reports env, fingerprint bc640364cc0c, which
  matches the local file. Previous text backed up in private/.
- **App copy to match (413bb8e):** the coach's daily cycle line describes the
  phase only; the logger's yellow card and the brief's yellow rule use the
  plan's core-only version; a Tier A trim follows a yellow or red check-in;
  get_program's pace example is computed from the plan.
- **No aerobic target (f1e99b9):** her call. The week card's Aerobic row is a
  bare count; the aerobic nudge is gone; get_program tells the coach aerobic
  work is counted with no weekly target.

Checked: 140 tests pass; tsc clean; lint 15. Two independent checks of the
prompt edits and the code; their findings are fixed (a surviving "aerobic
engine" sentence, a bike-commute line cut too far, stale comments, a test that
proved nothing). In the app: Aerobic shows "0", Strength 0/2, Rest 1/1.

Left as is (removals only): the prompt still named Phase 4, the knee and the
aerobic-base gate elsewhere. Removed in v6.10.

## 2026-11-12 · v6.8 — Program review on the current plan (LIVE)

Hannah: the program-review prompts "might be altogether out of date". They
were. The program review last ran Aug 17; it read a code copy of the plan,
ran an older model with no lookups, hardcoded goals and joints from earlier
phases, asked for 3–5 changes in a plan's first weeks, and fed in an analysis
block that said "target ~4-5" and flagged every plan-compliant week as under
the lean-mass threshold. The Progression review card and the Monday proposal
job were switched off and always empty.

Hannah's calls (2026-11-12): no lean-mass flag (the coach judges from her
profile); the review names no joints itself (the plan's rules reach the coach
with the plan); judge against this phase and her long-term goals equally;
remove the Progression review card.

- **Program review rebuilt** on the coach path the weekly review uses: the
  live plan (resolved snapshot and config, every note in full), the plan's
  rules and lift calls from buildCoachCore, read-only lookups (it can read the
  decision journal, never write to it), up to 3 recommendations naming the
  workout (A, B or the home fallback) and core or optional. First two weeks:
  set counts on the current exercises stay as written; swaps and adds are
  fine. A weekday-name guard with one retry; an empty answer retries, then
  shows Retry instead of a blank screen. Cached per day and per plan state
  (plan, last change, name, focus, start date).
- **Retired:** coach-analysis.ts (the stale analysis block and lean-mass
  flag), the Progression review card and screen, the proposal engine
  (progression.ts, /api/program/propose, /api/program/recalibrate and its
  Monday cron, /api/proposals, the Today "earned a change" card), and the
  recalibration drift and "Earned" sections. Monthly recalibration now only
  asks her to re-confirm profile notes older than 45 days.
- **Coach tab context** is now just the summary the tab shows.
- **Weekly review prompt:** the joint read is the next-morning stairs answers
  and symptoms, not running.
- New-phase "Let the coach propose" opens the program review.

Checked: 141 tests pass (13 new for the review); tsc clean; lint 15 (one old
error left with a deleted file). Built by three builders in separate
worktrees, merged; reviewed by 3 reviewers with 2 skeptics per finding; all
six upheld findings fixed (journal writes, blank screen, cache key, the
first-weeks wording, a guard rule that misfired on structural advice, the
recalibration card's singular). In the app: Train has no Progression card;
the program review ran on her data in about two minutes and gave three
labelled recommendations; Progress shows the profile-only recalibration
card.

**Status: live since 2026-11-12** (deployment hrl-mw8urvwbj, at Hannah's go).
Checked on production: the app, /api/recalibration and /api/coach/context
answer 200; /api/proposals is gone (404). The Monday recalibrate cron left
with vercel.json. The review rebuilds on first open (cached rows from before
carry no plan state, so they never match).

## 2026-11-12 · v6.7 — The week card names each day (LIVE)

Hannah: Today said she'd moved a day, but This week showed it in no row. The
day was Wednesday's two Watch Yoga classes. Yoga counts as a day moved and
toward neither Strength nor Aerobic (their average heart rate, 86–116, is
well under easy aerobic work), and the card had no place for anything else.
She picked direction C of three mocked up: a day strip.

- **Day strip on This week.** Seven boxes, Mon–Sun, above the rows: a filled
  S for a lift, a filled A for aerobic work (runs included), "S A" for both,
  and the first letter of anything else in outline (Y for yoga; "Sa" for a
  sauna, so it can't pass for Strength). Each moved day gets a line:
  "Wed · Yoga 20m + 35m". Built by the same rules as the counts, so a day
  that adds to a row shows its mark. The rows count sessions and the strip
  counts days: two walks in a day are Aerobic 2 and one A.
- **Today's tile** says "Day moved" for 1.
- **Coach's week review** on Progress no longer says "Nothing logged this
  week yet" when the Watch recorded something.
- **Share this week** lists Watch workouts with the logs, in date order.
- **Copy coach summary** no longer prints "Nothing logged." above a list of
  Watch workouts, and the Watch list and floor use the same dedupe as
  History.
- **See all weeks** caps Rest at 1 like the card.
- **NEXT nudge** says "Room for an easy aerobic day" until there's been one.
- **Watch lifts count once a day toward the floor** on every surface
  (decisions.md); two same-day Watch lifts read 2 on the floor before.
- **Coach context** tags each Watch workout with how the card counted it
  ("counts as Aerobic", "a day moved, not Strength or Aerobic").
- **Imported workouts keep their names.** A Health Auto Export import's
  original name (Pilates, Cross Training) is used when there's no Watch name.

Checked: 127 tests pass (strip, glyphs, dedupe, floor once a day, imported
names, nudge wording); tsc clean; lint at the 16 existing errors. Reviewed by
3 reviewers with 2 skeptics per finding, then a checker tried to break the
fixes; every upheld finding is fixed. In the app at phone width: this week
shows Wed and Thu as outlined Y with "Yoga 20m + 35m" and "Yoga 150m"; the
week of Aug 3–9 shows S, A, "S A" (lift and run) and "Sa" (sauna) with
Strength 2/2, Aerobic 2/3.

**Status: live since 2026-11-12** (deployment hrl-8y8t4foru, commit 1d11791,
at Hannah's go). Checked on production: the app loads, /api/workouts returns
this week's three Yoga sessions with names, and the live code includes the
strip.

Not changed then, for Hannah: the program-review prompt (coach-analysis.ts)
said strength "target ~4-5" and flagged under 3 lifts a week against a
lean-mass threshold. Resolved in v6.8: no flag, file removed.

## 2026-11-12 · v6.6 — Watch workouts in the app; push in the iPhone app (LIVE)

Hannah: "I don't see any of my Watch workouts reflected in the app", and the
iPhone app needs push.

**Watch workouts.** 44 Watch workouts are stored (Aug 20 to Nov 11). They
reached the server but only the weekly review listed them, and every
non-run, non-lift was filed as "other".
- The calendar marks Watch days (hollow green square, "Watch" in the legend)
  and the day sheet lists them: name, start time, minutes, miles.
- History lists them between logs, newest first, tagged "watch".
- The weekly review and the coach summary use the Watch's name for it.
- The same dedupe as v6.5: Watch strength on a day with a Volt lift log, or a
  run on a day with a run log, isn't shown twice.
- The iPhone app now sends the Watch's own name ("Yoga", "Core training",
  "HIIT"). A one-time pass re-sends everything since Aug 20 so stored ones get
  their names; the server only fills in names on that pass, never inserts or
  logs anything from it. Until build 1.2 (3) is installed, older ones show as
  "Workout" (or Run / Walk / Strength / Swim where the type is known).
- Unscored runs on the calendar are hollow now, not red.

**Push in the iPhone app.** The morning push only reached the Home Screen web
app, and that subscription last delivered Sep 27. The iPhone app couldn't
receive push at all.
- The app asks for notification permission after the Health sheet, registers
  with Apple on every launch and sends its device token to
  `/api/push/subscribe`. It's stored in `hrl_push_subs` as
  `apns:<development|production>:<token>`; no schema change.
- `sendPushToAll` sends to iPhone rows over Apple's HTTP/2 API with a signed
  token (ES256, cached 40 min). A token Apple rejects as gone is pruned, the
  same as a dead web subscription.
- Needs two Vercel settings Hannah adds herself: `APNS_KEY` (the .p8 file) and
  `APNS_KEY_ID`. Without them iPhone rows are skipped and logged; web push is
  unaffected.

Checked: 114 tests pass (3 new: endpoint round-trip, notification body, the
signed token verifies against the key's public half); tsc clean; lint at the
16 existing errors; the iPhone app compiles.

**Review before deploy** (4 reviewers, each finding put to 2 skeptics; then 2
checkers tried to break the fixes). Fixed in 3d307d7:
- A badly pasted `APNS_KEY` would have thrown before any push went out, web
  push included. Now it skips the iPhone app like a missing key does.
- The rename pass could report success after a failed lookup or patch, using
  up the one-time pass. Now the server says so (500) and the phone retries on
  its next open. A failed lookup on a normal sync is also an error now, so it
  can't log a run twice.
- Yoga or Core training on the Watch, logged in Volt the same day, showed
  twice. Watch workouts are now classed by type and name together
  (`watchKind`): Core and Cross training count as lifts on every surface that
  counts the weekly floor (Today, week count, weekly review, coach), and a
  named class pairs with a same-day log of that name.
- Two runs in a day: the calendar shows the worse light, so an unscored run
  can't hide a red morning answer.
- Watch dance workouts are named "Dance".
119 tests pass.

**Status.** Deployed 2026-11-12 at Hannah's go (hrl-r0tcalol8; an identical
deploy hrl-b8kzzkvxs went out a minute earlier). Build 1.2 (3) installed on
her phone after the deploy. The rename pass ran on first open: all 44 Watch
workouts named (13 Yoga, 17 Run, 9 Strength, 3 Walk, 1 Swim, 1 unnamed
"Workout") and dated; none inserted. Checked in the app: the calendar's Nov 11
sheet lists "Yoga 1:23 PM · 20 min" and "Yoga 2:17 PM · 35 min"; history
interleaves Watch workouts with logs, and the Sep 22 Yoga she logged shows
once.

**Push.** Hannah made the APNs key (Key ID N2N6H4KFUX, Sandbox & Production)
and added `APNS_KEY` / `APNS_KEY_ID` to Vercel herself; redeployed
(hrl-g2opp5uw6). The phone registered at 8:25 PM ET (`apns:development:`, 64-hex
token, UA "Volt-iOS/1 Push"). A test push to that device: Apple accepted it
(`sent: 1`) and Hannah confirmed it arrived on her phone. At her go, the old
Home Screen web push subscription (last delivered Sep 27) was removed; the
iPhone app is now the only push target.

## 2026-11-12 · Coach prompt: no default Saturday rest (LIVE)

Hannah: Saturday rest is not her rule. The live coach prompt said "Saturday
defaults to recovery", which disagreed with v6.5's brief prompt (rest comes
from the plan's 48-hour spacing). Only that bullet changed; the rest of the
drafted prompt update still waits on her other answers.

- **Live since 2026-11-12** (Vercel setting updated in place, deployment
  hrl-mzn6yn34b, at Hannah's go). Local copy updated to match; the previous
  text is backed up in `private/` (gitignored).
- **New: `GET /api/coach/prompt-status`** reports which prompt the coach runs
  (env / file / generic) and a 12-character hash, never the text. The Vercel
  setting can't be read back, so this is how a prompt change is confirmed.
  After the deploy it reported `env`, `f7bf17dbb440`, 36,163 characters: the
  same as the local file.

## 2026-11-12 · v6.5 — The coach reads today's plan and today's data

Brief: experience review item 5.1. By the app's own judge, 11 of the 26 briefs
Hannah saw (Sep) were ungrounded. The coach worked out the next workout itself
from 21 days of logs, never saw Watch workouts, was handed an Aug 13 check-in as
"latest", and its brief prompt still taught the retired L1/L2 plan and a
"Saturday defaults to recovery" rule.

**Status: live since 2026-11-12** (deployment hrl-ju5g5vrpe, commit 113d4ef, at
Hannah's go). Today's brief regenerated on production from the new context:
"Full Body A today: leg press 2×8-10 @ 155-175. Trial ranges. After warm-up, if
5+ clean reps remain, go up. Fewer than 2 reps left, drop weight." The coach
looked up runs, logs and the health series first; guard clean.

### What changed (the context every coach surface gets: chat, brief, review)
- **Next workout = Today's.** It comes from the same `nextWorkout()` Today runs
  (rotation from the last full session, spacing, "Move it", her timezone), with
  when it opens and the plan's fallbacks. If a moved workout lands inside the
  48h window, the coach is told not to recommend lifting before it opens.
- **The Watch counts.** Watch workouts with no Volt log appear in "this week"
  and the 21-day outline, after dropping same-day duplicates of a Volt log of
  the same kind (native ingest saves Watch lifts and walks unlinked even when
  they were logged in Volt). One shared rule, `watchNotLogged()`.
- **Dated readings.** The check-in says it isn't today's (last: Aug 13, 91 days
  ago); the recovery check says it's too old; the last run says its
  next-morning check is missing, or not due yet if the run was today. New
  lines: the last Volt strength session (65 days ago) and days moved in the
  last 7.
- **Retired plan wording gone** from the brief prompt and the context; the
  session-filter tool describes A/B first. The brief is told to say a rest day
  plainly when the plan's spacing makes one.
- The guard no longer reads a clock time ("opens at 10:30") as a 10 lb load.

### Review
A 2-agent review confirmed 4 of 6 findings, all fixed: same-day Watch
duplicates listed as "no Volt log"; a moved-earlier workout's "when" line
contradicting itself or dropping the spacing rule; "missing" for a run whose
morning hadn't come; the clock-time false alarm.

### Verified
- 111 tests pass, 5 new. The coach's context rendered from real data
  (read-only, no model call): Full Body A today with fallbacks, yesterday's two
  Watch sessions, last Volt lift 65 days ago, the Aug 13 check-in flagged.

### Open
- Hannah's private coach prompt (COACH_SYSTEM_PROMPT on Vercel; local copy
  gitignored) still describes Phase 4. An update is drafted in `private/`
  (gitignored: clinical content), changing only what the Phase 6 plan text
  contradicts, with 8 questions for Hannah (Saturday rest, left knee status,
  phase priorities, aerobic target, yellow days, cycle, "Session A or C",
  leftover examples). Nothing applied until she answers. Saturday answered:
  not her rule; dropped from the draft and from the live prompt (entry above).

## 2026-11-12 · v6.4 — The brief can't turn "reps left" into "reps done"

Brief: with credits restored, the first brief read "After warm-up, if you get
5+ clean reps, go up. Under 2 clean reps, drop the weight." The plan's rule is
5+ clean reps LEFT. As written, every 8–10 set says go up. The guard passed it.

**Status: live since 2026-11-12** (deployment hrl-oulr6avai, commit afdaa06, at
Hannah's go). Today's brief was regenerated on production: "Full Body A
today: leg press 2×8-10 @ 155-175. After warm-up, if you have 5+ clean reps
left go up. Fewer than 2 left, drop the weight." Draft and rewrite both kept
"left"; guard clean, no retry, no fallback.

### What changed
- **New guard rule (reps-left-dropped):** any sentence or clause (split on
  . ! ? and ;) that pairs a reps threshold with a go-up/go-down call must say
  reps left, in reserve, in the tank, remaining, or short of failure.
  Session names ("Lower Hypertrophy"), "lower with control" and "drop a set"
  aren't load calls.
- **The voice rewrite is guarded too.** The guard used to check only the
  coach's draft; the shipped text is a second model's rewrite. If the rewrite
  breaks a rule the draft kept, it gets one more try, then the draft ships.
  The draft, the rewrite's violations, and (on fallback) the draft's banned
  words and word count are stored with the brief, so a miss can be traced to
  the step that made it.
- **The prompt states the rule with "left"**, and says never "if you get 5+
  reps".

### Review
A 2-agent review (finder + skeptic) confirmed 4 of 7 findings, all fixed: false
alarms on session names and "drop a set"; one "left" excusing the other half
of a semicolon sentence; the draft fallback skipping the voice gate; an arrow
in the prompt example that the voice lint deletes.

### Verified
- 108 tests pass, 6 new, including the brief that shipped today (caught twice).

## 2026-11-12 · v6.3 — A night under 2 hours is "not tracked"

Brief: Hannah's call. After the backfill, a few nights read 0.13–0.63h: scraps
Health kept when the Watch wasn't worn. They were read as real short nights
("Coach's leaning Okay: sleep 0.54h", the brief, the sleep/HRV insight).

**Status: live since 2026-11-12** (deployment hrl-hl7u9gscl, commit 2109099, at
Hannah's go). Checked on production: /api/health flags 11-11 and 10-29 as not
tracked and returns no sleep value under 2h.

### What changed
- One rule in `src/lib/sleep.ts`: under 2h recorded reads as "not tracked"
  (missing, flagged), never as a short night and never as zero. Stored values
  stay exactly as Health recorded them; the CSV export is unchanged.
- Applied wherever sleep is read for meaning: the health API (Today's strip,
  the readiness hint, Progress insights), the coach's context and its
  health-series tool (which says how many nights it left out), the coach
  analysis, the program review, and the weekly share.
- Today's strip shows "sleep not tracked" for such a night. The readiness hint
  stops at an untracked night instead of reaching back and quoting an older
  night as if it were last night.

### Verified
- 102 tests pass, 5 new (threshold, the row flag, the readiness hint with an
  untracked night and with a real 3h night).
- Local app on real data: "Coach's leaning … sleep 0.54h" is gone; the health
  API flags 11-11 and 10-29; the sleep/HRV insight now reads 44 vs 35 ms.

## 2026-11-12 · v6.2 — Health sync stops erasing nights

Brief: experience review item 1.2. Sleep was filled on 27 of the last 60 days
and HRV on 40; 31 days (Aug 25 → Oct 31) held only resting HR.

**Status: server fix live since 2026-11-12** (deployment hrl-dvch94nq6, commit
d03606f, at Hannah's go; backup `…-pre-health-write` taken first). The first
real sync through it hadn't arrived yet at deploy time (last one 16:36 UTC).
**iPhone build 1.1 (2) installed 2026-11-12** (dev-signed, straight to the
phone; backup `…-pre-backfill-install` first). Opened at 17:29 UTC: the regular
sync sent 8 whole days (no resting-HR-only edge day), and the backfill sent
Aug 23 → Nov 11 in three pieces, all accepted.

| Aug 23 → Nov 11 (82 days) | before | after |
|---|---|---|
| days with sleep | 35 | 64 |
| days with HRV | 48 | 82 |
| days with steps | 49 | 82 |
| resting-HR-only days (all time) | 31 | 0 |

Cut-short nights restored: 09-27 1.61 → 8.10h, 10-09 1.53 → 7.83h, 10-20 2.79 →
7.59h. Days before Aug 23 untouched.

### What was wrong
- **The server blanked fields.** Each multi-day sync was written in one batch
  upsert, and a batch names the union of every row's columns, writing null
  wherever a row lacks one (confirmed in postgrest-js `upsert`). The iPhone
  app's 7-day window always included an extra edge day carrying only a
  resting-HR sample, so every sync blanked that day's sleep, HRV, steps and
  energy. The Nov 10 backups already had the blanks, so they can't restore
  them; HealthKit on the phone still has the data.
- **The iPhone app cut nights short.** Its sleep query started at midnight of
  the window's first day, dropping the pre-midnight stages of that night, and
  each day's last write came while it was that first day. That produced the
  1.5–3h "nights" in October (10-09 1.53h, 10-20 2.79h, 11-02 3.04h).

### What changed
- **Server (src/lib/health-write.ts):** a field is only ever written with a
  real value; rows are written in batches that name exactly the columns they
  carry. The iPhone app owns a day once it has written it: Health Auto Export
  and the Shortcut fill that day's gaps but don't overwrite its sleep, HRV or
  resting HR; a larger step or energy total from them does replace a smaller
  one (those only grow through a day). The single-day Shortcut path uses the
  same writer. The sync log still records the dates received.
- **iPhone app (next build):** posts whole days only; reads sleep from a day
  before the window; on the first unlocked open after install, re-sends every
  day since Aug 23 in 30-day pieces, which fills the 31 blank days and
  replaces the cut-short nights. Days before Aug 23 (Health Auto Export's)
  are left alone. A HealthKit read error or a failed piece means it runs
  again next time. Compiles for the simulator.

### Review
A 4-agent review (write path; source precedence and data risk; each finding
checked by a skeptic) confirmed 5 of 6 findings, all fixed: the cut-short first
night; the backfill rewriting the summer's Health Auto Export days (now starts
Aug 23); the backfill marking itself done when HealthKit was locked; an early
energy or step total freezing a day; and the first-night fix applied to the
backfill's windows.

### Verified
- 97 tests pass, 10 new: the Oct 30 failure replayed against a PostgREST-
  faithful simulator (sleep, HRV and steps survive an edge-day post); every
  batch's rows share one column set; blanks/NaN never written; precedence for
  the iPhone app vs Health Auto Export, including cumulative totals.
- iOS app builds for the simulator.
- Backup of every hrl_ table before deploy (`private/backups/…-pre-health-write`).
- Not tested against the live database by design (the local server writes to
  production). Watch the next syncs: no new resting-HR-only days.

### Open
- 18 of the 82 days have no sleep in HealthKit at all, and some re-derived
  nights are still tiny (11-11 0.54h, 10-29 0.30h, 09-12 0.13h, 09-25 0.63h):
  these come from Health itself, likely nights the Watch wasn't worn. Volt
  reads them as short nights (the brief, "Coach's leaning", insights).
  Treating a night under ~2h as "not tracked" is a product call for Hannah.
- Health Auto Export still posts in parallel; it now only fills gaps.

## 2026-11-12 · v6.1 — Nothing goes quiet; the logger keeps what's confirmed

Brief: the first batch from the [experience review](experience-review-2026-11-12.md)
(1.1, 1.3, 1.4, 1.5, 2.2, 2.4 step 1, most of 1.8), done before the first A/B
sessions because three of them decide whether v6 progression works at all.

**Status: live since 2026-11-12** (deployment hrl-cqseaanz2, commit 95b0fdb,
at Hannah's go). Checked on production: /api/brief answers "coach offline ·
out of credits · last brief 2026-09-27"; a dry run of the morning push builds
"Volt · Thu morning — Full Body A is up today, about 45–60 min." with the coach
failing; Today's routes answer 200; an empty-body push DELETE is refused (400).
The first real send is the next 12:00 UTC cron.

### What changed
- **The morning push no longer waits on the coach.** It was silent from
  2026-09-27: a model error killed the whole send. Now it is composed from the
  plan (next workout, or when it opens) with any due stairs check first, and
  the brief rides along when the model answers. The server now computes dates
  in Hannah's timezone (it ran the 48h window in UTC).
- **Today says when the coach is offline, and why.** "Coach offline since
  Sep 27. The Anthropic account is out of credits." replaces "check in above
  and it regenerates". The push strip shows when a push last arrived instead of
  a bare "on", shows the real send hour (7 AM Eastern in winter), its Test
  button reaches this phone only and says when nothing was delivered, and a
  phone the server lost re-registers itself.
- **A confirmed weight loads.** If a lift's plan target changed since it was
  last done (a confirmed step up or down, or a Plans edit), the logger opens
  at the new target. Before, the header showed the new target and the rows the
  old load.
- **Reps left, asked at the bench.** Ticking a loaded lift's last working set
  opens large 5+ · 4 · 3 · 2 · 1 · 0 · ✗ buttons under the thumb; "Not sure"
  leaves it unrecorded. Leaving a lift with a set Hannah changed but didn't
  tick asks first; the app's own prefill never counts as a set done. The
  duplicate session-level question on the finish screen is gone; per-lift
  answers now reach the coach's text and the CSV.
- **Resume keeps what the workout was.** The draft keeps its mode, start time
  and rest clock, so a resumed Core-only day can't save as a full session.
  Picking a different mode with nothing ticked starts fresh. A duration over
  3 hours (resumed the next day) is left unrecorded instead of filled in.
- **The week counts the Watch.** Unlinked Watch workouts count in the week
  card, "See all weeks" and the next-workout floor: strength once a day unless
  a Volt lift log exists that day; a Watch run or ride on a day the same kind
  was logged in Volt counts once. "Week days n/6" (a 6 no plan set) became
  "Days moved · last 7". Rest stops filling at its one-day floor. The nudge
  only asks for sessions the plan's spacing can still fit before Sunday, and
  falls back to an easy aerobic day when none fits.
- **Copy and cleanup.** The cycle line describes instead of prescribing (it
  said "go for a PR"); "No lift has earned a step yet" replaces "logging's
  steady"; warm-ups show as W1/W2 in the history editor instead of "Set NaN";
  the logger header no longer shows a third workout length under 45–60 min; an
  empty cooldown box is hidden.

### Found while checking
- **The rest timer sat at the bottom of the page, not the screen**, on any lift
  page longer than the screen: the fade-in animation held a transform, which
  pins `position: fixed` bars to the page. Now it fills backwards only.
- Today showed "Coach's leaning Okay: sleep 0.54h" next to "sleep 8.4h": a
  partial night, likely the health-sync overwrite (review item 1.2, not in
  this batch).

### Review
An 8-agent review (logger, product rules, server routes, week counting, each
finding then checked by a skeptic) raised 15 findings; 12 held up and are
fixed, including: "Log them" could save prefilled plan values as performed
sets; the push computed the next workout in UTC; one Watch ride could count
twice; Health-imported Watch strength was missing from the week card.

### Verified
- 87 tests pass, 25 new: confirmed targets (up, down, yellow, red, qualitative);
  the push with and without the coach; the next-workout date on a UTC server;
  Watch days, strength and aerobic dedupe; the nudge's fit math and spacing.
- Local app at phone width against real data, nothing saved: Today's offline
  line, week card, days-moved tile; the logger's reps-left sheet (on screen,
  answer saved to the draft, "Not sure" leaves it blank), the unticked check
  (silent on untouched prefill, asks on a changed row), resume with mode and
  rest clock. Dry-run push: "Volt · Thu morning — Full Body A is up today,
  about 45–60 min."
- Lint: no new errors (16 pre-existing).

### Not verified / open
- Delivery on the phone: the first send is the next morning cron; pushes go
  to the Home Screen web app only, and the native shell still has no push
  (review 2.4 step 2).
- The coach stays offline until the Anthropic account has credits.
- Review items not in this batch: 1.2 health overwrite (next), 1.6 first
  paint, 2.1 Watch-to-log card, 2.5 stairs timing, 3.3 welcome back, and the
  rest of the list.

## 2026-11-10 · v6.0 — Full-body A/B strength program (LIVE)

Brief: replace the light restart routine (one-set curls, bodyweight bridges)
with a full-body A/B program; keep completed sessions, bests and features.

**Status: live and active since 2026-11-10.** Deployed (hrl-nfgshw7sh), then
the plan was created and switched to through the app's own route
(`scripts/seed-phase6.ts --activate`). Strength Restart is archived with its 6
saved working targets (restorable by reactivating it); A/B starts with none.
Verified after the switch: all 65 workout logs byte-identical to the
pre-switch backup and to the first backup of the day; every logged set still
renders and exports; production Today shows "Full Body A · ≈45–60 min" with
Core only / Move it / home fallback; Train shows Gym A, Gym B, Home; Workout
A's leg press shows the planned dose, trial-range label, W1/W2 warm-up rows,
reps-in-reserve, the knee skip reason and a "Rest · 2–3 min" timer.

Two fixes found while checking the live app:
- **Deployed (hrl-9ppigp8a9):** on trial-range lifts, a load from before this
  plan (leg press 12×210 in September) showed as a one-tap Copy; it's now
  reference only.
- **Deployed (79846ab, hrl-mlutabji0):** stating "total" on barbell lifts had
  stopped bench/RDL comparing with their history (old logs never recorded a
  basis). Only per hand splits comparisons now. Verified live: bench shows
  "Best on this setup: 75 lb" and September's sets as reference; RDL shows 145.

### The program (as data in the plan, seeded from `program.ts`)
- **A:** leg press 2×8–10 @155–175 · barbell bench 2×6–8 @65–70 total · barbell
  RDL 2×8 @95–105 total · seated row 2×10–12 @75–85 · optional calf raise
  2×10–15 @90–100 · optional dead bug 1×6–8/side.
- **B:** leg press 2×8–10 (repeat A's tolerated load) · neutral-grip DB bench
  2×8–12 @25/hand · neutral-grip pulldown 2×8–12 @70–80 (seated row offered if
  the reach hurts) · leg curl 2×10–12 @55–60 · optional hip thrust 2×8–12 @60 ·
  optional Pallof 1×10/side.
- Before both: 5 min easy bike or flat walk; left band TKE 1×10, 2-sec hold
  (quad-set 6×5-sec holds offered only if comfortable); 1–2 warm-up sets per
  main lift, logged apart from working sets.
- Rest: 2–3 min (leg press, bench, RDL) · 90–120 s (DB press, rows, pulldowns,
  curls, hip thrusts) · 60–90 s (calf, core). The timer runs to the low end and
  shows the range. Core-only version offered instead of shortening rests.
- Lifts keep their existing ids (leg press, bench, RDL, row, calf raise, leg
  curl, hip thrust, pulldown, Pallof, dead bug), so history, comparisons and
  bests stay attached.

### Rules
- A → B, 2 a week, 48h+ apart, 45–60 min. Short version = the next workout's
  first four lifts. Home fallback (H1) counts once, never advances progression.
- Weights are first-session trial ranges (labelled in the logger with the
  adjust rule). Planned and done stay distinct.
- Progression per lift: smallest practical step after the top of the range at
  2–3 reps in reserve across two exposures (one if 5+ in reserve), no worse
  symptoms; lower-body steps also need a same/steadier stairs answer. Missing
  reps-in-reserve or stairs answers hold the lift and say so. <2 in reserve →
  one step down. She confirms every change; set counts never change.
- Knee/shoulder: leg press can be skipped with "even a light warm-up felt
  unreliable"; pressing can be omitted for the shoulder; no overhead pressing,
  step-downs or single-leg pressing; running stays out while stairs feel shaky.

### Verified (without touching her data)
- 62 tests pass; 15 new in `src/lib/phase6.test.ts` check order, sets × reps,
  weights and units, rests, optional labels, substitutions, skip reasons,
  rotation/spacing/weekly count, warm-ups excluded from volume/PRs/comparisons,
  and every progression rule including missing data.
- Real data: all 450 logged sets still render and export; logs hash-identical
  to the backups. Old sessions now take their label from the fixed template,
  so a plan can't relabel history.
- Dry run of the plan that activation will create matches the prescription.

### Open
- Three references aren't in Volt's logs: the leg press "recently logged 175",
  the calf raise "previously 120", the hip thrust "60 in October" (those were
  likely watch-only sessions). The notes carry them; name the machine the first
  time so later sessions compare correctly.
- The duration estimator gives ~34–38 min (A) / ~30–36 (B) from sets and rests;
  Today shows the plan's 45–60 for a full session.

## 2026-11-10 · v5.1 — Plans, honest logs, and the weekly loop

Brief: make the plan editable without touching history, log what was actually
done, and use that history to decide the next workout. All six parts built.
**Deployed to production 2026-11-10** (commit 459ec9c, deployment
hrl-r6p927a0a; holistic-health-coaching.vercel.app). Verified live: Today shows
the next workout, Train lists Gym R1 / Short S1 / Home H1 and Plans, Progress
has the weekly review, coach summary and import; every API call 200 except the
brief (Anthropic credits, below).

Build order, and why: history protection first (everything else reads logs),
then plan rules as data, then the logger's planned-vs-done records, then Today
/ the decision / the weekly review on top of those records, and import last
(after confirming how Volt identifies a workout).

### What shipped
1. **Editable plans** (Train → Plans). Create by duplicating, edit, switch,
   reactivate. Edit schedule (weekly floor, spacing, preferred days, rotation),
   exercises, sets, reps, weights, rests, tiers, the next-morning check and the
   progression ladder. Every edit shows a plain-language preview (the server's
   own diff) before Apply, is recorded with the plan it touched, and can be
   undone. The Restart plan stays active and unchanged; older phases read with
   the rules they actually ran on (L1→U1→L2→U2, 4/week) instead of the
   restart's.
2. **Today** leads with the next planned workout and its length:
   Start workout · Do the short version · Move it, plus the home fallback.
   "Strength this week n/2" counts each session once and labels full, short,
   home and watch-only. Moving the workout writes an append-only note; the next
   workout is computed, so there is never a duplicate or a make-up.
3. **Next-morning check** asks stairs (steadier / same / shakier / didn't use
   stairs) and, separately, symptoms (none / mild / more than mild / skip).
   Unanswered stays unanswered. The decision card shows the last comparable
   full session and its answer and suggests **repeat / reduce / progress**, one
   change at a time, confirmed by her — or **hold** when the required check is
   missing. Short and home sessions never advance progression.
4. **Logger**: planned dose and what was done are kept apart; each exercise
   records its own name and planned dose at save. Last comparable set with
   one-tap Copy; repeat a set; skip (with reason); "did something else instead"
   (substitution, today only). Per hand vs total, lb/kg, machine identity,
   assistance, left/right, bodyweight, band, holds. The left band TKE logs as
   L · 10 reps · 2-sec hold · lightest loop band in one tap. Records only
   compare like with like: a different machine is never a PR.
5. **Weekly review** (Progress): what I did / how I responded / what's next,
   with missing data listed as missing; **Copy coach summary** gives plain text
   (plan, last two weeks as logged, comparable sets, responses, next step).
6. **Health Auto Export import** (Progress): workout CSV or its ZIP, parsed on
   the phone (routes and other health files skipped, never uploaded); preview
   shows type, date, duration, distance, likely duplicates and unreadable rows;
   untick anything; import. Same file twice adds nothing; two sessions the same
   day stay two; a strength workout links to the lift log without touching its
   sets; watch-only strength stays visibly separate.

### Schema (migration 0009, additive only, applied 2026-11-10)
`hrl_phases.config`, `hrl_phases.activated_on`; `hrl_program_changes.phase_id`,
`before_config` (+ S1 allowed); new `hrl_schedule_moves`;
`hrl_workouts.source`, `local_date`. No existing row rewritten. Backups taken
before (`private/backups/…-pre-plans-migration`, `…-pre-0009`).

### Verified
- 47 tests pass (`npm test`), including the six acceptance checks in
  `src/lib/acceptance.test.ts`: old workout survives a plan change; a fallback
  counts exactly once; a missing check never progresses; unlike sets aren't
  compared; the coach summary matches the logs; importing the same file twice
  changes nothing.
- Real data: all 24 sessions / 450 sets render and export under the current
  and a hostile plan; all 65 logs hash-identical to the backup after the
  migration and after all testing.
- Live, without writing: plan-edit preview against the active plan; import
  preview of her 42 real Watch workouts (all flagged as already present);
  logger save payload captured in the browser (TKE, planned vs done,
  substitution, blank knee); Today / weekly review / summary / History in the
  browser, including phone width.

### Not verified / open
- Deployed, but not yet seen on the phone itself: the native shell and PWA load
  production, so a relaunch should pick it up (the PWA reloads on a new day or
  after 30 minutes away).
- No real Health Auto Export CSV tested. HAE documents only its JSON; CSV
  columns are matched by name/aliases. Export one and import it (preview first).
- Write paths not exercised against the live DB on purpose (plan Apply, Move it,
  decision Confirm, Import): covered by tests through the same functions, but
  the first real use is the first live run.
- Coach brief and chat are down in production and dev: the Anthropic account is
  out of credits (pre-existing, external). The coach now receives the plan rules
  and the computed decision; how it words them is unverified until credits are
  restored.
- Logs before Nov 2026 stored knee 0→0 by default; they now read "not
  recorded". A real 0 entered back then can't be told apart (all 24 were 0→0).
- The short version (S1) is seeded as R1's essentials at the same dose — a
  starting point to confirm or edit in Plans.
- Reactivating Phase 3/4 restores their rotation and floor, but the weekly
  double-progression proposals still follow the code-level setting and stay off.
- UI built in the existing Broadcast style without a 2–3-direction mock round.
- 16 pre-existing lint errors (React hooks patterns) unchanged; none added.

### Checkpoint 1 — history reads from the log, and blanks stay blank

**Found in the audit**
- Past sessions, the coach's text, the share text and the CSV export rendered
  by walking the *current* template. Any lift since retired, and any set above
  today's set count, silently disappeared from view. In her real data that was
  **133 of 450 logged sets** (hip thrust, Pallof press, torso rotation, hammer
  curl, DB shoulder press, dead bugs, 4th sets of bench and leg press, …). The
  data was always intact in the database; it just wasn't shown.
- Every session ever logged reads "knee 0→0": the logger pre-filled 0, so
  "never asked" was stored as "no pain".
- 17 of 21 runs have no next-morning score, and a blank was read as 0, which
  showed as **"Green — proceed"** in history and in the coach's context.

**Changed**
- New `src/lib/log-view.ts`: one renderer that builds a session from the log's
  own data. The plan only supplies a name when an old log didn't keep one
  (retired names recovered from git history into `exercise-archive.ts`).
  History, calendar, coach text, share text and CSV all use it.
- Blank is never zero: `runTraffic` returns "no next-morning check" when nothing
  was entered; legacy 0→0 knee reads "not recorded"; the logger now saves
  unanswered knee scores as empty.
- CSV export gained plan, mode, planned dose, unit, load basis, side, hold,
  band, equipment, skipped and substitution columns.

**Checked**
- Full backup of every `hrl_` table before any schema change
  (`scripts/backup.mjs` → `private/backups/`, gitignored).
- `scripts/verify-history.ts` against the backup: all 24 sessions / 450 sets
  render in the view, the coach text and the CSV under today's plan **and** under
  a hostile plan (every session cut to one renamed lift); all 65 logs
  hash-identical to the backup.
