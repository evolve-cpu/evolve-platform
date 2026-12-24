-- ============================================================
-- Product updates log (Admin → "product updates")
-- Run this in Supabase SQL Editor (or via supabase db push).
--
-- One row per feature, improvement or fix that went live. Written in
-- src/pages/admn/ProductUpdatesTab.jsx and posted to the team's Discord
-- channel by api/_productUpdatesDiscord.js.
--
--   posted_at  null = draft; set when it goes to Discord, so it posts once
--
-- RLS on, no policies: only the service role (api/admin.js) can use it.
-- ============================================================

create table if not exists public.product_updates (
  id           uuid primary key default gen_random_uuid(),
  released_on  date not null,
  title        text not null check (char_length(title) between 1 and 200),
  summary      text not null default '' check (char_length(summary) <= 3000),
  kind         text not null default 'feature' check (kind in ('feature', 'improvement', 'fix')),
  link         text,
  posted_at    timestamptz,
  posted_by    text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.product_updates enable row level security;
