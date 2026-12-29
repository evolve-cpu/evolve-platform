-- ============================================================
-- Earn with evolve: a real "reject" next to approve / needs changes
-- Run AFTER platform_redesign_talent_pool.sql. Safe to run twice.
--
-- 'rejected' has always meant "needs changes" here and still does, so
-- existing rows don't move. 'declined' is the new flat no.
-- ============================================================

alter table public.earn_submissions
  drop constraint if exists earn_submissions_status_check;

alter table public.earn_submissions
  add constraint earn_submissions_status_check
  check (status in ('review', 'approved', 'rejected', 'declined'));
