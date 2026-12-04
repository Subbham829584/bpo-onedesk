-- ============================================================
-- BPO OneDesk — Initial Seed Data for Supabase Postgres
-- Run this in Supabase SQL Editor AFTER running schema.sql
-- ============================================================

INSERT INTO public.customers (id, name, email, phone, company, tier, location, tags, account_health, joined_at)
VALUES
  ('cust-1', 'Rahul Sharma', 'rahul.sharma@techcorp.in', '+91 98765 43210', 'TechCorp India Pvt Ltd', 'VIP', 'Bengaluru, India', ARRAY['VIP','SSO-User','Enterprise'], 'At Risk', '2024-03-15'),
  ('cust-2', 'Priya Verma', 'priya.verma@retailhub.co', '+91 98201 11223', 'RetailHub Commerce', 'Enterprise', 'Mumbai, India', ARRAY['Billing','Priority'], 'Healthy', '2024-08-02'),
  ('cust-3', 'Aarav Mehta', 'aarav.m@finscale.io', '+91 99100 55432', 'FinScale Solutions', 'VIP', 'Gurugram, India', ARRAY['VPN-Issue','Tech-Escalation'], 'Escalated', '2023-11-21'),
  ('cust-4', 'Elena Rostova', 'elena.r@nordicwear.com', '+44 7700 900412', 'NordicWear UK', 'Standard', 'London, UK', ARRAY['Shipping','Order-Tracking'], 'Healthy', '2025-02-14'),
  ('cust-5', 'Karthik Nair', 'karthik@keralafresh.in', '+91 94470 88219', 'KeralaFresh Exports', 'Standard', 'Kochi, India', ARRAY['Onboarding','KYC'], 'Healthy', '2026-01-10')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.customer_orders (order_id, customer_id, item, amount, status, tracking_number, order_date)
VALUES
  ('ORD-8941', 'cust-1', 'OneDesk Pro Suite (25 Seats)', '₹48,500', 'Fulfilled', NULL, '2026-11-18'),
  ('ORD-9012', 'cust-2', 'Annual Merchant Gateway Add-on', '₹14,999', 'Refunded', NULL, '2026-12-01'),
  ('ORD-8710', 'cust-3', 'Dedicated Cloud Tunnel License', '₹72,000', 'Fulfilled', NULL, '2026-10-09'),
  ('ORD-9104', 'cust-4', 'Winter Parka Bulk Shipment', '$1,445.64', 'In Transit', 'TRK-992841-UK', '2026-11-29'),
  ('ORD-9155', 'cust-5', 'Starter CRM Workspace', '₹4,999', 'Pending', NULL, '2026-12-03')
ON CONFLICT (order_id) DO NOTHING;

INSERT INTO public.conversations (id, customer_id, customer_name, channel, subject, category, status, priority, assignee, unread, follow_up_at, tags, updated_at)
VALUES
  ('conv-1', 'cust-1', 'Rahul Sharma', 'email', 'Unable to login after SSO migration — Password reset required', 'Authentication & Access', 'open', 'High', 'Ananya (You)', TRUE, 'Today, 02:30 PM', ARRAY['VIP','Login-Issue','SSO'], '10 mins ago'),
  ('conv-2', 'cust-4', 'Elena Rostova', 'whatsapp', 'Delivery status for Order #ORD-9104', 'Order & Shipping', 'open', 'Medium', 'Ananya (You)', TRUE, NULL, ARRAY['Order-Tracking','WhatsApp'], '24 mins ago'),
  ('conv-3', 'cust-3', 'Aarav Mehta', 'chat', 'VPN Tunnel dropping every 15 mins (VPN_TLS_102)', 'Technical Support', 'pending', 'Critical', 'Ananya (You)', FALSE, 'Today, 04:00 PM', ARRAY['Critical','Network','Remote-Support'], '42 mins ago'),
  ('conv-4', 'cust-2', 'Priya Verma', 'email', 'Billing query — Duplicate charge refund confirmation', 'Billing & Refunds', 'resolved', 'Low', 'Ananya (You)', FALSE, NULL, ARRAY['Refunded','Billing'], '2 hours ago'),
  ('conv-5', 'cust-5', 'Karthik Nair', 'email', 'KYC Document Verification & Account Activation', 'Onboarding', 'open', 'Medium', 'Unassigned', TRUE, NULL, ARRAY['Onboarding','KYC'], '1 hour ago')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.conversation_messages (id, conversation_id, sender, sender_name, body, timestamp_label, is_internal_note)
