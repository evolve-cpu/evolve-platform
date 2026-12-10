-- ============================================================
-- Earn with evolve inside the platform (Dec 2026)
-- Run AFTER creator_applications.sql and platform_redesign_talent_pool.sql.
--
-- The website form (/earn-with-evolve/apply) is gone: "Join the program"
-- now signs people in and opens /app/earn, where a two-step form joins
-- them. The `creator-application` edge function stores that join in
-- creator_applications (source = 'platform'), stamps
-- profiles.earn_joined_at, and emails the person + content@.
-- ============================================================

-- the platform form asks less than the website did (name and email come
-- from the account; no age / location / "describes you")
alter table public.creator_applications
  alter column age drop not null,
  alter column location drop not null,
  alter column describes_you drop not null,
  add column if not exists source text not null default 'website',
  add column if not exists adult_confirmed boolean;

alter table public.profiles
  add column if not exists earn_joined_at timestamptz;

-- people who already applied on the website count as joined
update public.profiles p
set earn_joined_at = a.created_at
from (
  select distinct on (coalesce(user_id::text, lower(email))) user_id, lower(email) as email, created_at
  from public.creator_applications
  order by coalesce(user_id::text, lower(email)), created_at
) a
where p.earn_joined_at is null
  and (p.id = a.user_id or (a.user_id is null and lower(p.email) = a.email));
