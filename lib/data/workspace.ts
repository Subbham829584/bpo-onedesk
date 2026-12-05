import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAiConfigured, isOutboundEmailConfigured } from "@/lib/env";
import type { AgentProfile, CustomerOrder, WorkspaceData } from "@/lib/types";
import {
  mapCall,
  mapConversation,
  mapCustomer,
  mapErrorCode,
  mapNote,
  mapOrder,
  mapPasswordReset,
  mapProfile,
  mapQaAudit,
  mapRemoteSession,
  mapSlaPolicy,
  mapSop,
  mapTemplate,
  mapTicket,
} from "./mappers";

// Per-collection row caps for the initial workspace payload. Lists are
// searched/paginated client-side within these windows; a "truncated" flag is
// returned so the UI can say that older records exist.
export const LIMITS = {
  customers: 1000,
  orders: 3000,
  conversations: 500,
  calls: 500,
  tickets: 1000,
  notes: 500,
  sops: 500,
  errorCodes: 500,
  remoteSessions: 300,
  passwordResets: 300,
  emailTemplates: 300,
  qaAudits: 500,
  agents: 500,
} as const;

export class WorkspaceLoadError extends Error {}

/** Loads everything the agent desktop needs, through the user's RLS-scoped client. */
export async function loadWorkspace(supabase: SupabaseClient, me: AgentProfile): Promise<WorkspaceData> {
  const q = <K extends keyof typeof LIMITS>(table: string, key: K, order: string | null) => {
    let query = supabase.from(table).select("*").limit(LIMITS[key] + 1);
    if (order) query = query.order(order, { ascending: false });
    return query;
  };

  const [
    agents,
    customers,
    orders,
    conversations,
    calls,
    tickets,
    notes,
    sops,
    errorCodes,
    remoteSessions,
    passwordResets,
    emailTemplates,
    qaAudits,
    slaPolicies,
  ] = await Promise.all([
    q("agent_profiles", "agents", null).order("full_name", { ascending: true }),
    q("customers", "customers", "created_at"),
    q("customer_orders", "orders", "created_at"),
    q("conversations", "conversations", "last_activity_at"),
    q("calls", "calls", "created_at"),
    q("tickets", "tickets", "created_at"),
    q("notes", "notes", "created_at"),
    q("sops", "sops", "last_updated_at"),
    q("error_codes", "errorCodes", null).order("code", { ascending: true }),
    q("remote_sessions", "remoteSessions", "created_at"),
    q("password_resets", "passwordResets", "created_at"),
    q("email_templates", "emailTemplates", null).order("name", { ascending: true }),
    q("qa_audits", "qaAudits", "created_at"),
    supabase.from("sla_policies").select("*"),
  ]);

  const results = {
    agents,
    customers,
    orders,
    conversations,
    calls,
    tickets,
    notes,
    sops,
    errorCodes,
    remoteSessions,
    passwordResets,
    emailTemplates,
    qaAudits,
    slaPolicies,
  };
  for (const [name, res] of Object.entries(results)) {
    if (res.error) {
      throw new WorkspaceLoadError(`Failed to load ${name}: ${res.error.message}`);
    }
  }

  const truncated: string[] = [];
  const take = <T,>(key: keyof typeof LIMITS, rows: T[] | null): T[] => {
    const list = rows ?? [];
    if (list.length > LIMITS[key]) {
      truncated.push(key);
      return list.slice(0, LIMITS[key]);
    }
    return list;
  };

  const ordersByCustomer = new Map<string, CustomerOrder[]>();
  for (const row of take("orders", orders.data)) {
    const o = mapOrder(row);
    const list = ordersByCustomer.get(o.customerId) ?? [];
    list.push(o);
    ordersByCustomer.set(o.customerId, list);
  }

  return {
    me,
    agents: take("agents", agents.data).map(mapProfile),
    customers: take("customers", customers.data).map((c) => mapCustomer(c, ordersByCustomer.get(c.id) ?? [])),
    conversations: take("conversations", conversations.data).map(mapConversation),
    calls: take("calls", calls.data).map(mapCall),
    tickets: take("tickets", tickets.data).map(mapTicket),
    notes: take("notes", notes.data).map(mapNote),
    sops: take("sops", sops.data).map(mapSop),
    errorCodes: take("errorCodes", errorCodes.data).map(mapErrorCode),
    remoteSessions: take("remoteSessions", remoteSessions.data).map(mapRemoteSession),
    passwordResets: take("passwordResets", passwordResets.data).map(mapPasswordReset),
    emailTemplates: take("emailTemplates", emailTemplates.data).map(mapTemplate),
    qaAudits: take("qaAudits", qaAudits.data).map(mapQaAudit),
    slaPolicies: (slaPolicies.data ?? []).map(mapSlaPolicy),
    truncated,
    features: { ai: isAiConfigured(), outboundEmail: isOutboundEmailConfigured() },
    loadedAt: new Date().toISOString(),
  };
}
