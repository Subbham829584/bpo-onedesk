-- =====================================================================
-- BPO OneDesk — Production hardening migration
--
-- Applies on top of 20261204000000_initial_schema.sql.
--
-- * Idempotent: safe to run more than once.
-- * Non-destructive: no tables, columns or rows are dropped. Legacy
--   "label" columns (timestamp_label, created_at_label, assignee, …) are
--   kept and given defaults; the app now reads the new typed columns.
--
-- What it does:
--   1. Grants table privileges to the API roles (the missing grants were
--      why every Supabase query previously failed with 42501).
--   2. Extends agent_profiles (profile fields, activation, password_set).
--   3. Adds ownership / assignment / real timestamp columns to every
--      workspace table, plus triggers that maintain them server-side.
--   4. Adds qa_audits and sla_policies tables.
--   5. Adds private rate-limit + OTP tracking used by the auth flow.
--   6. Replaces the blanket "Authenticated full access" RLS policies with
--      role-aware policies that require an active, invited agent.
--   7. Adds reporting RPCs (team_metrics, activity_trend, sla_summary).
--   8. Enables Realtime on workspace tables.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Schema-level privileges
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Agent profiles
-- ---------------------------------------------------------------------
do $$
declare
  v_is_new boolean;
begin
  select not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'agent_profiles' and column_name = 'is_active'
  ) into v_is_new;

  alter table public.agent_profiles
    add column if not exists employee_id text,
    add column if not exists department text,
    add column if not exists shift text,
    add column if not exists phone text,
    add column if not exists location text,
    add column if not exists skills text,
    add column if not exists bio text,
    add column if not exists password_set boolean not null default false,
    add column if not exists is_active boolean not null default false,
    add column if not exists invited_by uuid references auth.users(id) on delete set null,
    add column if not exists updated_at timestamptz not null default now(),
    add column if not exists last_seen_at timestamptz;

  -- Backfill profiles for any auth users that never got one.
  insert into public.agent_profiles (id, email, full_name, role)
  select u.id,
         lower(u.email),
         coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1)),
         case when u.raw_user_meta_data->>'role' in ('cx','tech','process','tl')
              then u.raw_user_meta_data->>'role' else 'cx' end
  from auth.users u
  where u.email is not null
  on conflict (id) do nothing;

  -- Accounts that existed before this migration were created through the
  -- previous app flow: keep them usable.
  if v_is_new then
    update public.agent_profiles set is_active = true;
  end if;

  -- Users who already have a password in Supabase Auth skip the
  -- first-login OTP + create-password step.
  update public.agent_profiles p
     set password_set = true
    from auth.users u
   where u.id = p.id
     and coalesce(u.encrypted_password, '') <> ''
     and p.password_set = false;
end $$;

alter table public.agent_profiles drop constraint if exists agent_profiles_status_check;
alter table public.agent_profiles
  add constraint agent_profiles_status_check
  check (status in ('Online', 'On Call', 'Break', 'Busy', 'Offline'));

create sequence if not exists public.employee_number_seq start 1001;
alter table public.agent_profiles
  alter column employee_id set default ('EMP-' || nextval('public.employee_number_seq')::text);
update public.agent_profiles
   set employee_id = 'EMP-' || nextval('public.employee_number_seq')::text
 where employee_id is null;

-- New auth users get a profile. Role and activation come ONLY from
-- app_metadata (settable by the service role, never by the end user), so a
-- self-service sign-up via the public API can never become an active agent
-- or pick its own role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(new.raw_app_meta_data->>'role', 'cx');
begin
  if v_role not in ('cx', 'tech', 'process', 'tl') then
    v_role := 'cx';
  end if;

  insert into public.agent_profiles (id, email, full_name, role, is_active, password_set, invited_by, department)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    v_role,
    coalesce((new.raw_app_meta_data->>'onedesk_invited')::boolean, false),
    false,
    nullif(new.raw_app_meta_data->>'invited_by', '')::uuid,
    nullif(new.raw_user_meta_data->>'department', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.agent_profiles set email = lower(new.email) where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- 3. Authorization helpers (used by RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_active_agent()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.agent_profiles p
    where p.id = auth.uid() and p.is_active and p.password_set
  );
$$;

create or replace function public.current_agent_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.agent_profiles p
  where p.id = auth.uid() and p.is_active and p.password_set;
$$;

create or replace function public.is_team_lead()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_agent_role() = 'tl', false);
$$;

create or replace function public.has_any_role(roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_agent_role() = any (roles), false);
$$;

create or replace function public.current_agent_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.full_name from public.agent_profiles p where p.id = auth.uid();
$$;

revoke execute on function public.is_active_agent() from public, anon;
revoke execute on function public.current_agent_role() from public, anon;
revoke execute on function public.is_team_lead() from public, anon;
revoke execute on function public.has_any_role(text[]) from public, anon;
revoke execute on function public.current_agent_name() from public, anon;
grant execute on function public.is_active_agent() to authenticated, service_role;
grant execute on function public.current_agent_role() to authenticated, service_role;
grant execute on function public.is_team_lead() to authenticated, service_role;
grant execute on function public.has_any_role(text[]) to authenticated, service_role;
grant execute on function public.current_agent_name() to authenticated, service_role;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists agent_profiles_touch on public.agent_profiles;
create trigger agent_profiles_touch before update on public.agent_profiles
  for each row execute function public.touch_updated_at();

