-- ============================================================
-- Earn with evolve: approve / ask for changes straight from the email
-- Run AFTER platform_redesign_talent_pool.sql.
--
-- Every submission gets a secret review_token. The content@ email links
-- to /earn-review/:id?t=<token> (api/_earnReview.js), which can approve or
-- ask for changes without signing in to the admin panel.
-- The token must never reach the creator, so the browser roles lose
-- column access to it (they keep every other column).
-- ============================================================

alter table public.earn_submissions
  add column if not exists review_token uuid not null default gen_random_uuid();

revoke select on public.earn_submissions from anon, authenticated;
grant select (id, user_id, platform, format, caption, video_url, draft_url, pdf_url,
              image_urls, status, admin_note, created_at, decided_at)
  on public.earn_submissions to authenticated;

revoke insert on public.earn_submissions from anon, authenticated;
grant insert (user_id, platform, format, caption, video_url, draft_url, pdf_url, image_urls)
  on public.earn_submissions to authenticated;
