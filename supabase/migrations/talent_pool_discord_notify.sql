-- ============================================================
-- Talent pool → Discord alert (api/_talentPoolDiscord.js)
-- Run this in Supabase SQL Editor (or via supabase db push).
-- Run AFTER talent_pool_self_join_public_profile.sql.
--
-- Stamped by api/admin.js (op "talent_pool_joined") when the "new talent
-- pool profile" message goes to Discord, so each person is announced once.
-- People already in the pool are marked as announced.
-- ============================================================

alter table public.profiles
  add column if not exists talent_pool_notified_at timestamptz;

update public.profiles
set talent_pool_notified_at = now()
where talent_pool_status = 'approved'
  and talent_pool_notified_at is null;
