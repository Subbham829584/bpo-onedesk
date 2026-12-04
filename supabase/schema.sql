-- ============================================================
-- BPO OneDesk — Normalized PostgreSQL / Supabase Schema
-- Region: Southeast Asia (Singapore)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Agent Profiles (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.agent_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'Agent',
  role TEXT NOT NULL DEFAULT 'cx' CHECK (role IN ('cx', 'tech', 'process', 'tl')),
  status TEXT NOT NULL DEFAULT 'Online' CHECK (status IN ('Online', 'On Call', 'Break', 'Busy')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-create profile when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.agent_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'cx')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Customers & Orders (Customer 360°)
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT 'Independent',
  tier TEXT NOT NULL DEFAULT 'Standard' CHECK (tier IN ('VIP', 'Enterprise', 'Standard')),
  location TEXT NOT NULL DEFAULT 'India',
  tags TEXT[] NOT NULL DEFAULT '{}',
  account_health TEXT NOT NULL DEFAULT 'Healthy' CHECK (account_health IN ('Healthy', 'At Risk', 'Escalated')),
  joined_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_orders (
  order_id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  amount TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Fulfilled', 'In Transit', 'Refunded', 'Pending')),
  tracking_number TEXT,
  order_date TEXT NOT NULL
);

-- 3. Omnichannel Conversations & Messages
CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'chat', 'voice')),
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General Support',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'resolved')),
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
  assignee TEXT NOT NULL DEFAULT 'Ananya (You)',
  unread BOOLEAN NOT NULL DEFAULT TRUE,
  follow_up_at TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('customer', 'agent', 'system')),
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  timestamp_label TEXT NOT NULL,
  is_internal_note BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Voice Calls & AI Summaries
CREATE TABLE IF NOT EXISTS public.calls (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  duration_sec INTEGER NOT NULL DEFAULT 0,
  disposition TEXT NOT NULL CHECK (disposition IN ('Resolved', 'Escalated', 'Follow-up', 'Missed')),
  notes TEXT NOT NULL DEFAULT '',
  ai_summary TEXT NOT NULL DEFAULT '',
  timestamp_label TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tickets & Audit History
CREATE TABLE IF NOT EXISTS public.tickets (
  id TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Pending', 'In Progress', 'Resolved')),
  sla_minutes_left INTEGER NOT NULL DEFAULT 120,
  assignee TEXT NOT NULL DEFAULT 'Ananya (You)',
  escalated BOOLEAN NOT NULL DEFAULT FALSE,
  linked_note_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at_label TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ticket_history (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  timestamp_label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Smart Notes & Shift Handover
CREATE TABLE IF NOT EXISTS public.notes (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('customer', 'personal', 'handover', 'process_update')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  customer_id TEXT REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT,
  ticket_id TEXT REFERENCES public.tickets(id) ON DELETE SET NULL,
  author TEXT NOT NULL DEFAULT 'Agent',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at_label TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Knowledge Base (SOPs)
CREATE TABLE IF NOT EXISTS public.sops (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  steps TEXT[] NOT NULL DEFAULT '{}',
  tags TEXT[] NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

-- 8. Tech Support Error Codes, Remote Sessions & Password Resets
CREATE TABLE IF NOT EXISTS public.error_codes (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  cause TEXT NOT NULL,
  resolution_steps TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS public.remote_sessions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  tool TEXT NOT NULL CHECK (tool IN ('AnyDesk', 'TeamViewer', 'QuickAssist')),
  session_code TEXT NOT NULL,
  issue TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Requested', 'Active', 'Completed')),
  agent TEXT NOT NULL,
  created_at_label TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.password_resets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  verified_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Pending Verification', 'Reset Sent', 'Completed')),
  timestamp_label TEXT NOT NULL DEFAULT 'Just now',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Email Templates & Team Performance
CREATE TABLE IF NOT EXISTS public.email_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.team_agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Online',
  calls_handled INTEGER NOT NULL DEFAULT 0,
  emails_handled INTEGER NOT NULL DEFAULT 0,
  tickets_resolved INTEGER NOT NULL DEFAULT 0,
  aht_sec INTEGER NOT NULL DEFAULT 200,
  fcr_percent INTEGER NOT NULL DEFAULT 90,
  csat NUMERIC(3,1) NOT NULL DEFAULT 4.8
);

-- ============================================================
-- Row Level Security (RLS) Policies for Authenticated Workspace
-- ============================================================
ALTER TABLE public.agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.error_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remote_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_agents ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'agent_profiles','customers','customer_orders','conversations',
      'conversation_messages','calls','tickets','ticket_history','notes',
      'sops','error_codes','remote_sessions','password_resets',
      'email_templates','team_agents'
    ])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated full access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "Authenticated full access" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END $$;
