-- Her PT plan's daily routine (2026-12-10), ticked off on Today: the keys of
-- the exercises she ticked that day (PT_DAILY in src/lib/program.ts, plus the
-- optional ankle isometric). A day with no ticks has no value, not an empty
-- list: missing is not zero.
alter table hrl_recovery add column if not exists care jsonb;
comment on column hrl_recovery.care is 'Keys of the daily PT exercises ticked that day (src/lib/program.ts PT_DAILY).';
