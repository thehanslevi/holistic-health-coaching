-- Every call the app (and its scripts) makes to the Anthropic API: what it was
-- for, the tokens it used, and its cost at list prices. The monthly budget in
-- src/lib/api-usage.ts reads this table before any optional call
-- (2026-11-18: the key's monthly cap was reached by plan-writing dry runs).
create table if not exists hrl_api_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  surface text not null,            -- brief, brief_retry, chat, rewrite, weekly, plan_dry_run, eval, voice_gate, program_review, weekly_review
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  turns int not null default 1,
  seconds int,
  cost_usd numeric(10, 4) not null default 0,
  ok boolean not null default true
);
create index if not exists hrl_api_usage_created_idx on hrl_api_usage (created_at desc);
alter table hrl_api_usage enable row level security;
