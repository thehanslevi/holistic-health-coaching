# Volt: experience review, 2026-11-12

Question: what else would make Volt enjoyable and great to use?

**Status: proposals.** Round two (ids 7.1–7.6): [2026-11-13](experience-review-2026-11-13.md). Built so far: 1.1, 1.3, 1.4, 1.5, 2.2, 2.4 step 1 and
most of 1.8, in v6.1 (live 2026-11-12), 1.2 in v6.2 (live, backfill done),
5.1 in v6.5 (live 2026-11-12), in v6.7 (live 2026-11-12) a day strip on the week card, and in v6.6 (live 2026-11-12, push included):
Watch workouts in the calendar and history with their real names, 2.6's hollow
dot, and the native push from 2.4 step 2 and section 6 (see the
[changelog](CHANGELOG.md)). Everything else is unbuilt and undecided. Decisions go in
[decisions.md](decisions.md) once Hannah makes them; shipped work goes in
[CHANGELOG.md](CHANGELOG.md).

How this was put together: four agents walked the morning, the gym session,
progress and the coach, and the plumbing (code plus production health checks).
A fifth read real usage through aggregate, read-only queries (counts and
dates only; no notes, messages or clinical text). A sixth looked at how other
training and recovery apps handle the same moments. 97 ideas were merged into
35, and three reviewers checked each one: is it already built, does it fit
decisions.md and Hannah's stated preferences, and is it worth the effort. The
highest-stakes claims were then re-checked by hand in the code.

Example copy in quotes is drafted by Claude, not Hannah. It goes through a
voice pass before anything ships. New UI gets 2–3 rendered directions first.

Effort: S = under half a day · M = 1–3 days · L = more. Impact = how often
Hannah would feel it, 1–5.

## What the data says

- **The coach and the morning push stopped on 2026-09-27.** 85 daily briefs on
  85 consecutive days, then none for 46 days. The one push subscription last
  delivered that morning. Today still reads "Morning coach on · 8 AM", and the
  coach slot says "Brief unavailable — check in above and it regenerates",
  which no check-in can fix. The cause isn't proven (Vercel keeps about an
  hour of logs); the credits outage found on 11-10 may be the same failure.
  The local app still gets a 500 from /api/brief today.
- **Prompts get answered when something asks.** Next-morning run checks: 11 of
  11 answered while the push carried a reminder, 0 of 10 since it stopped.
- **Volt stopped being where lifting gets recorded.** Last strength session
  logged in Volt: 09-08 (24 sessions all-time, 2–3 a week until then). The
  Watch recorded 44 workouts since 08-20, including 9 strength sessions; 27 of
  the 44 never became a log, and 14 arrived typed only as "other".
- **Hand-entered surfaces stopped in order of effort:** check-in 08-13, typed
  run 08-25, strength 09-08, recovery 09-08, cross-training 09-27. Every log
  since 09-28 came from the Watch.
- **Health data has holes.** A row exists for each of the last 60 days, but
  sleep is filled on 27 and HRV on 40. Rows the native shell rewrote 8–9 days
  late hold only resting HR (see 1.2).
- **Reps-left on the last set was recorded in 6 of 24 sessions.** v6 holds any
  lift where it's missing, so at that rate most lifts would stall.
- **One suggestion at a time works.** All 9 progression proposals were
  resolved within about a day (6 applied, 3 dismissed). The one change the
  coach made on its own (07-14) was undone a minute later.
- **Brief quality, by the app's own judge (09-02 to 09-27):** 11 of the 26
  briefs Hannah saw were rated ungrounded, most often for citing a load that
  wasn't in the session.
- **Hannah moved in all 19 weeks since July** (any Volt log or Watch workout),
  about 3.4 active days a week since mid-September. No screen says so; Today's
  week reads 0 of 7 days.
- The readiness buttons at the top of Today: 10 answers ever, last on 08-13.
- The phone runs an older native build (42 of 44 Watch workouts lack the
  `local_date` field the current build sends).

## 1. Stop the silent failures

Fixes. No new design needed; mostly small.

**1.1 Coach offline: say so once, keep everything else working** · S–M · 5
When the model can't be reached, Today shows one plain line saying the coach
is offline and since when. The morning push still goes out with the next
workout and any due check, computed without the model.
Why: `src/app/api/push/send/route.ts:66` awaits the brief with no fallback, so
a model error means no push at all; `TodayView.tsx:572-574` blames the
check-in. Restoring the push restores the only prompt shown to work (11/11).

**1.2 The health sync stops erasing nights** · M · 4
A field is only ever overwritten by a real value.
Why: `src/app/api/health/route.ts:282` upserts many days in one call. The
batch is sent with the union of every row's columns, so a day missing a field
gets that field written as null over a good value. Late shell rewrites that
carry only resting HR wipe that night's sleep and HRV. Reproduce on a copy
before fixing. 1.2 comes before 2.3, which reads sleep and HRV.