-- Keeps the denormalised customer_name column in sync with customers.name.
create or replace function public.fill_customer_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.customer_id is null then
    new.customer_name := null;
  else
    select c.name into new.customer_name from public.customers c where c.id = new.customer_id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Customers & orders
-- ---------------------------------------------------------------------
alter table public.customers
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.customers alter column id set default gen_random_uuid()::text;
alter table public.customers alter column phone set default '';
alter table public.customers alter column joined_at set default to_char(now(), 'YYYY-MM-DD');

drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

create or replace function public.propagate_customer_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    update public.conversations   set customer_name = new.name where customer_id = new.id;
    update public.calls           set customer_name = new.name where customer_id = new.id;
    update public.tickets         set customer_name = new.name where customer_id = new.id;
    update public.notes           set customer_name = new.name where customer_id = new.id;
    update public.remote_sessions set customer_name = new.name where customer_id = new.id;
    update public.password_resets set customer_name = new.name where customer_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists customers_propagate_name on public.customers;
create trigger customers_propagate_name after update of name on public.customers
  for each row execute function public.propagate_customer_name();

alter table public.customer_orders
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default now();

create index if not exists customers_created_at_idx on public.customers (created_at desc);
create index if not exists customers_email_idx on public.customers (lower(email));
create index if not exists customer_orders_customer_idx on public.customer_orders (customer_id);

-- ---------------------------------------------------------------------
-- 5. Conversations & messages
-- ---------------------------------------------------------------------
do $$
declare
  v_is_new boolean;
begin
  select not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'conversations' and column_name = 'last_activity_at'
  ) into v_is_new;

  alter table public.conversations
    add column if not exists assigned_to uuid references public.agent_profiles(id) on delete set null,
    add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
    add column if not exists follow_up_due timestamptz,
    add column if not exists last_activity_at timestamptz not null default now();

  -- One-time backfill: real activity time for legacy rows.
  if v_is_new then
    update public.conversations c
       set last_activity_at = coalesce(
         (select max(m.created_at) from public.conversation_messages m where m.conversation_id = c.id),
         c.created_at);
  end if;
end $$;
alter table public.conversations alter column id set default gen_random_uuid()::text;
alter table public.conversations alter column assignee set default '';
alter table public.conversations alter column unread set default false;

drop trigger if exists conversations_fill_customer on public.conversations;
create trigger conversations_fill_customer before insert or update of customer_id on public.conversations
  for each row execute function public.fill_customer_name();

alter table public.conversation_messages
  add column if not exists author_id uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists delivery_status text not null default 'not_applicable';
alter table public.conversation_messages alter column id set default gen_random_uuid()::text;
alter table public.conversation_messages alter column timestamp_label set default '';
alter table public.conversation_messages drop constraint if exists conversation_messages_delivery_status_check;
alter table public.conversation_messages
  add constraint conversation_messages_delivery_status_check
  check (delivery_status in ('not_applicable', 'sent', 'failed', 'not_configured'));

-- New message => bump activity, flag unread for inbound customer messages,
-- and reopen resolved threads when the customer writes again.
create or replace function public.on_conversation_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations c
     set last_activity_at = new.created_at,
         unread = case when new.sender = 'customer' then true
                       when new.sender = 'agent' and not new.is_internal_note then false
                       else c.unread end,
         status = case when new.sender = 'customer' and c.status = 'resolved' then 'open' else c.status end
   where c.id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists conversation_messages_after_insert on public.conversation_messages;
create trigger conversation_messages_after_insert after insert on public.conversation_messages
  for each row execute function public.on_conversation_message();

create index if not exists conversations_activity_idx on public.conversations (last_activity_at desc);
create index if not exists conversations_customer_idx on public.conversations (customer_id);
create index if not exists conversations_assigned_idx on public.conversations (assigned_to);
create index if not exists conversation_messages_conv_idx on public.conversation_messages (conversation_id, created_at);
create index if not exists conversation_messages_author_idx on public.conversation_messages (author_id, created_at);

-- ---------------------------------------------------------------------
-- 6. Calls
-- ---------------------------------------------------------------------
alter table public.calls
  add column if not exists agent_id uuid references public.agent_profiles(id) on delete set null default auth.uid();
alter table public.calls alter column id set default gen_random_uuid()::text;

drop trigger if exists calls_fill_customer on public.calls;
create trigger calls_fill_customer before insert or update of customer_id on public.calls
  for each row execute function public.fill_customer_name();

create index if not exists calls_created_idx on public.calls (created_at desc);
create index if not exists calls_agent_idx on public.calls (agent_id, created_at);
create index if not exists calls_customer_idx on public.calls (customer_id);

-- ---------------------------------------------------------------------
-- 7. SLA policies, tickets & ticket history
-- ---------------------------------------------------------------------
create table if not exists public.sla_policies (
  priority text primary key check (priority in ('Low', 'Medium', 'High', 'Critical')),
  resolution_minutes integer not null check (resolution_minutes > 0),
  updated_at timestamptz not null default now()
);

