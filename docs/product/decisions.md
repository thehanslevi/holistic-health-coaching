# Volt — product decisions

Decisions that shape the product, with the reason. Newest first.

## 2026-12-10 (her PT plan)

- **Her PT plan leads, from her paste.** Three priorities: rebuild the left
  quadriceps, improve right-foot stability without aggravating the swollen
  ankle, strengthen the shoulders below the painful overhead range. Daily
  exercises are kept apart from heavier strengthening that needs recovery.
- **Running is on hold again**, with jumping, the stair stepper, standing or
  heavy calf raises and aggressive resisted inversion, until the right ankle
  is assessed (January 2027). This replaces "Running is back in" (Nov 18).
  Dance stays.
- **Posterior tibial tendinopathy is not a confirmed diagnosis.** The coach
  doesn't call it one; the ankle is loaded only by seated, low-load foot work.
- **The left leg presses alone.** Single-leg pressing is off the hold list;
  the left single-leg knee extension is the priority lift.
- **Daily PT is offered, never policed.** A day without ticks is no value,
  not a zero.
- **Overhead pulling is out of the rotation for now** (Claude's call, from
  "below the painful overhead range"), not on hold: her sheet doesn't say it.

## 2026-11-18 (API spend)

- **The coach's morning brief is gone.** Her words: "that's absurd cost and
  it's not worth it because it still is a shit feature." Today no longer has
  the brief card; the 8 am push names the plan's sessions instead, with no
  model call; the nightly brief judge went with it.
- **The cheapest model that still does each job.** Haiku 5.5 for plan
  rewrites, next week's days, the weekly review and the voice rewrite (narrow
  work, and the code checks every plan). Sonnet 5.5 for designing a block,
  chat and the program review (judgment, on her request only). No Opus.
