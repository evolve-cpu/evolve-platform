-- ============================================================
-- Earn with evolve: bank details + post updates (Dec 2026)
-- Run this in Supabase SQL Editor (or via supabase db push).
-- Run AFTER platform_earn_review.sql.
--
--   1. bank_details   where someone's rewards are paid. One row per person,
--                     added from Settings → "Bank details" or from Earn.
--                     Its own table rather than profiles columns, so it can
--                     never travel along with a profile query. Only the
--                     owner and the admin panel (service role) can read it.
--   2. earn_updates   after a post is approved: links to the live post and
--                     screenshots of its reach, as many times as they like.
--   3. notified stamps, so each post and update reaches Discord once
--                     (api/_earnDiscord.js).
-- ============================================================

-- ── 1. bank details ────────────────────────────────────────────────────
create table if not exists public.bank_details (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  account_name    text not null check (char_length(account_name) between 2 and 120),
  bank_name       text not null check (char_length(bank_name) between 2 and 120),
  account_number  text not null check (account_number ~ '^[0-9]{9,18}$'),
  account_type    text not null default 'Savings' check (account_type in ('Savings', 'Current')),
  ifsc            text not null check (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  pan             text not null check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.bank_details enable row level security;

drop policy if exists "bank_details: own" on public.bank_details;
create policy "bank_details: own"
  on public.bank_details for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.bank_details from anon, authenticated;
grant select (user_id, account_name, bank_name, account_number, account_type, ifsc, pan, updated_at)
  on public.bank_details to authenticated;
grant insert (user_id, account_name, bank_name, account_number, account_type, ifsc, pan)
  on public.bank_details to authenticated;
grant update (user_id, account_name, bank_name, account_number, account_type, ifsc, pan)
  on public.bank_details to authenticated;
grant delete on public.bank_details to authenticated;

-- when the owner last saved them
create or replace function public.touch_bank_details()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists bank_details_touch on public.bank_details;
create trigger bank_details_touch
  before insert or update on public.bank_details
  for each row execute function public.touch_bank_details();

-- ── 2. updates on an approved post ─────────────────────────────────────
create table if not exists public.earn_updates (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.earn_submissions(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  links          text[] not null default '{}',
  image_urls     text[] not null default '{}',
  created_at     timestamptz not null default now(),
  notified_at    timestamptz,
  check (cardinality(links) + cardinality(image_urls) between 1 and 40)
);

create index if not exists earn_updates_submission_idx on public.earn_updates (submission_id, created_at desc);
create index if not exists earn_updates_user_idx on public.earn_updates (user_id);

alter table public.earn_updates enable row level security;

drop policy if exists "earn_updates: read own" on public.earn_updates;
create policy "earn_updates: read own"
  on public.earn_updates for select to authenticated
  using (user_id = auth.uid());

-- only on their own post, and only once it's approved
drop policy if exists "earn_updates: insert own" on public.earn_updates;
create policy "earn_updates: insert own"
  on public.earn_updates for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.earn_submissions s
      where s.id = earn_updates.submission_id
        and s.user_id = auth.uid()
        and s.status = 'approved'
    )
  );

revoke all on public.earn_updates from anon, authenticated;
grant select (id, submission_id, user_id, links, image_urls, created_at)
  on public.earn_updates to authenticated;
grant insert (submission_id, user_id, links, image_urls)
  on public.earn_updates to authenticated;

-- ── 3. Discord: new posts, once each ───────────────────────────────────
alter table public.earn_submissions
  add column if not exists discord_notified_at timestamptz;

-- posts from before this went live aren't news
update public.earn_submissions
set discord_notified_at = now()
where discord_notified_at is null;