-- Configuration defaults (the values the app previously hard-coded).
insert into public.sla_policies (priority, resolution_minutes) values
  ('Critical', 15), ('High', 45), ('Medium', 120), ('Low', 240)
on conflict (priority) do nothing;

drop trigger if exists sla_policies_touch on public.sla_policies;
create trigger sla_policies_touch before update on public.sla_policies
  for each row execute function public.touch_updated_at();

alter table public.tickets
  add column if not exists assigned_to uuid references public.agent_profiles(id) on delete set null,
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists sla_due_at timestamptz,
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references public.agent_profiles(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

create sequence if not exists public.ticket_number_seq start 1001;
select setval(
  'public.ticket_number_seq',
  greatest(
    1000,
    coalesce((select max(ticket_number::bigint) from public.tickets where ticket_number ~ '^[0-9]{1,15}$'), 1000),
    (select last_value from public.ticket_number_seq)
  )
);
alter table public.tickets alter column id set default gen_random_uuid()::text;
alter table public.tickets alter column ticket_number set default nextval('public.ticket_number_seq')::text;
alter table public.tickets alter column assignee set default '';

do $$
begin
  create unique index if not exists tickets_ticket_number_key on public.tickets (ticket_number);
exception when unique_violation then
  raise notice 'Duplicate ticket numbers exist; unique index tickets_ticket_number_key not created.';
end $$;

-- Legacy rows: derive a due time from the stored minutes.
update public.tickets
   set sla_due_at = created_at + make_interval(mins => greatest(sla_minutes_left, 0))
 where sla_due_at is null;

create or replace function public.tickets_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minutes integer;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    select resolution_minutes into v_minutes from public.sla_policies where priority = new.priority;
    new.sla_due_at := coalesce(new.sla_due_at, now() + make_interval(mins => coalesce(v_minutes, 120)));
    new.escalated := coalesce(new.escalated, false) or new.priority = 'Critical';
    if new.status = 'Resolved' then
      new.resolved_at := now();
      new.resolved_by := auth.uid();
    end if;
  else
    new.updated_at := now();
    if new.priority is distinct from old.priority and new.status <> 'Resolved' then
      select resolution_minutes into v_minutes from public.sla_policies where priority = new.priority;
      new.sla_due_at := old.created_at + make_interval(mins => coalesce(v_minutes, 120));
    end if;
    if new.status = 'Resolved' and old.status <> 'Resolved' then
      new.resolved_at := now();
      new.resolved_by := auth.uid();
    elsif new.status <> 'Resolved' and old.status = 'Resolved' then
      new.resolved_at := null;
      new.resolved_by := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tickets_before_write on public.tickets;
create trigger tickets_before_write before insert or update on public.tickets
  for each row execute function public.tickets_before_write();

drop trigger if exists tickets_fill_customer on public.tickets;
create trigger tickets_fill_customer before insert or update of customer_id on public.tickets
  for each row execute function public.fill_customer_name();

alter table public.ticket_history
  add column if not exists actor_id uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists kind text not null default 'event';
alter table public.ticket_history alter column id set default gen_random_uuid()::text;
alter table public.ticket_history alter column timestamp_label set default '';
alter table public.ticket_history drop constraint if exists ticket_history_kind_check;
alter table public.ticket_history
  add constraint ticket_history_kind_check check (kind in ('event', 'comment'));

-- Actor name always comes from the authenticated profile (cannot be spoofed).
create or replace function public.ticket_history_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.actor := coalesce(public.current_agent_name(), new.actor, 'Agent');
    new.actor_id := auth.uid();
  else
    new.actor := coalesce(new.actor, 'System');
  end if;
  return new;
end;
$$;

drop trigger if exists ticket_history_before_insert on public.ticket_history;
create trigger ticket_history_before_insert before insert on public.ticket_history
  for each row execute function public.ticket_history_before_insert();

-- Server-side audit trail: every ticket change is recorded automatically.
create or replace function public.tickets_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := coalesce(public.current_agent_name(), 'System');
  v_uid uuid := auth.uid();
  v_name text;
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, format('Ticket #%s created (%s priority)', new.ticket_number, new.priority), v_actor, v_uid, 'event');
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, format('Status changed from %s to %s', old.status, new.status), v_actor, v_uid, 'event');
  end if;
  if new.priority is distinct from old.priority then
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, format('Priority changed from %s to %s', old.priority, new.priority), v_actor, v_uid, 'event');
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    select full_name into v_name from public.agent_profiles where id = new.assigned_to;
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, 'Assigned to ' || coalesce(v_name, 'Unassigned'), v_actor, v_uid, 'event');
  end if;
  if new.escalated is distinct from old.escalated then
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, case when new.escalated then 'Escalated to Tier 2 / Team Lead' else 'Escalation cleared' end, v_actor, v_uid, 'event');
  end if;
  if new.subject is distinct from old.subject or new.description is distinct from old.description
     or new.category is distinct from old.category then
    insert into public.ticket_history (ticket_id, action, actor, actor_id, kind)
    values (new.id, 'Ticket details edited', v_actor, v_uid, 'event');
  end if;
  return new;
