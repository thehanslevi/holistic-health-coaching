# Volt — product changelog

What changed, why, and how it was checked. Newest first. Strategy and design
decisions live in [decisions.md](decisions.md).

## 2026-11-10 · Plans, honest logs, and the weekly loop (in progress)

Brief: make the plan editable without touching history, log what was actually
done, and use that history to decide the next workout. Six parts; this entry
grows as each lands.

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