**1.3 Load the weight Hannah confirmed** · S · 4
After a confirmed step ("Use 175 next time"), the next session's rows open at
175. A confirmed step down opens lower.
Why: `prescribeSet` never exceeds the prior load (`src/lib/prescribe.ts`,
comment at the top of the function), so the header would show the new target
and the rows the old load. Latent today; certain to trigger on the first step.

**1.4 Capture reps-left at the bench** · S · 5
Ticking the last working set opens large reps-left chips under the thumb.
Skipping leaves it unrecorded. Filled-but-unticked sets ask before Next drops
them. The duplicate question on the finish screen goes away.
Why: 6 of 24 sessions recorded it; v6 progression holds without it
(`src/lib/progress.ts:118`). The chips are about 30px tall at the bottom of a
long page (`SessionLogger.tsx:1442-1465`).

**1.5 Resume keeps the mode** · S · 3
A resumed Core-only day stays Core-only, with the rest clock and elapsed time.
Why: the draft stores no mode (`src/lib/session-draft.ts:13-19`), so a resumed
Core-only day saves as a full session and feeds volume, bests and
progression, against decisions.md.

**1.6 Today opens on today** · M · 5
No flash of the archived plan or an old date. Today paints from the last known
state and refreshes in place; a failed load says so instead of showing empty
history; Progress and Coach load when opened.
Why: production's first paint is a cached prerender reading "TUE 11/10 …
Strength Restart … ≈16 MIN … Brief unavailable". `activePhase` starts null
and falls back to the restart config (`AppShell.tsx:119`, `plan.ts:219-221`).
All four tabs mount at once, about 18–20 API calls per open.

**1.7 Volt watches its own pipes** · M · 4
A quiet "synced 9:09" under the health numbers. If shell sync, the brief, the
push or a cron stays broken for hours, Today shows one plain line. Silent when
everything works.
Why: 46 days of silence went unnoticed. Health Auto Export still posts in
parallel, so a dead shell would never trip the current 3-day warning.

**1.8 Copy and cleanup pass** · S · 3
Every line means something where it sits. Examples found: the cycle line says
"Good window to push or go for a PR" (`src/lib/cycle.ts:137-143`) against the
app's rule not to prescribe by cycle phase; "Nothing to bump, logging's
steady" with no lift log since 09-08; warm-ups show as "Set NaN" in the
history editor; "Week days n/6" has a hard-coded 6 no plan sets
(`TodayView.tsx:579-586`); one workout shows three lengths (≈45–60 min,
"Core only · 34m", ≈34–38 min in the logger).

**1.9 Saves that survive bad signal** · S–M · 3
Each session log carries a client id, so a retried save can't create a second
session. The shell's offline page shows instead of a black screen.
Why: `POST /api/logs` is a plain insert; `capacitor.config.ts` sets no
`server.errorPath`. Skip a full offline mode unless Hannah hits it.

**1.10 Zero-typing guards** · S · 2
No gate, no typing. Rate-limit or cap the routes that spend money, add
noindex, and refuse a push DELETE that names no endpoint.
Why: the gate was removed on purpose (`src/lib/auth.ts`). As a result, anyone
with the URL can download `/api/export` (everything), force a fresh model run
with `/api/brief?refresh=1`, spend voice credits through `/api/tts`, and
clear every push subscription with a DELETE that has an empty body.
A device key in the shell can come later.

## 2. Let the Watch do the logging

"Automatic is the whole point." The automatic pipe is the most reliable part
of Volt (1,361 syncs since 09-02, all accepted).

**2.1 What the Watch saw becomes a one-tap log** · M · 5
When the Watch records a lift and Volt has nothing that day, Today asks once
("Lifted 11:02–11:41. Log it?"), says the session already counts, and opens
the next A/B with the time filled in. Main lifts only is enough. Leaving it
Watch-only is a fine answer. Classes arrive named ("Yoga · 45 min").
Why: the confirm card in `docs/native-shell.md:41-43` was never built; no
component reads `detected` workouts. `HealthSync.swift:198-206` collapses
yoga, core and HIIT into "other". The strength card works on the web now;
real activity names need the shell build (section 6).

**2.2 One week count, Watch included** · S · 4
One strength n/2 and a rolling "moved 4 days · last 7" from logs plus Watch.
Drops "0 of 7 days", "Week days 0/6" and a REST row filled past the one
recovery day; drops nudges the 48h rule can't fit before Sunday.
Why: Today counts Volt logs only (`analytics.ts:228-242`), while
`src/lib/weekly.ts:110-118` already counts Watch workouts.

