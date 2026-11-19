<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# API spend rules (Hannah's, 2026-11-18)

The app's Anthropic key has a monthly cap. On Nov 18 one evening of plan-writing
dry runs used all of it and took the live coach offline until Dec 1. These rules
hold for every session and every change.

**Before spending anything**
- Never run a script that calls the model (`scripts/week-dry-run.ts`, anything
  using `runCoach`, `writeWeek`, `rewriteDays`, the eval replay) without asking
  Hannah first, with the reason and a cost estimate. Scripts refuse to run
  without `--spend`; pass it only after she says yes.
- Check this month's spend first (free, database only):
  `node --env-file=.env.local --import ./scripts/test-alias.mjs --experimental-strip-types scripts/api-usage.ts`
- One coach run at a time, ever. Check `pgrep -f week-dry-run` (and other
  sessions' runs) before starting one; the spend guard's lock refuses a second.
- Don't rerun a plan that can't pass. Fix the format or the check with unit
  tests first (`npm test`), and run the model only to see the coaching.
- The five-lens plan review and other multi-agent workflows run only on her ask.

**When writing code that calls the model**
- Every call records its usage (`recordUsage` in `src/lib/api-usage.ts`; runs
  through `runCoach` do it automatically with a `surface` label).
- Every call is gated: `budgetAllows("essential")` for chat,
  `budgetAllows("optional")` for everything else. Optional calls stop at
  70% of `API_MONTHLY_BUDGET_USD` (default $20, which she called far too high:
  set it from what the app actually costs, below her console cap).
- Default effort is `medium`. `high` needs a reason in a comment.
- No lookup tools where the facts can be put in the prompt (plan rewrites have
  none). Each tool call is another full turn re-sending her whole context.
- Keep the stable context cached (`cache_control` on the context block and the
  conversation; `runCoach` does this). Nothing volatile above a breakpoint.
- Call the model only when something changed: no rewrite for a session done as
  planned, no regeneration on a readiness change, no retries beyond one.
- Prefer one call per day per surface; cache results in the database by date.
- Models (her call, 2026-11-18): the cheapest that still does the job.
  Haiku 5.5 (`HAIKU` in `src/lib/coach-run.ts`) by default; Sonnet 5.5 only
  where judgment matters and she asked for it. No Opus. Moving a surface to a
  pricier model needs her OK.
- Spend never shows in the app. It lives in `hrl_api_usage` and
  `scripts/api-usage.ts`; report it in chat.

**What the app does now**
- No morning brief (removed 2026-11-18, her call). The 8 am push calls no model.
- Plan rewrites (Haiku): only after a partial session, an unplanned workout, or a
  missed key or strength session; at most one after-save rewrite a day; no
  lookup tools; medium effort; four turns at most.
- Next week's days (Haiku): Sunday, same limits.
- Weekly review (Haiku), chat and program review (Sonnet): on her request only.
- Designing a new block (Sonnet): a script, on her OK, with `--spend`.