- **Spend is recorded, never shown in the app.** A $20 monthly cap was too
  high ("at $20 a month I would pay for a pre-built, professional-level
  app"); the budget is to be set from what the app actually costs now.

## 2026-11-18 (coached plan, dry run)

- **Volt becomes a coached plan, not a fixed rotation.** Hannah: the app is
  reactive, makes no non-obvious suggestions, doesn't adapt to what she logs,
  and has no exercise variety. She wants a plan "kind of like" the Purple
  Patch triathlon program she paid for: "a rigorous, multi-disciplinary
  athlete-focused program". The coach designs a 3–5 week block, then writes
  each day (discipline, lifts in order, loads, a reason); code checks it
  against her sheet before she sees it.
- **Her week, set by her** ("use your draft"): 3 strength, 3 runs, 2 rides
  (one 90+ min), 1–2 swims, 1 rest day, 7–9 hours. Stored as
  `config.week` on the active plan; strength 2 → 3. The old "two a week"
  was the Nov 9 knee restart, not a target she chose.
- **Running is back in.** She disagrees it should wait on stairs. The stair
  stepper and loaded step-downs stay on hold.
- **Right posterior tibial tendon is an active issue**, tied to the left knee
  and her very flat feet. On her profile; planned around with the knee.
- **No heart-rate ceilings until her zones are on record.** The coach's 150
  bpm run cap was invented and far too low. Effort is set out of 10.
- **Easy days are athlete-sized.** "I'm not a seventy-year-old woman - I'm an
  athlete." Easy aerobic sessions are 45 minutes or more; recovery means low
  effort, not low volume.
- **Nothing on nutrition**, "at least for now".
- **Her activities, in her words:** yoga, dance, rowing, climbing, hiking,
  walking, swimming, Tabata, CrossFit, cycling. Built from first.
- **Where four of them sit in her week** (her answers, picked from options
  Claude drafted): dance counts as an aerobic session (in a week she dances,
  it takes a ride's or a swim's place). Climbing counts as a strength session,
  and so does CrossFit (a climb or a class takes one of the three). Tabata is
  its own hard session, on top of the week, kept away from runs and leg days.
- **The plan in the app is direction A, "the sheet"** (her pick of three
  rendered directions). Today reads as the day's training sheet; Train shows
  the week under the block. The coach's rewrites apply on their own and show
  in red pen with the reason and "put it back". A load step still waits for
  her yes. Design: [plan-in-app.md](plan-in-app.md).
- **Ankle work and knee PT have a home** (the care shelf), placed on days
  where they do a job; offered, never policed.
- **Her log is what she did.** A lift with no sets wasn't done that day. The
  Nov 16 session was an incomplete circuit; its stray leg-press effort
  answer was deleted with her OK.
- **Kept, by default (she hasn't said otherwise):** leg loads and run length
  rise one step at a time on the next-morning knee (stairs after strength,
  0–10 knee and ankle after runs); a load holds two sessions before it rises;
  48 hours between strength sessions.

## 2026-11-12 (v6.3)

- **A night under 2 hours of recorded sleep is "not tracked."** It's a night
  the Watch likely wasn't worn, not a short night. Stored as Health recorded
  it; read as missing everywhere sleep means something. Real short nights
  (2h and up) still count.

## 2026-11-12 (v6.2)

- **A sync never blanks a field.** Health values are only ever written with a
  real value; a value a sync didn't carry stays as it was.
- **The iPhone app owns a day it has written.** It reads HealthKit directly.
  Health Auto Export and the Shortcut fill its gaps, and may raise its step or
  energy totals, but don't overwrite its sleep, HRV or resting HR.
- **The history backfill re-derives only the iPhone app's own days** (since
  Aug 23). Earlier days came from Health Auto Export and are left alone.

## 2026-11-12 (v6.1)

- **The morning push never waits on the coach.** It is built from the plan and
  any due check; the coach's brief is added when the model answers. A coach
  outage can't silence the morning again.
- **A planned value is never a performed set.** Only ticked sets are saved. The
  "not ticked" question counts only rows Hannah changed herself, never the
  app's prefill.
- **A confirmed target leads.** When a lift's plan target changed since it was
  last done, the logger opens at the new target, up or down.
- **The Watch counts in the week.** Unlinked Watch workouts count wherever the
  week is counted. Strength: once a day, and not on a day with a Volt lift log.
  A Watch run or ride on a day the same kind was logged in Volt is the same
  workout.
- **Reps left is asked per lift, at the last set.** "Not sure" stays unrecorded,
  and the lift then holds, as before.

## 2026-11-10 (v6.0)

- **Phase 6 is a new plan, not an edit of the restart.** The restart is archived
  with its working targets (restorable); A/B starts with none so old targets
  can't mask the trial ranges.
- **Lifts keep their ids across plans** so bests and comparisons carry over; a
  different machine or load basis still never compares.
- **Warm-up sets are their own record** (`_w` keys): shown and exported, never
  counted as working sets, volume, PRs or progression evidence.
- **Rep-range progression waits for evidence, not time:** two clean exposures at
  the top of the range (one if obviously easy), no worse symptoms, stairs gate
  for lower body; missing answers hold. No failure, no automatic sets.

## 2026-11-10

- **Repo is private.** `holistic-health-coaching` went private (her call).
  Every app change, product note, strategy change and version is committed and
  pushed there; product docs live in `docs/product/`.
- **A logged workout is a record, not a view of the plan.** Completed sessions
  render from what was recorded. Plans may be edited, duplicated, retired or
  swapped freely; none of that may change how an old session reads or exports.
- **Plans are phases.** A plan is an `hrl_phases` row: exercises in
  `program_snapshot`, rules in `config`. One active at a time; others are kept
  and can be reactivated (progression counts from reactivation).
- **The next workout is computed, never stored.** "Move it" appends a note; it
  can't create a duplicate and never creates a make-up. The weekly floor is a
  fixed count per Mon–Sun week of what was done.
- **Fallbacks count for the habit, not the training.** Short and home sessions
  count once toward the weekly floor, are labelled as what they were, add no
  volume and no PRs, and never advance progression. Watch-only strength counts
  once unless a Volt lift log exists that day (then it's the same workout).
- **Compare like with like.** Two sets compare only on the same exercise,
  equipment, load basis, side and drill version. Unknown setup (old logs) only
  compares with unknown. A first time on a new machine is a baseline, not a PR.
- **One change at a time, confirmed by her.** The decision suggests repeat,
  reduce or progress from the plan's rules; it never applies anything itself.
  A missing required check means hold, even if earlier sessions earned a step.
- **Workout identity.** `hrl_workouts.uuid` is the identity: HealthKit UUID
  from the native shell, or an import key (the file's id, else
  kind + start minute + length). Same file → same keys → nothing new.
  Near-identical start/length/kind from another source = likely duplicate.
- **The file stays on the phone.** Health Auto Export files are parsed in the
  browser; only workout summary rows are sent. No GPS, no health metrics.
- **Missing is not zero.** An unanswered check, a blank score, "didn't use
  stairs" and "no symptoms" are four different things and stay distinct
  everywhere — display, coach context, and progression.
