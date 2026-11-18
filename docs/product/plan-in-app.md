# Volt — the coached plan in the app (design, 2026-11-18)

Step 3 of the coached plan: store the block and days, show them on Today and
Train, open the logger on the day's lifts, and rewrite the rest of the week
after each session or miss. Nothing here is built yet. Three directions were
shown to Hannah as rendered mocks; the parts below "What every direction
shares" hold whichever she picks.

## What every direction shares

**A day holds more than one session.** Her week (3 strength, 3 runs, 2 rides,
1–2 swims, 1 rest day) is 9–10 sessions in 6 training days, so some days carry
two. The dry run's format allows one entry per date, which is why no plan has
matched her week. The plan, the check and the screens all count sessions, not
days.

**Her answers on where four activities sit** (decisions.md, 2026-11-18): a
climb or a CrossFit class takes one of the three strength sessions; dance
takes a ride's or a swim's place; Tabata is its own hard session on top of the
week, away from runs and leg days. The week check counts them that way.

**Storage (Supabase, three new tables):**
- `hrl_blocks`: the block the coach designed. Name, aim, start Monday, weeks,
  the main lifts with a target for each week, running and aerobic work by
  week, what changed from the old plan. One active; finished ones kept.
- `hrl_plan_sessions`: one row per planned session. Date, its place in the day
  (first, second), discipline, title, key or not, minutes, effort, why it sits
  there, lifts in order (sets, reps, target, reason, core, stand-in), activity,
  what to do, care. Status: planned, done, partial, missed, moved, replaced.
  Linked to the log that did it. A rewrite writes new rows and marks the old
  ones replaced, so "what it was" is never lost.
- `hrl_plan_rewrites`: each rewrite. When, what set it off, the coach's note,
  each change (before, after, why), and whether it was applied, proposed,
  declined, undone or failed.

**The logger:** Start on a strength session opens the logger on that
session's lifts, in order, with sets and reps as written and the targets as
greyed hints (the v6.16 boxes). Core lifts are marked; the stand-in is one
tap; "add a lift" stays. The saved log carries the session's id, so done,
partial and swapped are facts, not guesses.

**Rewrites:**
- Set off by: a saved log (any discipline); a planned session that passed with
  nothing logged (checked at the 7 am run, after looking for a Watch workout
  that day); a next-morning answer (stairs after strength, knee and ankle
  after runs); her moving or skipping a day.
- Scope: the rest of this week, with the block fixed. On Sunday, next week.
- The same coach and the same check as the dry run. A load step still waits
  for her OK, as it does now.
- Runs after the save, never during it: the dry run took 10 minutes for a
  block and 12 days, and the app's functions stop at 5. The screen says the
  week is being rewritten until it lands. If it fails, the plan stays as it
  was and says so.

## The three directions shown

**A · The sheet.** Today is the day's training sheet: each session with its
minutes, effort and why, the lifts numbered in order with targets, care
before or after, one Start. Train is the week as a sheet (seven rows) under
the block's aim, with the main lifts by week. Rewrites apply on their own and
show as red-pen marks on the sheet: the old value struck through, the new one
beside it, the reason in the margin, and "put it back" on each.

**B · The board.** Train is the whole block on one board, four weeks by seven
days, each session a tile; done tiles fill in, missed ones hatch, weeks not
yet written show their shape. Today is a week ribbon over today's tiles.
Rewrites come as a proposal ("the coach wants three changes"), before and
after side by side, and nothing changes until she takes them or keeps her
week. A day with nothing logged asks first whether it happened.

**C · The call.** Today leads with the coach's note for the day, then the
day's sessions on a timeline and tomorrow underneath. Train shows each main
lift as a ladder of weekly targets with this week lit. The week changes at
the finish line: saving a session opens "what this changes", the rest of the
week with each change and its reason, applied, each with undo. A miss arrives
as the morning push.

## Her pick

Not yet made.
