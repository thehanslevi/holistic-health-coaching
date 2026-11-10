-- Editable plans, a movable schedule, and workout import (Nov 2026).
--
-- ADDITIVE ONLY. No existing row is rewritten: workout logs keep exactly what
-- was recorded (verified against a full backup by scripts/verify-history.ts).

-- Plans. A phase row IS a plan: its program_snapshot holds the exercises, and
-- `config` now holds its rules (full/short/home sessions, weekly floor,
-- spacing, next-morning check, progression ladder). NULL config = the rules the
-- Phase 5 restart shipped with (src/lib/plan.ts defaultPlanConfig).
alter table hrl_phases add column if not exists config jsonb;
-- When the plan was last made active. A plan can be reactivated for future
-- workouts; progression counts from here, not from its first start.
alter table hrl_phases add column if not exists activated_on date;
comment on column hrl_phases.config is
  'Plan rules (PlanConfig, src/lib/plan.ts). NULL = Phase 5 restart defaults.';
comment on column hrl_phases.activated_on is
  'Most recent activation date. NULL = started_on.';

-- Program-change audit: which plan a change was made to (so undo restores THAT
-- plan, even after switching), and the rules as they were before.
alter table hrl_program_changes
  add column if not exists phase_id uuid references hrl_phases(id) on delete set null;
alter table hrl_program_changes add column if not exists before_config jsonb;
alter table hrl_program_changes drop constraint if exists hrl_program_changes_session_key_check;
alter table hrl_program_changes
  add constraint hrl_program_changes_session_key_check
  check (session_key is null or session_key = any (array['R1','S1','H1','L1','U1','L2','U2','C1','G1']));

-- "Move it". Append-only notes that the next workout moved. The next workout is
-- computed, never stored as a slot, so a move cannot create a duplicate; a move
-- stops binding once a strength session is logged after it.
create table if not exists hrl_schedule_moves (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  plan_id uuid references hrl_phases(id) on delete cascade,
  session_key text not null,
  from_date date,
  to_date date not null
);
create index if not exists hrl_schedule_moves_created_idx on hrl_schedule_moves (created_at desc);
alter table hrl_schedule_moves enable row level security;

-- Workouts: where each one came from ('healthkit' = the native shell,
-- 'hae_csv' = a Health Auto Export file import) and its local calendar date.
-- `uuid` stays the identity: HealthKit UUID, or the import key.
alter table hrl_workouts add column if not exists source text not null default 'healthkit';
alter table hrl_workouts add column if not exists local_date date;
