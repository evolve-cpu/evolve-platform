-- ============================================================
-- Talent pool candidates (Admin → "talent pool & platform" → Add candidates)
-- Run this in Supabase SQL Editor (or via supabase db push).
-- Run AFTER talent_pool_self_join_public_profile.sql.
--
-- People who emailed the team about a job or internship. An admin creates
-- their account with portfolio + resume attached, then invites them
-- (api/_talentCandidates.js). One row per person added this way.
--
-- They are NOT in the talent pool until they sign in and tap "Join the
-- pool" themselves: profiles.talent_pool_status stays null until then.
--
--   account_created  true  = we made the account for them
--                    false = they were already on evolve
--   invited_at       last invite email, null = not invited yet
--
-- RLS on, no policies: only the service role (api/admin.js) can use it.
-- ============================================================

create table if not exists public.talent_candidates (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  account_created  boolean not null default false,
  added_by         text,
  invited_at       timestamptz,
  invite_count     integer not null default 0,
  created_at       timestamptz not null default now()
);

alter table public.talent_candidates enable row level security;
