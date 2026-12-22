-- ============================================================
-- evolve for companies (Dec 2026)
-- Run this in Supabase SQL Editor (or via supabase db push).
-- Run AFTER profile_verification.sql, platform_redesign_talent_pool.sql
-- and talent_pool_self_join_public_profile.sql.
--
-- Hiring teams sign in at /companies (shared as a link for now; the
-- corporate page on the website will point there later) and use the app
-- at /companies/app.
--
--   1. profiles.account_type   'company' for people who signed up from
--      /companies. They still get a profiles row (verification_slots and
--      event_registrations point at profiles), but no username, no trial
--      and no student welcome email (src/context/AuthContext.jsx).
--   2. companies + company_members   one company per person for now.
--      Created only through create_company(), which refuses personal
--      inboxes (gmail, yahoo, ...). Verification fields are admin-only.
--   3. company_clients / company_testimonials   shown on the company home.
--   4. company_shortlist   the hearts in Network.
--   5. company_intro_requests   "Request intro". evolve passes it on to the
--      designer (admin → companies) and shares contact details only if they
--      say yes. Waits as 'on_hold' until the company is verified.
--   6. company_book_call(slot)   books a verification call from the same
--      verification_slots the admin team already publishes.
--   7. company_talent_pool()   the Network list: approved talent-pool
--      designers, for signed-in company members only.
--   8. company-assets storage bucket   logos and photos.
-- ============================================================

-- ── 1. account type ────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists account_type text check (account_type in ('company'));

-- personal inboxes can't create a company (kept in step with
-- src/pages/companies/lib.js FREE_DOMAINS)
create or replace function public.is_free_email_domain(p_email text)
returns boolean language sql immutable as $$
  select lower(split_part(coalesce(p_email, ''), '@', 2)) = any (array[
    'gmail.com','googlemail.com','yahoo.com','yahoo.co.in','yahoo.in','outlook.com','hotmail.com',
    'icloud.com','me.com','proton.me','protonmail.com','aol.com','live.com','msn.com',
    'rediffmail.com','zoho.com','zohomail.in','gmx.com','yandex.com','mail.com'
  ]);
$$;

-- ── 2. companies ───────────────────────────────────────────────────────
create table if not exists public.companies (
  id                    uuid        primary key default gen_random_uuid(),
  name                  text        not null check (char_length(name) between 1 and 120),
  website               text        check (website is null or char_length(website) <= 200),
  team_size             text        check (team_size is null or team_size in ('1–10','11–50','51–200','201–1,000','1,000+')),
  about                 text        check (about is null or char_length(about) <= 600),
  about_ai              boolean     not null default false,
  logo_url              text,
  verification_status   text        not null default 'none' check (verification_status in ('none','booked','verified')),
  verification_slot_id  uuid        references public.verification_slots(id) on delete set null,
  verified_at           timestamptz,
  admin_note            text,
  created_by            uuid        references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table if not exists public.company_members (
  company_id  uuid        not null references public.companies(id) on delete cascade,
  user_id     uuid        not null references auth.users(id) on delete cascade,
  full_name   text        check (full_name is null or char_length(full_name) <= 120),
  job_title   text        check (job_title is null or char_length(job_title) <= 120),
  email       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  primary key (company_id, user_id)
);
-- one company per person for now
create unique index if not exists company_members_user_key on public.company_members (user_id);

-- the caller's company, or null. security definer so policies can use it
-- without recursing through company_members' own RLS.
create or replace function public.my_company_id()
returns uuid language sql stable security definer set search_path = public as $$
  select company_id from public.company_members where user_id = auth.uid() limit 1;
$$;
revoke all on function public.my_company_id() from public, anon;
grant execute on function public.my_company_id() to authenticated;

alter table public.companies enable row level security;
alter table public.company_members enable row level security;

drop policy if exists "companies: members read" on public.companies;
create policy "companies: members read" on public.companies
  for select using (id = public.my_company_id());

drop policy if exists "companies: members update" on public.companies;
create policy "companies: members update" on public.companies
  for update using (id = public.my_company_id()) with check (id = public.my_company_id());
-- no insert/delete policy: create_company() / company_delete_self()

drop policy if exists "company_members: read own company" on public.company_members;
create policy "company_members: read own company" on public.company_members
  for select using (company_id = public.my_company_id());

drop policy if exists "company_members: update self" on public.company_members;
create policy "company_members: update self" on public.company_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and company_id = public.my_company_id());

-- verification and the admin note are the admin team's (service role);
-- company_book_call() sets 'booked' through the bypass flag below
create or replace function public.protect_company_fields()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if auth.role() = 'service_role' or current_setting('evolve.company_rpc', true) = '1' then
    if new.verification_status = 'verified' and old.verification_status <> 'verified' then
      new.verified_at := coalesce(new.verified_at, now());
    end if;
    return new;
  end if;
  new.verification_status  := old.verification_status;
  new.verification_slot_id := old.verification_slot_id;
  new.verified_at          := old.verified_at;
  new.admin_note           := old.admin_note;
  new.created_by           := old.created_by;
  new.created_at           := old.created_at;
  return new;
