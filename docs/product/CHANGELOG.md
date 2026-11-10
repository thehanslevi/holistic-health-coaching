# Volt — product changelog

What changed, why, and how it was checked. Newest first. Strategy and design
decisions live in [decisions.md](decisions.md).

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
- **Committed, NOT deployed (79846ab, needs a go):** stating "total" on barbell
  lifts stopped bench/RDL comparing with their history (old logs never recorded
  a basis). Fix: only per hand splits comparisons. Until deployed, cross-plan
  bests for bench/RDL aren't compared; nothing is stored wrong — the comparison
  happens at read time, so deploying fixes it retroactively.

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
- Deploy 79846ab (bests comparison fix).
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
