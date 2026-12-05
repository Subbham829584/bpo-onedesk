-- ============================================================
-- BPO OneDesk — OPTIONAL: remove the legacy demo/sample rows
-- ------------------------------------------------------------
-- The original project seeded fictional customers ("Rahul Sharma",
-- "Elena Rostova", ...), tickets, calls and an "Ananya (You)" agent persona
-- (see legacy_sample_data.sql). OneDesk now shows real data only, so these rows
-- appear in the UI as if they were real customers.
--
-- This script deletes ONLY those rows, matched by their original fixed IDs.
-- Anything created through the app uses generated IDs and is never touched.
-- It is NOT run automatically. Review it, then run it yourself in the
-- Supabase SQL Editor if you want a clean workspace. It runs in one transaction.
-- ============================================================

begin;

-- Removing a customer cascades to their orders, conversations (and messages),
-- calls, tickets (and ticket history), remote sessions and reset requests.
-- Notes linked to them are kept, with the link cleared.
delete from public.notes where id in ('note-1', 'note-2', 'note-3');
delete from public.customers where id in ('cust-1', 'cust-2', 'cust-3', 'cust-4', 'cust-5');

-- Leftover rows in case any parent was already removed by hand.
delete from public.conversation_messages where id in ('m-1', 'm-2', 'm-3', 'm-4', 'm-5');
delete from public.calls where id in ('call-1', 'call-2', 'call-3');
delete from public.tickets where id in ('tkt-1', 'tkt-2', 'tkt-3', 'tkt-4');
delete from public.remote_sessions where id = 'rem-1';
delete from public.password_resets where id = 'pwr-1';

-- Legacy fake leaderboard table. The app no longer reads it.
delete from public.team_agents where id in ('ag-1', 'ag-2', 'ag-3', 'ag-4');

-- Knowledge content. The SOPs, error codes and email templates are generic
-- and may be worth keeping as starting content. Uncomment to remove them as well.
-- delete from public.sops where id in ('sop-1', 'sop-2', 'sop-3');
-- delete from public.error_codes where code in ('ERR_AUTH_401', 'VPN_TLS_102', 'NET_TIMEOUT_504', 'BILL_SYNC_409');
-- delete from public.email_templates where id in ('tpl-1', 'tpl-2', 'tpl-3');

commit;
