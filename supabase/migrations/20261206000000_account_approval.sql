-- =====================================================================
-- BPO OneDesk — Self-registration with Team Lead approval
--
-- Applies on top of 20261205000000_production_hardening.sql.
-- Idempotent and non-destructive: existing accounts keep working
-- (they are marked 'approved').
--
-- Workflow:
--   1. A new person registers on /login (name, email, password).
--   2. Their profile is created as approval_status = 'pending', is_active = false.
--      Row Level Security gives inactive profiles NO access to workspace data.
--   3. A Team Lead approves (and assigns a role) from Team & Access, or rejects.
--   4. Approved users sign in with email + password and see their modules.
-- =====================================================================

alter table public.agent_profiles
  add column if not exists approval_status text not null default 'approved',
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz;

alter table public.agent_profiles drop constraint if exists agent_profiles_approval_status_check;
alter table public.agent_profiles
  add constraint agent_profiles_approval_status_check
  check (approval_status in ('pending', 'approved', 'rejected'));

create index if not exists agent_profiles_approval_idx on public.agent_profiles (approval_status);

-- New auth users: invited accounts (created by a Team Lead through the server)
-- are approved and active. Anything else — including self-registrations —
-- starts as pending and inactive. Role and flags come ONLY from app_metadata,
-- which end users cannot set.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(new.raw_app_meta_data->>'role', 'cx');
  v_invited boolean := coalesce((new.raw_app_meta_data->>'onedesk_invited')::boolean, false);
begin
  if v_role not in ('cx', 'tech', 'process', 'tl') then
    v_role := 'cx';
  end if;

  insert into public.agent_profiles
    (id, email, full_name, role, is_active, approval_status, password_set, invited_by, department, phone)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    v_role,
    v_invited,
    case when v_invited then 'approved' else 'pending' end,
    false,
    nullif(new.raw_app_meta_data->>'invited_by', '')::uuid,
    nullif(new.raw_user_meta_data->>'department', ''),
    nullif(new.raw_user_meta_data->>'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Pending / rejected registrations (name, email, phone) are visible only to
-- the person themselves and to Team Leads — not to every agent.
drop policy if exists profiles_select on public.agent_profiles;
create policy profiles_select on public.agent_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (
      (select public.is_active_agent())
      and (approval_status = 'approved' or (select public.is_team_lead()))
    )
  );

notify pgrst, 'reload schema';
