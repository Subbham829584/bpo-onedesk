// Maps Postgres rows (snake_case, as returned by PostgREST) to domain types.
import type {
  AgentProfile,
  AgentRole,
  AgentStatus,
  AuditEntry,
  CallRecord,
  Conversation,
  ConversationMessage,
  Customer,
  CustomerOrder,
  EmailTemplate,
  ErrorCode,
  NoteItem,
  PasswordResetRequest,
  QaAudit,
  RemoteSession,
  SlaPolicy,
  SopArticle,
  Ticket,
  TicketEvent,
} from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export interface ProfileRow extends Row {
  id: string;
  email: string;
  full_name: string;
  role: AgentRole;
  status: AgentStatus;
}

export const mapProfile = (r: Row): AgentProfile => ({
  id: r.id,
  email: r.email,
  fullName: r.full_name,
  role: r.role,
  status: r.status,
  employeeId: r.employee_id ?? null,
  department: r.department ?? null,
  shift: r.shift ?? null,
  phone: r.phone ?? null,
  location: r.location ?? null,
  skills: r.skills ?? null,
  bio: r.bio ?? null,
  isActive: Boolean(r.is_active),
  passwordSet: Boolean(r.password_set),
  approvalStatus: (r.approval_status ?? "approved") as AgentProfile["approvalStatus"],
  approvedAt: r.approved_at ?? null,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at ?? null,
});

export const mapOrder = (r: Row): CustomerOrder => ({
  orderId: r.order_id,
  customerId: r.customer_id,
  item: r.item,
  amount: r.amount,
  status: r.status,
  trackingNumber: r.tracking_number ?? null,
  orderDate: r.order_date,
});

export const mapCustomer = (r: Row, orders: CustomerOrder[] = []): Customer => ({
  id: r.id,
  name: r.name,
  email: r.email,
  phone: r.phone ?? "",
  company: r.company ?? "",
  tier: r.tier,
  location: r.location ?? "",
  tags: r.tags ?? [],
  accountHealth: r.account_health,
  joinedAt: r.joined_at,
  createdAt: r.created_at,
  orders,
});

export const mapConversation = (r: Row): Conversation => ({
  id: r.id,
  customerId: r.customer_id,
  customerName: r.customer_name,
  channel: r.channel,
  subject: r.subject,
  category: r.category,
  status: r.status,
  priority: r.priority,
  assignedTo: r.assigned_to ?? null,
  unread: Boolean(r.unread),
  followUpDue: r.follow_up_due ?? null,
  tags: r.tags ?? [],
  lastActivityAt: r.last_activity_at ?? r.created_at,
  createdAt: r.created_at,
});

export const mapMessage = (r: Row): ConversationMessage => ({
  id: r.id,
  conversationId: r.conversation_id,
  sender: r.sender,
  senderName: r.sender_name,
  body: r.body,
  isInternalNote: Boolean(r.is_internal_note),
  deliveryStatus: r.delivery_status ?? "not_applicable",
  authorId: r.author_id ?? null,
  createdAt: r.created_at,
});

export const mapCall = (r: Row): CallRecord => ({
  id: r.id,
  customerId: r.customer_id,
  customerName: r.customer_name,
  phone: r.phone,
  direction: r.direction,
  durationSec: r.duration_sec,
  disposition: r.disposition,
  notes: r.notes ?? "",
  aiSummary: r.ai_summary ?? "",
  agentId: r.agent_id ?? null,
  createdAt: r.created_at,
});

export const mapTicket = (r: Row): Ticket => ({
  id: r.id,
  ticketNumber: r.ticket_number,
  customerId: r.customer_id,
  customerName: r.customer_name,
  subject: r.subject,
  description: r.description,
  category: r.category,
  priority: r.priority,
  status: r.status,
  slaDueAt: r.sla_due_at ?? null,
  resolvedAt: r.resolved_at ?? null,
  resolvedBy: r.resolved_by ?? null,
  assignedTo: r.assigned_to ?? null,
  escalated: Boolean(r.escalated),
  createdBy: r.created_by ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at ?? r.created_at,
});

export const mapTicketEvent = (r: Row): TicketEvent => ({
  id: r.id,
  ticketId: r.ticket_id,
  kind: r.kind ?? "event",
  action: r.action,
  actor: r.actor,
  actorId: r.actor_id ?? null,
  createdAt: r.created_at,
});

export const mapNote = (r: Row): NoteItem => ({
  id: r.id,
  type: r.type,
  title: r.title,
  content: r.content,
  customerId: r.customer_id ?? null,
  customerName: r.customer_name ?? null,
  ticketId: r.ticket_id ?? null,
  authorId: r.author_id ?? null,
  author: r.author,
  pinned: Boolean(r.pinned),
  createdAt: r.created_at,
  updatedAt: r.updated_at ?? r.created_at,
});

export const mapSop = (r: Row): SopArticle => ({
  id: r.id,
  title: r.title,
  category: r.category,
  summary: r.summary,
  steps: r.steps ?? [],
  tags: r.tags ?? [],
  createdBy: r.created_by ?? null,
  updatedAt: r.last_updated_at ?? r.created_at,
});

export const mapErrorCode = (r: Row): ErrorCode => ({
  code: r.code,
  title: r.title,
  category: r.category,
  cause: r.cause,
  resolutionSteps: r.resolution_steps ?? [],
  createdBy: r.created_by ?? null,
});

export const mapRemoteSession = (r: Row): RemoteSession => ({
  id: r.id,
  customerId: r.customer_id,
  customerName: r.customer_name,
  tool: r.tool,
  sessionCode: r.session_code,
  issue: r.issue,
  status: r.status,
  agentId: r.agent_id ?? null,
  agentName: r.agent ?? "",
  createdAt: r.created_at,
});

export const mapPasswordReset = (r: Row): PasswordResetRequest => ({
  id: r.id,
  customerId: r.customer_id,
  customerName: r.customer_name,
  email: r.email,
  verifiedBy: r.verified_by,
  status: r.status,
  requestedBy: r.requested_by ?? null,
  createdAt: r.created_at,
});

export const mapTemplate = (r: Row): EmailTemplate => ({
  id: r.id,
  name: r.name,
  category: r.category,
  subject: r.subject,
  body: r.body,
  createdBy: r.created_by ?? null,
});

export const mapQaAudit = (r: Row): QaAudit => ({
  id: r.id,
  agentId: r.agent_id,
  auditorId: r.auditor_id ?? null,
  referenceType: r.reference_type,
  referenceId: r.reference_id,
  greetingScore: r.greeting_score,
  kycScore: r.kyc_score,
  sopScore: r.sop_score,
  communicationScore: r.communication_score,
  dispositionScore: r.disposition_score,
  totalScore: r.total_score,
  feedback: r.feedback,
  createdAt: r.created_at,
});

export const mapSlaPolicy = (r: Row): SlaPolicy => ({
  priority: r.priority,
  resolutionMinutes: r.resolution_minutes,
});

export const mapAuditEntry = (r: Row): AuditEntry => ({
  id: r.id,
  actorId: r.actor_id ?? null,
  actorName: r.actor_name ?? "System",
  action: r.action,
  targetType: r.target_type ?? null,
  targetId: r.target_id ?? null,
  targetLabel: r.target_label ?? null,
  details: (r.details ?? {}) as Record<string, unknown>,
  createdAt: r.created_at,
});