VALUES
  ('m-1', 'conv-1', 'customer', 'Rahul Sharma', 'Hi Team, Since morning I am getting ERR_AUTH_401 whenever I try to log into the admin portal. Please trigger an urgent password/SSO reset.', '11:12 AM', FALSE),
  ('m-2', 'conv-1', 'agent', 'Ananya (You)', '@Vikram (Tech L2) Can you check if TechCorp SAML certificate rotated today?', '11:18 AM', TRUE),
  ('m-3', 'conv-1', 'agent', 'Vikram (Tech L2)', 'Checked logs — their IdP metadata expired at 06:00 AM IST. Send temp password reset link.', '11:22 AM', TRUE),
  ('m-4', 'conv-2', 'customer', 'Elena Rostova', 'Hi! Last week I ordered a bulk shipment (#ORD-9104) and tracking has not updated since Tuesday.', '10:55 AM', FALSE),
  ('m-5', 'conv-2', 'agent', 'Ananya (You)', 'Hello Elena! Checking your shipment TRK-992841-UK with our London hub right now.', '11:01 AM', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.calls (id, customer_id, customer_name, phone, direction, duration_sec, disposition, notes, ai_summary, timestamp_label)
VALUES
  ('call-1', 'cust-1', 'Rahul Sharma', '+91 98765 43210', 'inbound', 264, 'Follow-up', 'Customer locked out after SSO rotation.', 'Inbound call (4m 24s) from Rahul Sharma regarding ERR_AUTH_401 login lockout.', 'Today, 11:05 AM'),
  ('call-2', 'cust-2', 'Priya Verma', '+91 98201 11223', 'outbound', 185, 'Resolved', 'Confirmed refund reference RF-7741.', 'Outbound confirmation call (3m 05s) to Priya Verma. Refund ARN shared.', 'Today, 09:40 AM'),
  ('call-3', 'cust-3', 'Aarav Mehta', '+91 99100 55432', 'inbound', 412, 'Escalated', 'Frequent VPN_TLS_102 drops.', 'Inbound escalation (6m 52s) from Aarav Mehta. Created Critical Ticket #1026.', 'Today, 10:10 AM')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tickets (id, ticket_number, customer_id, customer_name, subject, description, category, priority, status, sla_minutes_left, assignee, escalated, linked_note_ids, created_at_label)
VALUES
  ('tkt-1', '1024', 'cust-1', 'Rahul Sharma', 'Login issue – Password reset required', 'Customer receiving ERR_AUTH_401 after SAML SSO metadata expiry.', 'Authentication', 'High', 'Pending', 38, 'Ananya (You)', FALSE, ARRAY['note-1'], 'Today, 11:14 AM'),
  ('tkt-2', '1025', 'cust-2', 'Priya Verma', 'Billing query – Refund processed', 'Duplicate payment of ₹14,999 reversed via gateway.', 'Billing', 'Low', 'Resolved', 0, 'Ananya (You)', FALSE, ARRAY[]::TEXT[], 'Today, 09:15 AM'),
  ('tkt-3', '1026', 'cust-3', 'Aarav Mehta', 'VPN Tunnel disconnection (VPN_TLS_102)', 'Dedicated cloud tunnel dropping every 15 minutes.', 'Network & Infrastructure', 'Critical', 'In Progress', 14, 'Ananya (You)', TRUE, ARRAY['note-2'], 'Today, 10:18 AM'),
  ('tkt-4', '1027', 'cust-4', 'Elena Rostova', 'Shipment delay inquiry – TRK-992841-UK', 'Order ORD-9104 stuck at London customs hub.', 'Logistics', 'Medium', 'Open', 115, 'Ananya (You)', FALSE, ARRAY[]::TEXT[], 'Today, 10:58 AM')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.notes (id, type, title, content, customer_id, customer_name, ticket_id, author, pinned, created_at_label)
VALUES
  ('note-1', 'customer', 'TechCorp SSO Rotation Window', 'Rahul IT admin only approves SAML metadata changes after 3:00 PM IST.', 'cust-1', 'Rahul Sharma', 'tkt-1', 'Ananya (You)', TRUE, 'Today, 11:20 AM'),
  ('note-2', 'handover', 'Morning -> Afternoon Shift Handover', '1. Ticket #1026 (FinScale VPN) is Critical.\n2. TechCorp SSO reset pending confirmation.', NULL, NULL, NULL, 'Ananya (You)', TRUE, 'Today, 11:30 AM'),
  ('note-3', 'process_update', 'Updated Refund SLA Policy (Dec 2026)', 'All duplicate UPI/Card charges under ₹20,000 can be auto-approved by L1 CX agents.', NULL, NULL, NULL, 'Rohan (Team Lead)', FALSE, 'Yesterday')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sops (id, title, category, summary, steps, tags, updated_at)
VALUES
  ('sop-1', 'SOP-101: Customer Identity Verification & Password Reset', 'Authentication', 'Mandatory 2-factor verification before resetting enterprise accounts.', ARRAY['Verify registered email & Customer ID','Confirm last 4 digits of billing method','Notify Tech L2 if SAML SSO','Log audit ID'], ARRAY['Password Reset','Security','SSO'], '2026-11-28'),
  ('sop-2', 'SOP-204: Duplicate Charge & Instant Refund Processing', 'Billing', 'Verify duplicate gateway settlements and issue ARN.', ARRAY['Check Orders & Billing tab','Auto-approve if <= ₹20,000','Share RF-XXXX reference','Mark Resolved'], ARRAY['Refund','Billing','UPI'], '2026-12-01'),
  ('sop-3', 'SOP-309: VPN_TLS_102 & Network Drop Troubleshooting', 'Technical Support', 'Diagnostic workflow for cloud tunnel disconnections.', ARRAY['Confirm error code & ISP','Run ping -f -l 1400','Start AnyDesk if packet loss > 2%','Escalate to Tier 2'], ARRAY['VPN','Network','TLS'], '2026-11-15')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.error_codes (code, title, category, cause, resolution_steps)
VALUES
  ('ERR_AUTH_401', 'SSO / SAML Token Expired or Invalid', 'Authentication', 'IdP metadata certificate expired or clock skew > 5 mins.', ARRAY['Verify IdP certificate expiry','Issue temporary bypass reset link','Re-upload fresh SAML XML']),
  ('VPN_TLS_102', 'TLS Handshake Renegotiation Timeout', 'Network', 'Firewall blocking UDP 1194 or MTU > 1420 bytes.', ARRAY['Switch VPN to TCP 443 fallback','Set MTU to 1380','Restart Tunnel Service']),
  ('NET_TIMEOUT_504', 'Upstream Gateway Timeout', 'API / Cloud', 'Proxy edge unreachable or stale local DNS.', ARRAY['Run ipconfig /flushdns','Test curl to regional edge','Check POP status page']),
  ('BILL_SYNC_409', 'Idempotency Conflict on Invoice Webhook', 'Billing', 'Customer clicked Pay twice before 3DS callback.', ARRAY['Check gateway settlement status','Void pending auth or refund via SOP-204'])
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.remote_sessions (id, customer_id, customer_name, tool, session_code, issue, status, agent, created_at_label)
VALUES
  ('rem-1', 'cust-3', 'Aarav Mehta', 'AnyDesk', '482 910 334', 'Diagnose VPN_TLS_102 packet drops & adjust MTU', 'Active', 'Ananya (You)', 'Today, 10:28 AM')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.password_resets (id, customer_id, customer_name, email, verified_by, status, timestamp_label)
VALUES
  ('pwr-1', 'cust-1', 'Rahul Sharma', 'rahul.sharma@techcorp.in', 'Employee ID + Billing Last 4', 'Pending Verification', 'Today, 11:15 AM')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.email_templates (id, name, category, subject, body)
VALUES
  ('tpl-1', 'Password Reset & SSO Guidance', 'Authentication', 'Action Required: Your Temporary Login & SSO Reset Link', 'Hi {{name}},\n\nWe have generated a temporary password reset link for your portal access.\n\nBest regards,\nBPO OneDesk Support'),
  ('tpl-2', 'Refund Processed Confirmation', 'Billing', 'Refund Confirmation — Reference #RF-7741', 'Hi {{name}},\n\nYour refund has been processed and will reflect in 3–5 business days.\n\nWarm regards,\nBPO OneDesk Billing'),
  ('tpl-3', 'Shipment Delay Apology & ETA', 'Logistics', 'Update on Your Shipment Tracking', 'Hi {{name}},\n\nWe sincerely apologize for the delay. We will share the exact delivery ETA by 4:00 PM today.\n\nBest regards,\nBPO OneDesk CX Team')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.team_agents (id, name, role, status, calls_handled, emails_handled, tickets_resolved, aht_sec, fcr_percent, csat)
VALUES
  ('ag-1', 'Ananya (You)', 'Senior CX & Tech Associate', 'Online', 12, 28, 8, 215, 88, 4.9),
  ('ag-2', 'Vikram Patel', 'Tech Support L2', 'On Call', 9, 16, 11, 310, 92, 4.8),
  ('ag-3', 'Sneha Kulkarni', 'Process Associate', 'Online', 5, 34, 14, 185, 94, 4.9),
  ('ag-4', 'Rohan Das', 'Team Leader', 'Busy', 4, 12, 6, 240, 95, 5.0)
ON CONFLICT (id) DO NOTHING;
