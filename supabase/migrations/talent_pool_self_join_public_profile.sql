-- ============================================================
-- Talent pool: instant join + the published (public) profile
-- Dec 2026 refinements. Run AFTER platform_redesign_talent_pool.sql.
-- Run this in Supabase SQL Editor (or via supabase db push).
--
--   1. Joining the pool no longer waits on an admin. Once a profile has
--      both a portfolio and a resume, the user may move themselves
--      straight to 'approved' (from nothing, or from an old 'review').
--      Rejecting stays admin-only; a rejected person re-adds a file
--      (→ review) and can then join.
--   2. The Network card's own fields: a one-line headline (drafted by the
--      profile-headline edge function from their resume + portfolio, then
--      editable), skills, and a publish switch.
--   3. published_profile(username): what the public page /p/:username
--      shows. Readable by anyone, but only for people in the pool who
--      chose to publish.
--   4. talent_pool_members() also returns the headline and skills, so
--      the Explore list can show them.
-- ============================================================

-- ── 1. instant join ────────────────────────────────────────────────────
create or replace function public.protect_talent_pool_fields()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.talent_pool_status is distinct from old.talent_pool_status then
    if new.talent_pool_status = 'review'
       and (old.talent_pool_status is null or old.talent_pool_status = 'rejected') then
      -- a fresh round: stamp it and clear the last round's decision
      new.talent_pool_applied_at := now();
      new.talent_pool_reason := null;
      new.talent_pool_decided_at := null;
    elsif new.talent_pool_status = 'approved'
       and (old.talent_pool_status is null or old.talent_pool_status = 'review')
       and coalesce(new.portfolio_link, new.portfolio_file_url) is not null
       and coalesce(new.resume_link, new.resume_file_url) is not null then
      -- self-join: no review step for now
      new.talent_pool_applied_at := coalesce(old.talent_pool_applied_at, now());
      new.talent_pool_reason := null;
      new.talent_pool_decided_at := now();
    else
      new.talent_pool_status := old.talent_pool_status;
    end if;
  end if;

  if new.talent_pool_status is not distinct from old.talent_pool_status then
    new.talent_pool_applied_at := old.talent_pool_applied_at;
    new.talent_pool_reason := old.talent_pool_reason;
    new.talent_pool_decided_at := old.talent_pool_decided_at;
  end if;

  return new;
end;
$$;

-- ── 2. the card's own fields ───────────────────────────────────────────
alter table public.profiles
  add column if not exists headline               text,
  add column if not exists headline_generated_at  timestamptz,
  add column if not exists skills                 text[] not null default '{}',
  add column if not exists profile_published      boolean not null default false,
  add column if not exists profile_published_at   timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_headline_len') then
    alter table public.profiles
      add constraint profiles_headline_len check (headline is null or char_length(headline) <= 160);
  end if;
end $$;

-- ── 3. the public page ─────────────────────────────────────────────────
create or replace function public.published_profile(p_username text)
returns table (
  id            uuid,
  username      text,
  name          text,
  avatar_url    text,
  headline      text,
  skills        text[],
  career_stage  text,
  designation   text,
  company       text,
  stream        text,
  school_name   text,
  standard      text,
  design_area   text,
  location      text,
  portfolio     text,
  resume        text
)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.name, p.avatar_url, p.headline, p.skills,
         p.career_stage, p.designation, p.company, p.stream, p.school_name,
         p.standard, p.design_area, p.location,
         coalesce(p.portfolio_link, p.portfolio_file_url),
         coalesce(p.resume_link, p.resume_file_url)
  from public.profiles p
  where p.username = p_username
    and p.profile_published
    and p.talent_pool_status = 'approved'
  limit 1;
$$;

revoke all on function public.published_profile(text) from public;
grant execute on function public.published_profile(text) to anon, authenticated;

-- ── 4. Explore list: add headline + skills ─────────────────────────────
drop function if exists public.talent_pool_members();
create function public.talent_pool_members()
returns table (
  id uuid,
  name text,
  username text,
  avatar_url text,
  career_stage text,
  designation text,
  company text,
  stream text,
  school_name text,
  design_area text,
  portfolio text,
  headline text,
  skills text[],
  published boolean
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.username, p.avatar_url, p.career_stage, p.designation,
         p.company, p.stream, p.school_name, p.design_area,
         coalesce(p.portfolio_link, p.portfolio_file_url),
         p.headline, p.skills, p.profile_published
  from public.profiles p
  where p.talent_pool_status = 'approved'
    and p.id <> auth.uid()
    and exists (
      select 1 from public.profiles me
      where me.id = auth.uid() and me.talent_pool_status = 'approved'
    )
  order by p.talent_pool_decided_at desc nulls last;
$$;

revoke all on function public.talent_pool_members() from public, anon;
grant execute on function public.talent_pool_members() to authenticated;