end;
$$;

drop trigger if exists tickets_audit on public.tickets;
create trigger tickets_audit after insert or update on public.tickets
  for each row execute function public.tickets_audit();

create index if not exists tickets_created_idx on public.tickets (created_at desc);
create index if not exists tickets_status_idx on public.tickets (status);
create index if not exists tickets_customer_idx on public.tickets (customer_id);
create index if not exists tickets_assigned_idx on public.tickets (assigned_to);
create index if not exists tickets_resolved_idx on public.tickets (resolved_by, resolved_at);
create index if not exists ticket_history_ticket_idx on public.ticket_history (ticket_id, created_at);

-- ---------------------------------------------------------------------
-- 8. Notes, SOPs, error codes, remote sessions, password resets, templates
-- ---------------------------------------------------------------------
alter table public.notes
  add column if not exists author_id uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.notes alter column id set default gen_random_uuid()::text;

create or replace function public.notes_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.author := coalesce(public.current_agent_name(), new.author, 'Agent');
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists notes_before_write on public.notes;
create trigger notes_before_write before insert or update on public.notes
  for each row execute function public.notes_before_write();

drop trigger if exists notes_fill_customer on public.notes;
create trigger notes_fill_customer before insert or update of customer_id on public.notes
  for each row execute function public.fill_customer_name();

create index if not exists notes_created_idx on public.notes (created_at desc);
create index if not exists notes_author_idx on public.notes (author_id);
create index if not exists notes_customer_idx on public.notes (customer_id);
create index if not exists notes_ticket_idx on public.notes (ticket_id);

alter table public.sops
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists last_updated_at timestamptz not null default now();
alter table public.sops alter column id set default gen_random_uuid()::text;
alter table public.sops alter column updated_at set default '';

create or replace function public.sops_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.last_updated_at := now();
  return new;
end;
$$;

drop trigger if exists sops_touch on public.sops;
create trigger sops_touch before update on public.sops
  for each row execute function public.sops_touch();

alter table public.error_codes
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists error_codes_touch on public.error_codes;
create trigger error_codes_touch before update on public.error_codes
  for each row execute function public.touch_updated_at();

