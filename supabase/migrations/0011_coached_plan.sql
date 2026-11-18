-- The coached plan (2026-11-18): the block the coach designs, the sessions it
-- writes from it, and every rewrite after a session or a miss. Nothing is
-- overwritten. A rewrite writes new session rows and marks the old ones
-- replaced, so what the plan said before is always there ("put it back").

create table if not exists hrl_blocks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  phase_id uuid references hrl_phases(id),        -- the plan it was written under
  status text not null default 'active' check (status in ('active','done','replaced')),
  name text not null,
  aim text not null,
  starts_on date not null,
  weeks int not null check (weeks between 1 and 8),
  lifts jsonb not null default '[]',               -- BlockLift[]: target for each week
  running jsonb not null default '[]',             -- one line per week
  aerobic jsonb not null default '[]',             -- one line per week
  changes jsonb not null default '[]',             -- what changed from the plan before, and why
  model text
);
-- One active block at a time.
create unique index if not exists hrl_blocks_one_active on hrl_blocks (status) where status = 'active';

create table if not exists hrl_plan_rewrites (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  block_id uuid references hrl_blocks(id),
  -- first: the block's first week; logged: after a saved session; missed: a
  -- planned session passed with nothing logged; her_change: she moved or
  -- skipped one; weekly: Sunday's next week.
  trigger text not null check (trigger in ('first','logged','missed','her_change','weekly')),
  trigger_ref text,                                -- the log or session that set it off
  status text not null default 'running' check (status in ('running','applied','failed')),
  from_date date not null,
  to_date date not null,
  note text,                                       -- the coach's few sentences to her
  -- [{ before: session id | null, after: session id | null, date, why, undone? }]
  changes jsonb not null default '[]',
  error text,
  finished_at timestamptz,
  seconds int,
  model text
);
create index if not exists hrl_plan_rewrites_created_idx on hrl_plan_rewrites (created_at desc);

create table if not exists hrl_plan_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  block_id uuid not null references hrl_blocks(id),
  rewrite_id uuid references hrl_plan_rewrites(id),  -- the write that put it here
  date date not null,
  slot int not null default 1 check (slot between 1 and 3),  -- its place in the day
  discipline text not null check (discipline in ('strength','run','activity','rest')),
  title text not null,
  key boolean not null default false,
  minutes int,
  purpose text not null,
  activity text,
  detail text,
  lifts jsonb,                                     -- PlannedLift[] in order
  care jsonb,                                      -- CareDose[]
  -- planned → done | partial | missed; replaced when a rewrite or "put it back" swaps it out
  status text not null default 'planned' check (status in ('planned','done','partial','missed','replaced')),
  log_id uuid,                                     -- the log that did it
  replaced_by uuid references hrl_plan_sessions(id),
  replaced_at timestamptz
);
create index if not exists hrl_plan_sessions_date_idx on hrl_plan_sessions (date, slot);

alter table hrl_blocks enable row level security;
alter table hrl_plan_sessions enable row level security;
alter table hrl_plan_rewrites enable row level security;