**2.3 Readiness without typing** · M · 4 · after 1.2
Today leads with a dated read from settled Health data against Hannah's
baseline, plus one "Not how I feel" chip, in place of Good/Okay/Low. When it
leans low, the plan's own Core-only path sits one tap from Begin. Nothing
changes on its own; the inferred read is stored apart from anything Hannah
answers.
Why: the buttons have sat unanswered for 91 days, and tapping Low changes
nothing on the plan card. `suggestReadiness` already exists
(`analytics.ts:290-332`).

**2.4 Answer the morning from the lock screen** · step 1 S, step 2 L · 5
Step 1, now: put the due stairs check in the existing web push.
Step 2, shell build: native push, with Steadier · Same · Shakier · Didn't use
stairs · Not yet as notification buttons. Ignoring it leaves the check
unanswered.
Why: the shell has no push at all (0 native subscriptions; the web opt-in
needs PushManager, which the shell lacks, `PushOptIn.tsx:30`).

**2.5 The stairs check asks at the right time, then shows what it did** · M · 4
Asked only after full sessions, with "Not yet", lapsing to "not answered"
after the next day. Once answered, the card turns into its consequence (the
hold or step, with Confirm right there).
Why: it asks about "this morning" for up to 4 days, after Core-only days
too, and vanishes on answer while the verdict changes quietly in another card
(`TodayView.tsx:172-207`, `restart.ts:147-166`).

**2.6 Runs stop making homework** · S · 3
The run check waits for the next morning ("after yesterday's 2.1 mi run") and
uses one-tap chips. An unscored run is a hollow calendar dot, not red.
Why: the check appears the same evening as two typed 0–10 boxes; every
unscored run paints red (`CalendarOverlay.tsx:64-65`).

## 3. Make it feel like something

The design bets. Each gets 2–3 rendered directions before building.

**3.1 The Call** · L · 5
Today opens on one Broadcast headline that says where the day stands, with
two or three evidence chips: "A IS UP · 45–60 MIN", "REST · B OPENS FRI",
"STAIRS CHECK FIRST" (draft copy). Computed from the plan and the decision,
so it holds during an outage; the coach's sentence sits under it when there is
one. On rest days Start becomes a quiet "start anyway". The four competing
"next" voices on Today fold into it.
Build after 1.1 and 1.6.

**3.2 Finish on a result** · M · 4
The last tick saves and flips to a poster: what was done per lift, and what
it moved ("top of range twice; tomorrow's stairs answer decides"). Effort and
the joint check become optional chips. Next morning, Today names it in one
line.
Why: the finish is 1.5 screens of fields (effort answered 8/24, notes 4/24),
then a Saved screen led by Volume and "New PRs" even at 0
(`SessionLogger.tsx:1570-1779`). The "what this earned" text already exists
(`progress.ts:160-171`).

**3.3 Welcome back** · S · 4
After 7+ days with no strength session (Watch or Volt), Today opens on a
welcome-back line with the plan's trial range and the last tolerated dose as
reference, no counts that day, nothing applied. A manual "off air" toggle only
if Hannah wants one.
Why: it's been 65 days since the last Volt session; nothing in the code
handles a return.

**3.4 The weekly poster** · L · 4
When the week closes, a push opens a full-screen issue of it: what was done
(Watch included), how the body answered, one suggested change to confirm, the
coach's one question. Issues stack into an archive back to July.
Why: 4 weekly reviews ever, last for the week of 07-27; the review says
"Nothing logged this week" whenever there's no Volt log, Watch or not
(`review.ts:30-45`). Build it computed-first; one model call a week at most.

**3.5 Counts that only grow** · S · 3
Top of Progress: cumulative counts that never fall ("moved in 19 weeks since
July", "36 Watch workouts since Sep 8") and a short Firsts list (first A and B
in one week, first step confirmed). No streaks, no N-of-N, no "best".

**3.6 Rep gains count** · M · 3
A set that beats the last comparable one on the same setup flashes volt
("+1 rep at 165, same machine"), but never on a set with 1 or fewer reps left.
Each main lift shows its two evidence slots on the decision card.
Why: bests count heavier load only (`src/lib/sets.ts:126-166`), and rep-range
progression mostly moves reps.

**3.7 Charts that keep the like-with-like rule** · M · 3
Same machine, same basis, same unit, full sessions only, on time-true axes so
a nine-week pause reads as a pause.
Why: charts place points by index (`charts.tsx:46-49`); weekly volume mixes
short and home days and units (`analytics.ts:68-103`).

## 4. In the gym

