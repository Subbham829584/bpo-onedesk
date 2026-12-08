-- =====================================================================
-- BPO OneDesk — Audit log (who did what, when)
--
-- Applies on top of 20261206000000_account_approval.sql.
-- Idempotent and non-destructive.
--
-- Entries are written by the server (service role) when sensitive things
-- happen: registrations, approvals, rejections, role changes, activation /
-- deactivation, SLA policy changes and deletions. Only Team Leads can read
-- the log, and nobody can edit or delete entries through the API.
-- =====================================================================

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default 'System',
  action text not null,
  target_type text,
  target_id text,
  target_label text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_action_idx on public.audit_log (action, created_at desc);

alter table public.audit_log enable row level security;

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
grant select, insert on public.audit_log to service_role;

drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using ((select public.is_team_lead()));

notify pgrst, 'reload schema';
