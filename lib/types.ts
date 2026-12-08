// Domain types shared by server (data loading, actions) and client (views).
// All timestamps are ISO-8601 strings straight from Postgres.

export const AGENT_ROLES = ["cx", "tech", "process", "tl"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const AGENT_STATUSES = ["Online", "On Call", "Break", "Busy", "Offline"] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

export const CHANNELS = ["email", "whatsapp", "chat", "voice"] as const;
export type ChannelType = (typeof CHANNELS)[number];

export const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export type TicketPriority = (typeof PRIORITIES)[number];

export const TICKET_STATUSES = ["Open", "Pending", "In Progress", "Resolved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const CONVERSATION_STATUSES = ["open", "pending", "resolved"] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const CALL_DISPOSITIONS = ["Resolved", "Escalated", "Follow-up", "Missed"] as const;
export type CallDisposition = (typeof CALL_DISPOSITIONS)[number];

export const CUSTOMER_TIERS = ["VIP", "Enterprise", "Standard"] as const;
export type CustomerTier = (typeof CUSTOMER_TIERS)[number];

export const ACCOUNT_HEALTH = ["Healthy", "At Risk", "Escalated"] as const;
export type AccountHealth = (typeof ACCOUNT_HEALTH)[number];

export const ORDER_STATUSES = ["Fulfilled", "In Transit", "Refunded", "Pending"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const NOTE_TYPES = ["handover", "customer", "personal", "process_update"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const REMOTE_TOOLS = ["AnyDesk", "TeamViewer", "QuickAssist"] as const;
export type RemoteTool = (typeof REMOTE_TOOLS)[number];

export const REMOTE_STATUSES = ["Requested", "Active", "Completed"] as const;
export type RemoteStatus = (typeof REMOTE_STATUSES)[number];

export const RESET_STATUSES = ["Pending Verification", "Reset Sent", "Completed"] as const;
export type ResetStatus = (typeof RESET_STATUSES)[number];

export const QA_REFERENCE_TYPES = ["Call", "Ticket", "Email"] as const;
export type QaReferenceType = (typeof QA_REFERENCE_TYPES)[number];

export const ROLE_LABELS: Record<AgentRole, string> = {
  cx: "CX Agent",
  tech: "Tech Support",
  process: "Process Associate",
  tl: "Team Leader",
};

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface AgentProfile {
  id: string;
  email: string;
  fullName: string;
  role: AgentRole;
  status: AgentStatus;
  employeeId: string | null;
  department: string | null;
  shift: string | null;
  phone: string | null;
  location: string | null;
  skills: string | null;
  bio: string | null;
  isActive: boolean;
  passwordSet: boolean;
  /** pending = registered, waiting for a Team Lead; rejected = declined. */
  approvalStatus: ApprovalStatus;
  approvedAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface CustomerOrder {
  orderId: string;
  customerId: string;
  item: string;
  amount: string;
  status: OrderStatus;
  trackingNumber: string | null;
  orderDate: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  tier: CustomerTier;
  location: string;
  tags: string[];
  accountHealth: AccountHealth;
  joinedAt: string;
  createdAt: string;
  orders: CustomerOrder[];
}

export interface Conversation {
  id: string;
  customerId: string;
  customerName: string;
  channel: ChannelType;
  subject: string;
  category: string;
  status: ConversationStatus;
  priority: TicketPriority;
  assignedTo: string | null;
  unread: boolean;
  followUpDue: string | null;
  tags: string[];
  lastActivityAt: string;
  createdAt: string;
}

export type DeliveryStatus = "not_applicable" | "sent" | "failed" | "not_configured";

export interface ConversationMessage {
  id: string;
  conversationId: string;
  sender: "customer" | "agent" | "system";
  senderName: string;
  body: string;
  isInternalNote: boolean;
  deliveryStatus: DeliveryStatus;
  authorId: string | null;
  createdAt: string;
}

export interface CallRecord {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  direction: "inbound" | "outbound";
  durationSec: number;
  disposition: CallDisposition;
  notes: string;
  aiSummary: string;
  agentId: string | null;
  createdAt: string;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  subject: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  slaDueAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  assignedTo: string | null;
  escalated: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketEvent {
  id: string;
  ticketId: string;
  kind: "event" | "comment";
  action: string;
  actor: string;
  actorId: string | null;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  type: NoteType;
  title: string;
  content: string;
  customerId: string | null;
  customerName: string | null;
  ticketId: string | null;
  authorId: string | null;
  author: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SopArticle {
  id: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  tags: string[];
  createdBy: string | null;
  updatedAt: string;
}

export interface ErrorCode {
  code: string;
  title: string;
  category: string;
  cause: string;
  resolutionSteps: string[];
  createdBy: string | null;
}

export interface RemoteSession {
  id: string;
  customerId: string;
  customerName: string;
  tool: RemoteTool;
  sessionCode: string;
  issue: string;
  status: RemoteStatus;
  agentId: string | null;
  agentName: string;
  createdAt: string;
}

export interface PasswordResetRequest {
  id: string;
  customerId: string;
  customerName: string;
  email: string;
  verifiedBy: string;
  status: ResetStatus;
  requestedBy: string | null;
  createdAt: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  createdBy: string | null;
}

export interface QaAudit {
  id: string;
  agentId: string;
  auditorId: string | null;
  referenceType: QaReferenceType;
  referenceId: string;
  greetingScore: number;
  kycScore: number;
  sopScore: number;
  communicationScore: number;
  dispositionScore: number;
  totalScore: number;
  feedback: string;
  createdAt: string;
}

export interface SlaPolicy {
  priority: TicketPriority;
  resolutionMinutes: number;
}

export interface WorkspaceData {
  me: AgentProfile;
  agents: AgentProfile[];
  customers: Customer[];
  conversations: Conversation[];
  calls: CallRecord[];
  tickets: Ticket[];
  notes: NoteItem[];
  sops: SopArticle[];
  errorCodes: ErrorCode[];
  remoteSessions: RemoteSession[];
  passwordResets: PasswordResetRequest[];
  emailTemplates: EmailTemplate[];
  qaAudits: QaAudit[];
  slaPolicies: SlaPolicy[];
  /** Collections that hit the server-side row cap (older rows not loaded). */
  truncated: string[];
  /** Integrations available on the server. */
  features: { ai: boolean; outboundEmail: boolean };
  loadedAt: string;
}

// ---------- Analytics (loaded on demand, computed by Postgres RPCs) ----------

export interface AgentMetrics {
  agentId: string;
  fullName: string;
  role: AgentRole;
  status: AgentStatus;
  calls: number;
  avgCallSec: number;
  resolvedCallPct: number;
  emailsSent: number;
  ticketsResolved: number;
  qaAvg: number | null;
  qaCount: number | null;
}

export interface ActivityDay {
  day: string;
  calls: number;
  messages: number;
  ticketsCreated: number;
  ticketsResolved: number;
}

export interface SlaSummary {
  resolvedTotal: number;
  resolvedWithinSla: number;
  openTotal: number;
  openBreached: number;
}

export interface AnalyticsData {
  metrics: AgentMetrics[];
  trend: ActivityDay[];
  sla: SlaSummary;
}

// ---------- Server action results ----------

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

// ---------------------------------------------------------------- audit log

export const AUDIT_ACTIONS = [
  "account.registered",
  "account.invited",
  "account.approved",
  "account.rejected",
  "account.registration_deleted",
  "account.role_changed",
  "account.activated",
  "account.deactivated",
  "account.password_changed",
  "sla.updated",
  "customer.deleted",
  "ticket.deleted",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_LABELS: Record<AuditAction, string> = {
  "account.registered": "Registered an account",
  "account.invited": "Added an agent",
  "account.approved": "Approved a registration",
  "account.rejected": "Rejected a registration",
  "account.registration_deleted": "Deleted a registration",
  "account.role_changed": "Changed a role",
  "account.activated": "Reactivated an account",
  "account.deactivated": "Deactivated an account",
  "account.password_changed": "Changed their password",
  "sla.updated": "Changed an SLA policy",
  "customer.deleted": "Deleted a customer",
  "ticket.deleted": "Deleted a ticket",
};

export interface AuditEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}