alter table public.remote_sessions
  add column if not exists agent_id uuid references public.agent_profiles(id) on delete set null default auth.uid(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.remote_sessions alter column id set default gen_random_uuid()::text;
alter table public.remote_sessions alter column agent set default '';

drop trigger if exists remote_sessions_touch on public.remote_sessions;
create trigger remote_sessions_touch before update on public.remote_sessions
  for each row execute function public.touch_updated_at();
drop trigger if exists remote_sessions_fill_customer on public.remote_sessions;
create trigger remote_sessions_fill_customer before insert or update of customer_id on public.remote_sessions
  for each row execute function public.fill_customer_name();
create index if not exists remote_sessions_created_idx on public.remote_sessions (created_at desc);

alter table public.password_resets
  add column if not exists requested_by uuid references public.agent_profiles(id) on delete set null default auth.uid(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.password_resets alter column id set default gen_random_uuid()::text;

drop trigger if exists password_resets_touch on public.password_resets;
create trigger password_resets_touch before update on public.password_resets
  for each row execute function public.touch_updated_at();
drop trigger if exists password_resets_fill_customer on public.password_resets;
create trigger password_resets_fill_customer before insert or update of customer_id on public.password_resets
  for each row execute function public.fill_customer_name();
create index if not exists password_resets_created_idx on public.password_resets (created_at desc);

alter table public.email_templates
  add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.email_templates alter column id set default gen_random_uuid()::text;

drop trigger if exists email_templates_touch on public.email_templates;
create trigger email_templates_touch before update on public.email_templates
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 9. QA audits
-- ---------------------------------------------------------------------
create table if not exists public.qa_audits (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  auditor_id uuid references public.agent_profiles(id) on delete set null default auth.uid(),
  reference_type text not null check (reference_type in ('Call', 'Ticket', 'Email')),
  reference_id text not null default '',
  greeting_score integer not null check (greeting_score between 0 and 20),
  kyc_score integer not null check (kyc_score between 0 and 20),
  sop_score integer not null check (sop_score between 0 and 25),
  communication_score integer not null check (communication_score between 0 and 20),
  disposition_score integer not null check (disposition_score between 0 and 15),
  total_score integer generated always as
    (greeting_score + kyc_score + sop_score + communication_score + disposition_score) stored,
  feedback text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists qa_audits_touch on public.qa_audits;
create trigger qa_audits_touch before update on public.qa_audits
  for each row execute function public.touch_updated_at();
create index if not exists qa_audits_agent_idx on public.qa_audits (agent_id, created_at desc);

-- ---------------------------------------------------------------------
-- 10. Private auth hardening: rate limits + OTP tracking
--     (schema "private" is not exposed through the Data API)
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits integer not null
);

create table if not exists private.otp_requests (
  email text primary key,
  purpose text not null,
  sent_at timestamptz not null,
  attempts integer not null default 0
);

-- Fixed-window limiter. Returns true when the call is allowed.
create or replace function public.consume_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into private.rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update
    set hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;

  -- Opportunistic cleanup of stale keys.
  if random() < 0.01 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_hits <= p_limit;
end;
$$;

-- Records an OTP send. Returns 0 when a send may proceed, otherwise the
-- number of seconds the caller must wait (resend cooldown).
create or replace function public.otp_register_send(p_email text, p_purpose text, p_cooldown_seconds integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sent_at timestamptz;
begin
  select sent_at into v_sent_at from private.otp_requests where email = lower(p_email) for update;
  if v_sent_at is not null and v_sent_at > now() - make_interval(secs => p_cooldown_seconds) then
    return ceil(extract(epoch from (v_sent_at + make_interval(secs => p_cooldown_seconds) - now())))::integer;
  end if;

  insert into private.otp_requests (email, purpose, sent_at, attempts)
  values (lower(p_email), p_purpose, now(), 0)
  on conflict (email) do update set purpose = excluded.purpose, sent_at = excluded.sent_at, attempts = 0;
  return 0;
end;
$$;

-- Validates that an OTP is pending, unexpired and under the attempt cap,
-- and counts this attempt. Returns: ok | missing | expired | locked.
create or replace function public.otp_begin_verify(p_email text, p_ttl_seconds integer, p_max_attempts integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row private.otp_requests%rowtype;
begin
  select * into v_row from private.otp_requests where email = lower(p_email) for update;
  if not found then
    return 'missing';
  end if;
  if v_row.sent_at < now() - make_interval(secs => p_ttl_seconds) then
    delete from private.otp_requests where email = lower(p_email);
    return 'expired';
  end if;
  if v_row.attempts >= p_max_attempts then
    return 'locked';
  end if;
  update private.otp_requests set attempts = attempts + 1 where email = lower(p_email);
  return 'ok';
end;
$$;

create or replace function public.otp_get_purpose(p_email text)
returns text
language sql
security definer
set search_path = ''
as $$
  select purpose from private.otp_requests where email = lower(p_email);
$$;

create or replace function public.otp_clear(p_email text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.otp_requests where email = lower(p_email);
$$;

revoke execute on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.otp_register_send(text, text, integer) from public, anon, authenticated;
revoke execute on function public.otp_begin_verify(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.otp_get_purpose(text) from public, anon, authenticated;
revoke execute on function public.otp_clear(text) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
grant execute on function public.otp_register_send(text, text, integer) to service_role;
grant execute on function public.otp_begin_verify(text, integer, integer) to service_role;
grant execute on function public.otp_get_purpose(text) to service_role;
grant execute on function public.otp_clear(text) to service_role;

-- ---------------------------------------------------------------------
-- 11. Reporting RPCs (computed from real activity — no stored KPIs)
-- ---------------------------------------------------------------------
create or replace function public.team_metrics(p_since timestamptz)
returns table (
  agent_id uuid,
  full_name text,
  role text,
  status text,
  calls integer,
  avg_call_sec integer,
  resolved_call_pct integer,
  emails_sent integer,
  tickets_resolved integer,
  qa_avg integer,
  qa_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_is_tl boolean := public.is_team_lead();
  v_uid uuid := auth.uid();
begin
  if not public.is_active_agent() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select p.id,
         p.full_name,
         p.role,
         p.status,
         coalesce(c.cnt, 0)::integer,
         coalesce(round(c.avg_sec), 0)::integer,
         coalesce(round(c.resolved_pct), 0)::integer,
         coalesce(m.cnt, 0)::integer,
         coalesce(t.cnt, 0)::integer,
         case when v_is_tl or p.id = v_uid then round(q.avg_score)::integer end,
         case when v_is_tl or p.id = v_uid then coalesce(q.cnt, 0)::integer end
  from public.agent_profiles p
  left join lateral (
    select count(*) as cnt,
           avg(cl.duration_sec) as avg_sec,
           100.0 * count(*) filter (where cl.disposition = 'Resolved') / nullif(count(*), 0) as resolved_pct
    from public.calls cl
    where cl.agent_id = p.id and cl.created_at >= p_since
  ) c on true
  left join lateral (
    select count(*) as cnt
    from public.conversation_messages cm
    where cm.author_id = p.id and cm.sender = 'agent' and not cm.is_internal_note and cm.created_at >= p_since
  ) m on true
  left join lateral (
    select count(*) as cnt
    from public.tickets tk
    where tk.resolved_by = p.id and tk.resolved_at >= p_since
  ) t on true
  left join lateral (
    select avg(qa.total_score) as avg_score, count(*) as cnt
    from public.qa_audits qa
    where qa.agent_id = p.id and qa.created_at >= now() - interval '30 days'
  ) q on true
  where p.is_active
  order by p.full_name;
end;
$$;

create or replace function public.activity_trend(p_days integer, p_tz text, p_agent uuid default null)
returns table (
  day date,
  calls integer,
  messages integer,
  tickets_created integer,
  tickets_resolved integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := coalesce(nullif(p_tz, ''), 'UTC');
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 90);
begin
  if not public.is_active_agent() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    v_tz := 'UTC';
  end if;

  return query
  with days as (
    select generate_series(
      (now() at time zone v_tz)::date - (v_days - 1),
      (now() at time zone v_tz)::date,
      interval '1 day'
    )::date as d
  )
  select d.d,
         (select count(*) from public.calls cl
           where (cl.created_at at time zone v_tz)::date = d.d
             and (p_agent is null or cl.agent_id = p_agent))::integer,
         (select count(*) from public.conversation_messages cm
           where (cm.created_at at time zone v_tz)::date = d.d
             and cm.sender = 'agent' and not cm.is_internal_note
             and (p_agent is null or cm.author_id = p_agent))::integer,
         (select count(*) from public.tickets tk
           where (tk.created_at at time zone v_tz)::date = d.d
             and (p_agent is null or tk.created_by = p_agent))::integer,
         (select count(*) from public.tickets tk
           where tk.resolved_at is not null
             and (tk.resolved_at at time zone v_tz)::date = d.d
             and (p_agent is null or tk.resolved_by = p_agent))::integer
  from days d
  order by d.d;
end;
$$;

create or replace function public.sla_summary(p_since timestamptz)
returns table (
  resolved_total integer,
  resolved_within_sla integer,
  open_total integer,
  open_breached integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_agent() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.tickets where resolved_at >= p_since)::integer,
    (select count(*) from public.tickets where resolved_at >= p_since and sla_due_at is not null and resolved_at <= sla_due_at)::integer,
    (select count(*) from public.tickets where status <> 'Resolved')::integer,
    (select count(*) from public.tickets where status <> 'Resolved' and sla_due_at < now())::integer;
end;
$$;

revoke execute on function public.team_metrics(timestamptz) from public, anon;
revoke execute on function public.activity_trend(integer, text, uuid) from public, anon;
revoke execute on function public.sla_summary(timestamptz) from public, anon;
grant execute on function public.team_metrics(timestamptz) to authenticated;
grant execute on function public.activity_trend(integer, text, uuid) to authenticated;
grant execute on function public.sla_summary(timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 12. Table privileges
-- ---------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;

-- Agents may only edit their own non-privileged profile fields; role,
-- activation and password_set are managed server-side (service role).
revoke insert, update, delete on public.agent_profiles from authenticated;
grant update (full_name, status, shift, phone, location, skills, bio, last_seen_at)
  on public.agent_profiles to authenticated;

-- Generated column cannot be written.
revoke insert, update on public.qa_audits from authenticated;
grant insert (agent_id, auditor_id, reference_type, reference_id, greeting_score, kyc_score, sop_score,
              communication_score, disposition_score, feedback)
  on public.qa_audits to authenticated;
grant update (reference_type, reference_id, greeting_score, kyc_score, sop_score,
              communication_score, disposition_score, feedback)
  on public.qa_audits to authenticated;

-- Legacy KPI table is no longer used by the app.
revoke all on public.team_agents from authenticated;

-- ---------------------------------------------------------------------
-- 13. Row Level Security
-- ---------------------------------------------------------------------
alter table public.qa_audits enable row level security;
alter table public.sla_policies enable row level security;

-- Remove the old blanket policies.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'agent_profiles','customers','customer_orders','conversations','conversation_messages',
    'calls','tickets','ticket_history','notes','sops','error_codes','remote_sessions',
    'password_resets','email_templates','team_agents'
  ]
  loop
    execute format('drop policy if exists "Authenticated full access" on public.%I;', tbl);
  end loop;
end $$;

-- Helper to (re)create a policy idempotently.
create or replace function pg_temp.recreate_policy(p_table text, p_name text, p_sql text)
returns void
language plpgsql
as $$
begin
  execute format('drop policy if exists %I on public.%I;', p_name, p_table);
  execute p_sql;
end;
$$;

-- agent_profiles
select pg_temp.recreate_policy('agent_profiles', 'profiles_select',
  $p$create policy profiles_select on public.agent_profiles for select to authenticated
     using (id = (select auth.uid()) or (select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('agent_profiles', 'profiles_update_self',
  $p$create policy profiles_update_self on public.agent_profiles for update to authenticated
     using (id = (select auth.uid()) and (select public.is_active_agent()))
     with check (id = (select auth.uid()))$p$);

-- customers
select pg_temp.recreate_policy('customers', 'customers_select',
  $p$create policy customers_select on public.customers for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('customers', 'customers_insert',
  $p$create policy customers_insert on public.customers for insert to authenticated
     with check ((select public.is_active_agent()) and created_by = (select auth.uid()))$p$);
select pg_temp.recreate_policy('customers', 'customers_update',
  $p$create policy customers_update on public.customers for update to authenticated
     using ((select public.is_active_agent())) with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('customers', 'customers_delete',
  $p$create policy customers_delete on public.customers for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- customer_orders
select pg_temp.recreate_policy('customer_orders', 'orders_select',
  $p$create policy orders_select on public.customer_orders for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('customer_orders', 'orders_insert',
  $p$create policy orders_insert on public.customer_orders for insert to authenticated
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('customer_orders', 'orders_update',
  $p$create policy orders_update on public.customer_orders for update to authenticated
     using ((select public.is_active_agent())) with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('customer_orders', 'orders_delete',
  $p$create policy orders_delete on public.customer_orders for delete to authenticated
     using ((select public.is_team_lead()) or (created_by = (select auth.uid()) and (select public.is_active_agent())))$p$);

-- conversations
select pg_temp.recreate_policy('conversations', 'conversations_select',
  $p$create policy conversations_select on public.conversations for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('conversations', 'conversations_insert',
  $p$create policy conversations_insert on public.conversations for insert to authenticated
     with check ((select public.is_active_agent()) and created_by = (select auth.uid()))$p$);
select pg_temp.recreate_policy('conversations', 'conversations_update',
  $p$create policy conversations_update on public.conversations for update to authenticated
     using ((select public.is_active_agent())) with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('conversations', 'conversations_delete',
  $p$create policy conversations_delete on public.conversations for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- conversation_messages (immutable once written)
select pg_temp.recreate_policy('conversation_messages', 'messages_select',
  $p$create policy messages_select on public.conversation_messages for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('conversation_messages', 'messages_insert',
  $p$create policy messages_insert on public.conversation_messages for insert to authenticated
     with check ((select public.is_active_agent()) and author_id = (select auth.uid()))$p$);

-- calls
select pg_temp.recreate_policy('calls', 'calls_select',
  $p$create policy calls_select on public.calls for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('calls', 'calls_insert',
  $p$create policy calls_insert on public.calls for insert to authenticated
     with check ((select public.is_active_agent()) and agent_id = (select auth.uid()))$p$);
select pg_temp.recreate_policy('calls', 'calls_update',
  $p$create policy calls_update on public.calls for update to authenticated
     using ((select public.is_team_lead()) or (agent_id = (select auth.uid()) and (select public.is_active_agent())))
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('calls', 'calls_delete',
  $p$create policy calls_delete on public.calls for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- tickets
select pg_temp.recreate_policy('tickets', 'tickets_select',
  $p$create policy tickets_select on public.tickets for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('tickets', 'tickets_insert',
  $p$create policy tickets_insert on public.tickets for insert to authenticated
     with check ((select public.is_active_agent()) and created_by = (select auth.uid()))$p$);
select pg_temp.recreate_policy('tickets', 'tickets_update',
  $p$create policy tickets_update on public.tickets for update to authenticated
     using ((select public.is_active_agent())) with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('tickets', 'tickets_delete',
  $p$create policy tickets_delete on public.tickets for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- ticket_history (events come from the audit trigger; agents add comments)
select pg_temp.recreate_policy('ticket_history', 'ticket_history_select',
  $p$create policy ticket_history_select on public.ticket_history for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('ticket_history', 'ticket_history_insert_comment',
  $p$create policy ticket_history_insert_comment on public.ticket_history for insert to authenticated
     with check ((select public.is_active_agent()) and kind = 'comment' and actor_id = (select auth.uid()))$p$);

-- notes (personal notes are private to their author)
select pg_temp.recreate_policy('notes', 'notes_select',
  $p$create policy notes_select on public.notes for select to authenticated
     using ((select public.is_active_agent()) and (
       type <> 'personal'
       or author_id = (select auth.uid())
       or (author_id is null and (select public.is_team_lead()))
     ))$p$);
select pg_temp.recreate_policy('notes', 'notes_insert',
  $p$create policy notes_insert on public.notes for insert to authenticated
     with check ((select public.is_active_agent()) and author_id = (select auth.uid()))$p$);
select pg_temp.recreate_policy('notes', 'notes_update',
  $p$create policy notes_update on public.notes for update to authenticated
     using ((select public.is_active_agent()) and (author_id = (select auth.uid())
            or ((select public.is_team_lead()) and type <> 'personal')))
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('notes', 'notes_delete',
  $p$create policy notes_delete on public.notes for delete to authenticated
     using ((select public.is_active_agent()) and (author_id = (select auth.uid())
            or ((select public.is_team_lead()) and type <> 'personal')))$p$);

-- sops (Process Associates and Team Leads curate the knowledge base)
select pg_temp.recreate_policy('sops', 'sops_select',
  $p$create policy sops_select on public.sops for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('sops', 'sops_insert',
  $p$create policy sops_insert on public.sops for insert to authenticated
     with check ((select public.has_any_role(array['tl','process'])))$p$);
select pg_temp.recreate_policy('sops', 'sops_update',
  $p$create policy sops_update on public.sops for update to authenticated
     using ((select public.has_any_role(array['tl','process'])))
     with check ((select public.has_any_role(array['tl','process'])))$p$);
select pg_temp.recreate_policy('sops', 'sops_delete',
  $p$create policy sops_delete on public.sops for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- error_codes (Tech Support and Team Leads curate)
select pg_temp.recreate_policy('error_codes', 'error_codes_select',
  $p$create policy error_codes_select on public.error_codes for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('error_codes', 'error_codes_insert',
  $p$create policy error_codes_insert on public.error_codes for insert to authenticated
     with check ((select public.has_any_role(array['tl','tech'])))$p$);
select pg_temp.recreate_policy('error_codes', 'error_codes_update',
  $p$create policy error_codes_update on public.error_codes for update to authenticated
     using ((select public.has_any_role(array['tl','tech'])))
     with check ((select public.has_any_role(array['tl','tech'])))$p$);
select pg_temp.recreate_policy('error_codes', 'error_codes_delete',
  $p$create policy error_codes_delete on public.error_codes for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- remote_sessions
select pg_temp.recreate_policy('remote_sessions', 'remote_sessions_select',
  $p$create policy remote_sessions_select on public.remote_sessions for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('remote_sessions', 'remote_sessions_insert',
  $p$create policy remote_sessions_insert on public.remote_sessions for insert to authenticated
     with check ((select public.is_active_agent()) and agent_id = (select auth.uid()))$p$);
select pg_temp.recreate_policy('remote_sessions', 'remote_sessions_update',
  $p$create policy remote_sessions_update on public.remote_sessions for update to authenticated
     using ((select public.is_team_lead()) or (agent_id = (select auth.uid()) and (select public.is_active_agent())))
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('remote_sessions', 'remote_sessions_delete',
  $p$create policy remote_sessions_delete on public.remote_sessions for delete to authenticated
     using ((select public.is_team_lead()) or (agent_id = (select auth.uid()) and (select public.is_active_agent())))$p$);

-- password_resets
select pg_temp.recreate_policy('password_resets', 'password_resets_select',
  $p$create policy password_resets_select on public.password_resets for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('password_resets', 'password_resets_insert',
  $p$create policy password_resets_insert on public.password_resets for insert to authenticated
     with check ((select public.is_active_agent()) and requested_by = (select auth.uid()))$p$);
select pg_temp.recreate_policy('password_resets', 'password_resets_update',
  $p$create policy password_resets_update on public.password_resets for update to authenticated
     using ((select public.is_team_lead()) or (requested_by = (select auth.uid()) and (select public.is_active_agent())))
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('password_resets', 'password_resets_delete',
  $p$create policy password_resets_delete on public.password_resets for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- email_templates
select pg_temp.recreate_policy('email_templates', 'email_templates_select',
  $p$create policy email_templates_select on public.email_templates for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('email_templates', 'email_templates_insert',
  $p$create policy email_templates_insert on public.email_templates for insert to authenticated
     with check ((select public.is_active_agent()) and created_by = (select auth.uid()))$p$);
select pg_temp.recreate_policy('email_templates', 'email_templates_update',
  $p$create policy email_templates_update on public.email_templates for update to authenticated
     using ((select public.is_team_lead()) or (created_by = (select auth.uid()) and (select public.is_active_agent())))
     with check ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('email_templates', 'email_templates_delete',
  $p$create policy email_templates_delete on public.email_templates for delete to authenticated
     using ((select public.is_team_lead()) or (created_by = (select auth.uid()) and (select public.is_active_agent())))$p$);

-- qa_audits (Team Leads audit; agents see their own scorecards)
select pg_temp.recreate_policy('qa_audits', 'qa_audits_select',
  $p$create policy qa_audits_select on public.qa_audits for select to authenticated
     using ((select public.is_team_lead()) or (agent_id = (select auth.uid()) and (select public.is_active_agent())))$p$);
select pg_temp.recreate_policy('qa_audits', 'qa_audits_insert',
  $p$create policy qa_audits_insert on public.qa_audits for insert to authenticated
     with check ((select public.is_team_lead()) and auditor_id = (select auth.uid()))$p$);
select pg_temp.recreate_policy('qa_audits', 'qa_audits_update',
  $p$create policy qa_audits_update on public.qa_audits for update to authenticated
     using ((select public.is_team_lead())) with check ((select public.is_team_lead()))$p$);
select pg_temp.recreate_policy('qa_audits', 'qa_audits_delete',
  $p$create policy qa_audits_delete on public.qa_audits for delete to authenticated
     using ((select public.is_team_lead()))$p$);

-- sla_policies
select pg_temp.recreate_policy('sla_policies', 'sla_policies_select',
  $p$create policy sla_policies_select on public.sla_policies for select to authenticated
     using ((select public.is_active_agent()))$p$);
select pg_temp.recreate_policy('sla_policies', 'sla_policies_update',
  $p$create policy sla_policies_update on public.sla_policies for update to authenticated
     using ((select public.is_team_lead())) with check ((select public.is_team_lead()))$p$);

-- ---------------------------------------------------------------------
-- 14. Realtime (multi-agent live sync)
-- ---------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'customers','customer_orders','conversations','conversation_messages','calls','tickets',
      'ticket_history','notes','sops','error_codes','remote_sessions','password_resets',
      'email_templates','qa_audits','agent_profiles','sla_policies'
    ]
    loop
      begin
        execute format('alter publication supabase_realtime add table public.%I;', tbl);
      exception when duplicate_object then
        null;
      end;
    end loop;
  end if;
end $$;

-- Ask PostgREST to reload its schema cache so new columns/RPCs are visible.
notify pgrst, 'reload schema';