**4.1 Fewer taps per lift** · M · 4
Warm-up rows prefill from last time on the same setup, or a labelled
suggestion from today's working weight. Next lands at the top of the next
lift. A slim sticky bar keeps Done set and Next in the thumb zone. A known
setup folds to one line.
Why: v6 adds 6 warm-ups to A and 5 to B, all blank, on steppers counting up
from 0. The first working ✓ on leg press is about 760px down. Roughly 70 taps
and 45 keystrokes for the first A.

**4.2 A rest clock that reaches Hannah** · S now, rest in the shell build · 3
Screen stays awake during a session; separate Skip, +30s and "Full 3:00"; a
chime and a volt flash at zero. Haptics and a locked-phone notification come
with the shell build.

**4.3 Set card mode** · L · 3 · later
One set at a time, one huge DONE, the screen flips into rest. Wait until 1.4,
4.1 and 4.2 ship and a few A/B sessions are logged; then mock it.

**4.4 Lock Screen scoreboard** · L · 3 · later
A Live Activity with the current set and rest countdown. Only if Hannah is
logging live again; start with a Lock Screen control that opens the next
workout.

**4.5 A spotter line** · S · 2
With Voice on, the cue reads Hannah's last comparable set, not only the plan
target, and the "1 sets of 5 min" plural is fixed.

## 5. A coach that sees the whole picture

**5.1 Ground the coach in today's plan and today's data** · M · 4
Brief and chat name the same next workout as Today, speak only the A/B plan,
count Watch workouts, put a date on older readings ("last check-in Aug 13,
too old to use"), and read lifts through the like-with-like rule.
Why: 11 of 26 briefs rated ungrounded; the coach never reads `hrl_workouts`;
the brief prompt still teaches the retired L1/L2 plan.

**5.2 The Coach tab opens on a living page** · M after 5.1 · 3
One page rewritten in place: the coach's current read, dated, with the
numbers it used, then its open and closed calls and how they went. At most
one suggestion, through the confirm path.
Why: the tab opens on "No conversations yet". 16 closed coach decisions with
outcomes sit in `hrl_decisions`, shown to the model only.

**5.3 One table for the whole picture** · M · 3
A day-by-signal table (sleep and HRV against baseline, resting HR, steps,
workouts, stairs answers, cycle day; blanks stay blank) as the coach's first
lookup. Fix `insights.ts` reading blanks as 0. A Progress ribbon and pattern
finder wait for about 10 answered stairs mornings.

**5.4 "That's history" and "that's wrong"** · S · 3
Two chips on living-profile entries, and the brief's "why" lists which entries
it leaned on. No browsable memory list (the old panel was rejected).

**5.5 Prompts from today's state** · S · 2
2–3 new-chat chips drawn from the current situation instead of the static
list.

**5.6 Coach plan edits in chat: Hannah's call**
`edit_program` invites changes "on your own judgment"
(`src/lib/coach-tools.ts:399`), and a code comment records that Hannah okayed
the coach editing the program in conversation. The newer rule in decisions.md
is one change at a time, confirmed by Hannah. Option: coach changes become a
card with Apply / Not now, using the same confirm path as the decision card.

## 6. One shell build, one phone handoff

Several items need a new native build. Batch them so Hannah installs once:
native push and notification buttons (2.4), real activity names (2.1), the
offline page (1.9), haptics and a rest-end notification (4.2), the
`local_date` field (the phone runs an older build), and reading stair speed
and walking steadiness into storage only, shown nowhere until there's enough
to compare.

## Suggested order

1. Before the first A/B sessions: 1.3, 1.4, 1.5 (they decide whether v6
   progression works at all), then 1.1, 2.2, 1.8 and 2.4 step 1.
2. 1.2 (on a copy first), 1.6, 2.1 (web part), 2.5, 3.3.
3. Mock round, 2–3 directions each: 3.1 The Call, 3.2 the finish, 3.4 the
   weekly poster.
4. The shell build (section 6).
5. Coach: 5.1, then 5.2 and 5.3.

## Open questions for Hannah

- Coach plan edits in chat (5.6).
- The name. Still open; the volt-on-black language stays either way.
- Off air: automatic welcome-back only, or a manual pause too (3.3)?
- Anthropic credits: topping up the account is outside the app.

## Looked at and dropped

- Streaks, "longest" and "best N" recaps: against rolling positive counts.
- A browsable coach-memory list: too close to the rejected panel.
- Daily yes/no journaling for patterns: manual entry.
- A Face ID gate on every open: adds a step; the gate was removed on purpose.
- Pet or collectible gamification, spoken pep talks: off-brand, and the brief
  bans filler.
- A body heat map of "recovery": would invent numbers Volt doesn't have.
- A rest-day "easy option": works against the one recovery day.
- Siri phrases for the stairs answer: notification buttons do it with no setup.
