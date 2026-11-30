-- ============================================================
-- Profile Facts — "facts first" track for Evolve's profile intelligence.
--
-- Instead of judging opinion fields, the AI pulls out plain FACTS from a
-- user's resume + portfolio (name, work timeline, clients, tools, years…),
-- each with the source it came from, the exact evidence text and how it
-- decided. The team only ticks correct / wrong (+ the right value).
-- Verified facts become the test set and, later, fine-tuning data.
--
--   profile_facts_cohort  users the team is studying (added in the admin tab)
--   profile_facts         one AI extraction run per row (latest = current)
--   profile_fact_checks   the team's verdict per fact, one row per fact path
--
-- Admin-only: RLS on with no policies → service role only (api/admin.js
-- for evolve admins, and the extract-profile-facts edge function).
-- Run in Supabase SQL Editor (or via supabase db push).
-- ============================================================

create table if not exists public.profile_facts_cohort (
  user_id        uuid        primary key references public.profiles(id) on delete cascade,
  added_by_email text,
  added_at       timestamptz not null default now()
);
alter table public.profile_facts_cohort enable row level security;


create table if not exists public.profile_facts (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null references public.profiles(id) on delete cascade,
  facts       jsonb       not null,   -- the extraction, field → { value, status, source, evidence, reasoning } / lists
  sources     jsonb,                  -- what the AI actually got to read (resume/portfolio pages/PDFs/images/links)
  provider    text,
  model       text,
  created_by_email text,
  created_at  timestamptz not null default now()
);
create index if not exists profile_facts_user_idx on public.profile_facts (user_id, created_at desc);
alter table public.profile_facts enable row level security;


create table if not exists public.profile_fact_checks (
  id             uuid        primary key default gen_random_uuid(),
  facts_id       uuid        not null references public.profile_facts(id) on delete cascade,
  user_id        uuid        not null references public.profiles(id) on delete cascade,
  fact_path      text        not null,  -- 'name', 'clients[2]', 'clients[+1732950000]' (an item the AI missed)
  field_key      text        not null,  -- 'name', 'clients' … for per-field accuracy
  verdict        text        not null check (verdict in ('correct', 'wrong', 'missing')),
  correct_value  text,                  -- what it should be (wrong / missing)
  note           text,                  -- optional: why / where
  reviewer_email text,
  updated_at     timestamptz not null default now(),
  unique (facts_id, fact_path)
);
create index if not exists profile_fact_checks_user_idx on public.profile_fact_checks (user_id);
alter table public.profile_fact_checks enable row level security;
