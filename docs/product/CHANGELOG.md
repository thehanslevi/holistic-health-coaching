# Volt — product changelog

What changed, why, and how it was checked. Newest first. Strategy and design
decisions live in [decisions.md](decisions.md).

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
