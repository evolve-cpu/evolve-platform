-- ============================================================
-- creator_applications migration
-- Run this in Supabase SQL Editor (or via supabase db push).
--
-- Stores "Earn with evolve" creator program applications
-- (/earn-with-evolve/apply). Rows are written ONLY by the
-- `creator-application` edge function using the service role,
-- which also emails the applicant + content@evolvedesign.academy.
-- No anon/authenticated policies: the browser never touches
-- this table directly.
-- ============================================================

create table if not exists public.creator_applications (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  user_id            uuid references auth.users (id) on delete set null,
  email              text not null,
  name               text not null,
  age                integer not null,
  location           text not null,
  describes_you      text not null,
  platforms          text[] not null default '{}',
  profile_links      text not null,
  followers          text not null,
  posting_frequency  text not null,
  primary_followers  text[] not null default '{}',
  recent_post_links  text,
  used_on_evolve     text[] not null default '{}',
  content_types      text[] not null default '{}',
  content_themes     text[] not null default '{}',
  status             text not null default 'new'
);

create index if not exists creator_applications_created_at_idx
  on public.creator_applications (created_at desc);
create index if not exists creator_applications_email_idx
  on public.creator_applications (lower(email));

alter table public.creator_applications enable row level security;
-- intentionally no policies — service role only.