end;
$$;

drop trigger if exists companies_protect on public.companies;
create trigger companies_protect before update on public.companies
  for each row execute function public.protect_company_fields();

create or replace function public.create_company(
  p_name text, p_website text, p_team_size text, p_full_name text, p_job_title text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_co    uuid;
begin
  if v_uid is null then raise exception 'Sign in again to do this.'; end if;
  select email into v_email from auth.users where id = v_uid;
  if public.is_free_email_domain(v_email) then
    raise exception 'Use your work email. Personal inboxes can’t sign up.';
  end if;
  select company_id into v_co from public.company_members where user_id = v_uid;
  if v_co is not null then return v_co; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Add your company name'; end if;

  -- verification_slots / event_registrations point at profiles
  insert into public.profiles (id, email, name, account_type)
  values (v_uid, v_email, nullif(trim(p_full_name), ''), 'company')
  on conflict (id) do nothing;

  insert into public.companies (name, website, team_size, created_by)
  values (trim(p_name), nullif(trim(p_website), ''), nullif(p_team_size, ''), v_uid)
  returning id into v_co;

  insert into public.company_members (company_id, user_id, full_name, job_title, email)
  values (v_co, v_uid, nullif(trim(p_full_name), ''), nullif(trim(p_job_title), ''), v_email);

  return v_co;
end;
$$;
revoke all on function public.create_company(text, text, text, text, text) from public, anon;
grant execute on function public.create_company(text, text, text, text, text) to authenticated;

-- ── 3. clients and testimonials ────────────────────────────────────────
create table if not exists public.company_clients (
  id          uuid        primary key default gen_random_uuid(),
  company_id  uuid        not null references public.companies(id) on delete cascade,
  name        text        not null check (char_length(name) between 1 and 120),
  website     text        check (website is null or char_length(website) <= 200),
  created_at  timestamptz not null default now()
);
create index if not exists company_clients_company_idx on public.company_clients (company_id, created_at);

create table if not exists public.company_testimonials (
  id          uuid        primary key default gen_random_uuid(),
  company_id  uuid        not null references public.companies(id) on delete cascade,
  quote       text        not null check (char_length(quote) between 1 and 240),
  name        text        not null check (char_length(name) between 1 and 120),
  role        text        check (role is null or char_length(role) <= 160),
  created_at  timestamptz not null default now()
);
create index if not exists company_testimonials_company_idx on public.company_testimonials (company_id, created_at);

-- ── 4. shortlist ───────────────────────────────────────────────────────
create table if not exists public.company_shortlist (
  company_id   uuid        not null references public.companies(id) on delete cascade,
  designer_id  uuid        not null references public.profiles(id) on delete cascade,
  added_by     uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (company_id, designer_id)
);

do $$
declare t text;
begin
  foreach t in array array['company_clients','company_testimonials','company_shortlist'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: own company" on public.%I', t, t);
    execute format(
      'create policy "%s: own company" on public.%I for all using (company_id = public.my_company_id()) with check (company_id = public.my_company_id())',
      t, t);
  end loop;
end $$;

-- ── 5. intro requests ──────────────────────────────────────────────────
create table if not exists public.company_intro_requests (
  id            uuid        primary key default gen_random_uuid(),
  company_id    uuid        not null references public.companies(id) on delete cascade,
  designer_id   uuid        not null references public.profiles(id) on delete cascade,
  requested_by  uuid        references auth.users(id) on delete set null,
  kind          text        not null check (kind in ('Internship','Freelance','Full-time','Just a chat')),
  message       text        not null check (char_length(message) between 10 and 300),
  -- on_hold: company not verified yet · new: for evolve to pass on ·
  -- passed_on: sent to the designer · accepted / declined: their answer
  status        text        not null default 'new' check (status in ('on_hold','new','passed_on','accepted','declined')),
  admin_note    text,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  unique (company_id, designer_id)
);
create index if not exists company_intro_requests_status_idx on public.company_intro_requests (status, created_at desc);

alter table public.company_intro_requests enable row level security;

drop policy if exists "company_intro_requests: read own company" on public.company_intro_requests;
create policy "company_intro_requests: read own company" on public.company_intro_requests
  for select using (company_id = public.my_company_id());

drop policy if exists "company_intro_requests: insert own company" on public.company_intro_requests;
create policy "company_intro_requests: insert own company" on public.company_intro_requests
  for insert with check (company_id = public.my_company_id() and requested_by = auth.uid());
-- no update/delete for companies: the admin team moves them along

-- the status on a new request depends on verification, never on the client
create or replace function public.intro_request_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  new.status := case
    when (select verification_status from public.companies where id = new.company_id) = 'verified' then 'new'
    else 'on_hold' end;
  new.admin_note := null;
  new.decided_at := null;
  new.created_at := now();
  -- only approved talent-pool designers can be asked
  if not exists (select 1 from public.profiles where id = new.designer_id and talent_pool_status = 'approved') then
    raise exception 'This designer isn’t taking intros right now';
  end if;
  return new;
end;
$$;

drop trigger if exists company_intro_requests_rules on public.company_intro_requests;
create trigger company_intro_requests_rules before insert on public.company_intro_requests
  for each row execute function public.intro_request_rules();

-- once a company is verified, its held requests go to the admin queue
create or replace function public.release_held_intros()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.verification_status = 'verified' and old.verification_status <> 'verified' then
    update public.company_intro_requests set status = 'new'
    where company_id = new.id and status = 'on_hold';
  end if;
  return new;
end;
$$;

drop trigger if exists companies_release_held_intros on public.companies;
create trigger companies_release_held_intros after update on public.companies
  for each row execute function public.release_held_intros();

-- ── 6. verification call ───────────────────────────────────────────────
create or replace function public.company_book_call(p_slot uuid)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_co    uuid := public.my_company_id();
  v_old   uuid;
  v_start timestamptz;
begin
  if v_co is null then raise exception 'Set up your company first'; end if;
  if (select verification_status from public.companies where id = v_co) = 'verified' then
    raise exception 'Your company is already verified';
  end if;

  update public.verification_slots
     set is_booked = true, booked_by = v_uid
   where id = p_slot and is_booked = false and starts_at > now()
  returning starts_at into v_start;
  if v_start is null then raise exception 'That time was just taken. Pick another.'; end if;

  select verification_slot_id into v_old from public.companies where id = v_co;
  if v_old is not null and v_old <> p_slot then
    update public.verification_slots set is_booked = false, booked_by = null
     where id = v_old and booked_by = v_uid;
  end if;

  perform set_config('evolve.company_rpc', '1', true);
  update public.companies
     set verification_status = 'booked', verification_slot_id = p_slot
   where id = v_co;
  perform set_config('evolve.company_rpc', '', true);
  return v_start;
end;
$$;
revoke all on function public.company_book_call(uuid) from public, anon;
grant execute on function public.company_book_call(uuid) to authenticated;

-- the booked call's time (the slot row itself is visible to whoever booked)
create or replace function public.company_call_time()
returns timestamptz language sql stable security definer set search_path = public as $$
  select s.starts_at from public.companies c
  join public.verification_slots s on s.id = c.verification_slot_id
  where c.id = public.my_company_id();
$$;
revoke all on function public.company_call_time() from public, anon;
grant execute on function public.company_call_time() to authenticated;

-- "Delete account": drop the company when the last member leaves, free the
-- booked slot. The auth user itself is deleted by api/admin.js delete_account.
create or replace function public.company_delete_self()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_co  uuid := public.my_company_id();
begin
  if v_co is null then return; end if;
  delete from public.company_members where company_id = v_co and user_id = v_uid;
  if not exists (select 1 from public.company_members where company_id = v_co) then
    update public.verification_slots s set is_booked = false, booked_by = null
      from public.companies c
     where c.id = v_co and s.id = c.verification_slot_id and s.starts_at > now();
    delete from public.companies where id = v_co;
  end if;
end;
$$;
revoke all on function public.company_delete_self() from public, anon;
grant execute on function public.company_delete_self() to authenticated;

-- ── 7. Network ─────────────────────────────────────────────────────────
-- Approved talent-pool designers. No email, phone or resume: contact
-- details are shared by evolve only after the designer accepts an intro.
-- The portfolio link is only given out for people who published their page.
create or replace function public.company_talent_pool()
returns table (
  id            uuid,
  name          text,
  username      text,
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
  published     boolean,
  portfolio     text,
  joined_at     timestamptz
)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.username, p.avatar_url, p.headline, p.skills,
         p.career_stage, p.designation, p.company, p.stream, p.school_name,
         p.standard, p.design_area, p.location, p.profile_published,
         case when p.profile_published then coalesce(p.portfolio_link, p.portfolio_file_url) end,
         p.talent_pool_decided_at
  from public.profiles p
  where p.talent_pool_status = 'approved'
    and p.id <> auth.uid()
    and public.my_company_id() is not null
  order by p.talent_pool_decided_at desc nulls last;
$$;
revoke all on function public.company_talent_pool() from public, anon;
grant execute on function public.company_talent_pool() to authenticated;

-- ── 8. logos and photos ────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('company-assets', 'company-assets', true)
on conflict (id) do nothing;

-- files live under <user id>/...
drop policy if exists "company-assets: upload own" on storage.objects;
create policy "company-assets: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'company-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "company-assets: update own" on storage.objects;
create policy "company-assets: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'company-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "company-assets: delete own" on storage.objects;
create policy "company-assets: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'company-assets' and (storage.foldername(name))[1] = auth.uid()::text);
