export type AgentRole = "cx" | "tech" | "process" | "tl";
export type AgentStatus = "Online" | "On Call" | "Break" | "Busy";
export type ChannelType = "email" | "whatsapp" | "chat" | "voice";
export type TicketPriority = "Low" | "Medium" | "High" | "Critical";
export type TicketStatus = "Open" | "Pending" | "In Progress" | "Resolved";
export type CallDisposition = "Resolved" | "Escalated" | "Follow-up" | "Missed";

export interface CustomerOrder {
  orderId: string;
  item: string;
  amount: string;
  status: "Fulfilled" | "In Transit" | "Refunded" | "Pending";
  trackingNumber?: string;
  date: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  tier: "VIP" | "Enterprise" | "Standard";
  location: string;
  tags: string[];
  accountHealth: "Healthy" | "At Risk" | "Escalated";
  orders: CustomerOrder[];
  joinedAt: string;
}

export interface ConversationMessage {
  id: string;
  sender: "customer" | "agent" | "system";
  senderName: string;
  body: string;
  timestamp: string;
  isInternalNote?: boolean;
}

export interface Conversation {
  id: string;
  customerId: string;
  customerName: string;
  channel: ChannelType;
  subject: string;
  category: string;
  status: "open" | "pending" | "resolved";
  priority: TicketPriority;
  assignee: string;
  unread: boolean;
  followUpAt?: string;
  tags: string[];
  messages: ConversationMessage[];
  updatedAt: string;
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
  timestamp: string;
}

export interface TicketHistoryEntry {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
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
  slaMinutesLeft: number;
  assignee: string;
  escalated: boolean;
  linkedNoteIds: string[];
  history: TicketHistoryEntry[];
  createdAt: string;
}

export interface NoteItem {
  id: string;
  type: "customer" | "personal" | "handover" | "process_update";
  title: string;
  content: string;
  customerId?: string;
  customerName?: string;
  ticketId?: string;
  author: string;
  pinned: boolean;
  createdAt: string;
}

export interface SopArticle {
  id: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  tags: string[];
  updatedAt: string;
}

export interface ErrorCode {
  code: string;
  title: string;
  category: string;
  cause: string;
  resolutionSteps: string[];
}

export interface RemoteSession {
  id: string;
  customerId: string;
  customerName: string;
  tool: "AnyDesk" | "TeamViewer" | "QuickAssist";
  sessionCode: string;
  issue: string;
  status: "Requested" | "Active" | "Completed";
  agent: string;
  createdAt: string;
}

export interface PasswordResetRequest {
  id: string;
  customerId: string;
  customerName: string;
  email: string;
  verifiedBy: string;
  status: "Pending Verification" | "Reset Sent" | "Completed";
  timestamp: string;
}

export interface TeamAgentRow {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
  callsHandled: number;
  emailsHandled: number;
  ticketsResolved: number;
  ahtSec: number;
  fcrPercent: number;
  csat: number;
}

export interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  body: string;
}

export interface QaAudit {
  id: string;
  agentName: string;
  auditorName: string;
  referenceType: "Call" | "Ticket" | "Email";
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

export interface WorkspaceData {
  customers: Customer[];
  conversations: Conversation[];
  calls: CallRecord[];
  tickets: Ticket[];
  notes: NoteItem[];
  sops: SopArticle[];
  errorCodes: ErrorCode[];
  remoteSessions: RemoteSession[];
  passwordResets: PasswordResetRequest[];
  teamAgents: TeamAgentRow[];
  emailTemplates: EmailTemplate[];
  qaAudits: QaAudit[];
}
