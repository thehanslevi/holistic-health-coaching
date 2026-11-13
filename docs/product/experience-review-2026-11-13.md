# Volt: round two, better than the alternatives (2026-11-13)

Question: what else would make Volt effective, enjoyable, and better than
the alternatives?

**Status: proposals.** Built: 7.1 with 3.3 (quiet direction) in v6.12, live 2026-11-13. This builds on the
[2026-11-12 review](experience-review-2026-11-12.md) (35 ideas, ids 1.1–5.6).
New ideas here are ids 7.1–7.6. Example copy is drafted by Claude, not
Hannah, and gets a voice pass before anything ships. New UI gets 2–3 rendered
directions first.

## What the data says now

Read-only counts, 2026-09-09 to 2026-11-13 (9.4 weeks since the last lift
logged in Volt):

- **Watch workouts:** 16 runs, 14 yoga, 4 strength, 2 walks, 1 swim.
  Running and yoga are her training right now. Strength is about 0.4 a week
  against the plan's 2.
- **None of the 4 Watch strength sessions became a Volt log.** No strength
  session has been logged in Volt since 09-08.
- **5 runs since 10-17 also have Volt logs.** Yoga lands
  as "day moved" by her choice (v6.7).
- **The morning push works again** (APNs, live 11-12), and today's brief
  said "Full Body A today". It will keep saying that every morning until a
  session happens, whatever she did the day before.
- **Coach chat:** no messages in the last 30 days. Check-ins: none since
  08-13. Schedule moves and plan changes: none in 30 days.

So Volt runs a strength plan, while her week runs on runs and yoga. Most of
what follows closes that gap.

## Where Volt can win

Each alternative does one slice well:

| Slice | Who does it well | Volt today |
|---|---|---|
| Logging lifts fast | Hevy, Strong | Slower (about 70 taps for the first A; see 4.1) |
| Writing the program | Fitbod, Future | Her own A/B plan, edited with her confirm |
| Readiness from the Watch | Whoop, Athlytic, Bevel | Data is there; Today still asks Good/Okay/Low (2.3) |
| Being kind about gaps | Gentler Streak | Nothing handles a return yet (3.3) |
| Run plans | Runna, Nike Run Club | Runs are counted, never read |
| Glance at a widget | Most of the above | No widget, no lock screen |

No alternative has the whole picture: her plan, her Watch, her Health data,
her history and her stop rules, read by one coach that doesn't make things up.
That combination is Volt's edge. It only counts if the coach reacts to what
she actually did, and if she can see it without opening the app.

## New ideas

**7.1 The plan meets the week she's having** · M · 5
The brief and Today read yesterday's Watch workout first: after yoga or a run,
the line says so and places A where it fits (for example, "Run yesterday.
A fits Saturday."). After 7+ days with no strength session, it switches to
3.3's welcome back instead of repeating "A today". It suggests A/B days next
to the days she already trains most often (yoga lands on Wednesday and
Thursday most weeks). Nothing moves without her tap.
Why: the plan asks for 2 lifts a week; the record shows about 0.4, and the
push repeats the same ask every morning. Repeated asks are how a push gets
ignored.

**7.2 Answer the coach from the notification** · M, shell build · 5
The morning push gets buttons: "Did it", "Doing it later", "Moving A", plus a
reply field. Answers land as a coach message and update Today.
Why: the notification is the one place she answers (run checks: 11 of 11
answered while the push carried them, 0 of 10 after it stopped). Coach chat
has no messages in 30 days. Bundle with 2.4 step 2 (stairs buttons): one
shell build, one install.

**7.3 A home screen and lock screen widget** · M, shell build · 4
Shows The Call (3.1) and the week's day strip. A tap opens Today.
Why: every app in the table above lives on the home screen. Volt only
reaches her when she opens it or the push arrives.

**7.4 Strength starts from what the Watch recorded** · M · 5
2.1 moved up: when the Watch records strength and Volt has no session that
day, the next open asks "A or B?" and saves it with main lifts only. Weights
are optional and prefill from last time.
Why: 4 sessions done, 0 logged. The quickest route back to strength data is
the Watch record, not the logger.

**7.5 Runs get read, never scored** · M · 3 · her call
Comparable runs (same distance band, flat or hilly) show pace and average
heart rate side by side over time. No target, no aerobic count, no nudge. One
line in the weekly poster (3.4) when something moved.
Why: runs are her most frequent workout (16 in 9 weeks) and Volt says
nothing about them. She removed the aerobic target on 11-12, so this stays
observation only, and only if she wants it.

**7.6 Fast like a logger** · from 1.6 and 1.9 · 4
Today paints from the last known state in under a second, and saves wait out
bad signal. Hevy and Strong open instantly, and a slow first paint is the
first thing she feels on every open.

## Suggested order

1. 3.3 Welcome back and 7.1: the morning stops repeating itself. Web only.
2. 7.4 (2.1 in full): strength data from the Watch.
3. 1.6 and 7.6: speed.
4. The next iPhone build: 7.2 notification answers, 2.4 step 2 stairs buttons,
   7.3 widget, 4.2 haptics. One install.
5. Mock round: 3.1 The Call (the widget reuses it), 3.4 the weekly poster.

## Open questions for Hannah

- **Is 2 lifts a week still the plan?** If runs and yoga are the real week,
  the plan could say "run + yoga, strength twice when it fits", and the coach
  would stop measuring her against a week she isn't doing. Her call: the plan
  is hers.
- 7.5: does she want runs read at all, given no aerobic target?
- 7.1: should the coach suggest A/B days from her habits, or only react?

## Looked at and dropped

- Counting yoga toward Aerobic: she chose day moved only (v6.7).
- Any aerobic target or nudge: removed at her request (v6.9).
- An auto-generated program (Fitbod-style): the plan is hers, changed one
  confirmed edit at a time.
- Streaks and badges: against rolling positive counts.
