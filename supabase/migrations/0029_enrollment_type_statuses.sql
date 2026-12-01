-- ============================================================================
-- 0029 — "Before & After" and "Drop-in" as child statuses.
--
-- The owner runs four kinds of enrollment: Full Year (stored as 'active', only
-- its label changed), Summer Camp, Before & After and Drop-in. Both new values
-- count as enrolled; which statuses do is decided in ONE place in the app,
-- `ENROLLED_STATUSES` / `isEnrolled` in src/lib/schedule.ts. A Drop-in child is
-- expected only on the days the owner books (a child_schedule_changes row) —
-- that rule lives in the resolver, not here. Nothing in the database (RLS,
-- functions, constraints) reads children.status, so adding the values is the
-- whole schema change.
--
-- Additive only: no existing row changes. Idempotent: safe to run more than
-- once. `add value` cannot run inside a transaction block on older Postgres,
-- so run this file on its own, BEFORE 0030 and before deploying the app code.
-- ============================================================================

alter type public.child_status add value if not exists 'before_after' before 'waitlist';
alter type public.child_status add value if not exists 'drop_in' before 'waitlist';
