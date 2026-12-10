-- ============================================================
-- Platform redesign (mobile, Dec 2026)
-- Run this in Supabase SQL Editor (or via supabase db push).
-- Run AFTER profile_verification.sql (uses verification_slots).
--
--   1. career_stage   the "Studying / Working" pick on the welcome screen.
--                     Kept apart from profiles.role on purpose: role ===
--                     'student' gives student pricing (src/lib/membership.js
--                     tierFor), and that still has to be earned with a
--                     student ID at checkout.
--   2. profile details collected by Settings → "Status and details".
--   3. talent pool    apply with portfolio + resume → an admin approves or
--                     rejects (with a reason) → approved people get the
--                     Network tab. The user may book a call from the same
--                     verification_slots the old verification flow uses.
--   4. app_settings   platform-wide switches, readable by everyone and
--                     written only by the admin panel (service role).
--                     ai_profile_building_enabled starts off.
--   5. earn_submissions  posts sent in from "Earn with evolve" for approval.
-- ============================================================

-- ── 1 + 2. welcome-screen pick and profile details ─────────────────────
alter table public.profiles
  add column if not exists career_stage      text check (career_stage in ('student', 'working')),
  add column if not exists career_stage_at   timestamptz,
  add column if not exists company           text,
  add column if not exists experience_years  text,
  add column if not exists design_area       text,
  add column if not exists location          text;

-- ── 3. talent pool ─────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists talent_pool_status      text check (talent_pool_status in ('review', 'approved', 'rejected')),
  add column if not exists talent_pool_reason      text,
  add column if not exists talent_pool_applied_at  timestamptz,
  add column if not exists talent_pool_decided_at  timestamptz,
  add column if not exists talent_pool_slot_id     uuid references public.verification_slots(id) on delete set null;

-- Only two status changes are the user's own: applying (null → review) and
-- re-applying after a rejection (rejected → review). Approving, rejecting,
-- the reason and the decision date are admin-only (service role), the same
-- trust boundary as protect_verification_fields().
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

drop trigger if exists profiles_protect_talent_pool on public.profiles;
create trigger profiles_protect_talent_pool
  before update on public.profiles
  for each row execute function public.protect_talent_pool_fields();

-- The Network tab: other approved designers, readable only by people who
-- are approved themselves. profiles RLS only exposes your own row, so this
-- returns just the public-facing fields through a security definer.
create or replace function public.talent_pool_members()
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
  portfolio text
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.username, p.avatar_url, p.career_stage, p.designation,
         p.company, p.stream, p.school_name, p.design_area,
         coalesce(p.portfolio_link, p.portfolio_file_url)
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

-- ── 4. platform-wide switches ──────────────────────────────────────────
create table if not exists public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

alter table public.app_settings enable row level security;

drop policy if exists "app_settings: read" on public.app_settings;
create policy "app_settings: read"
  on public.app_settings for select
  using (true);
-- no insert/update/delete policy: written by the admin panel (service role)

insert into public.app_settings (key, value)
values ('ai_profile_building_enabled', 'false'::jsonb)
on conflict (key) do nothing;

-- ── 5. Earn with evolve: posts sent in for approval ───────────────────
create table if not exists public.earn_submissions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  platform      text not null,
  format        text not null,
  caption       text,
  video_url     text,
  draft_url     text,
  pdf_url       text,
  image_urls    text[] not null default '{}',
  status        text not null default 'review' check (status in ('review', 'approved', 'rejected')),
  admin_note    text,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);

create index if not exists earn_submissions_user_idx on public.earn_submissions (user_id, created_at desc);

alter table public.earn_submissions enable row level security;

drop policy if exists "earn_submissions: read own" on public.earn_submissions;
create policy "earn_submissions: read own"
  on public.earn_submissions for select
  using (user_id = auth.uid());

-- a user can only send in a new one, in review; the decision is admin-only
drop policy if exists "earn_submissions: insert own" on public.earn_submissions;
create policy "earn_submissions: insert own"
  on public.earn_submissions for insert
  with check (user_id = auth.uid() and status = 'review' and admin_note is null and decided_at is null);

drop policy if exists "earn_submissions: delete own in review" on public.earn_submissions;
create policy "earn_submissions: delete own in review"
  on public.earn_submissions for delete
  using (user_id = auth.uid() and status = 'review');
