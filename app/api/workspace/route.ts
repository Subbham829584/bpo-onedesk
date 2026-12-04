import { NextRequest, NextResponse } from "next/server";
import { readWorkspaceData, writeWorkspaceData } from "@/lib/store";
import { readFromSupabase, syncActionToSupabase } from "@/lib/supabase-db";
import { SEED_DATA } from "@/lib/seed";
import {
  CallDisposition,
  ChannelType,
  TicketPriority,
  TicketStatus,
} from "@/lib/types";

export async function GET() {
  const sbData = await readFromSupabase();
  const data = sbData || readWorkspaceData();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, payload } = body as { action: string; payload: Record<string, unknown> };
    const data = readWorkspaceData();

    switch (action) {
      case "add_message": {
        const { conversationId, text, isInternalNote, senderName } = payload as {
          conversationId: string;
          text: string;
          isInternalNote?: boolean;
          senderName?: string;
        };
        const conv = data.conversations.find((c) => c.id === conversationId);
        if (conv && text?.trim()) {
          conv.messages.push({
            id: `m-${Date.now()}`,
            sender: "agent",
            senderName: senderName || "Ananya (You)",
            body: text.trim(),
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            isInternalNote: Boolean(isInternalNote),
          });
          conv.updatedAt = "Just now";
          conv.unread = false;
          if (!isInternalNote && conv.channel === "email") {
            const me = data.teamAgents.find((a) => a.id === "ag-1");
            if (me) me.emailsHandled += 1;
          }
        }
        break;
      }

      case "create_conversation": {
        const { customerId, channel, subject, body: msgBody, priority } = payload as {
          customerId: string;
          channel: ChannelType;
          subject: string;
          body: string;
          priority?: TicketPriority;
        };
        const customer = data.customers.find((c) => c.id === customerId) || data.customers[0];
        if (customer && subject?.trim()) {
          data.conversations.unshift({
            id: `conv-${Date.now()}`,
            customerId: customer.id,
            customerName: customer.name,
            channel: channel || "email",
            subject: subject.trim(),
            category: "General Support",
            status: "open",
            priority: priority || "Medium",
            assignee: "Ananya (You)",
            unread: false,
            tags: [channel || "email"],
            updatedAt: "Just now",
            messages: [
              {
                id: `m-${Date.now()}`,
                sender: "agent",
                senderName: "Ananya (You)",
                body: msgBody?.trim() || subject.trim(),
                timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              },
            ],
          });
          const me = data.teamAgents.find((a) => a.id === "ag-1");
          if (me) me.emailsHandled += 1;
        }
        break;
      }

      case "update_conversation": {
        const { conversationId, status, followUpAt, assignee } = payload as {
          conversationId: string;
          status?: "open" | "pending" | "resolved";
          followUpAt?: string;
          assignee?: string;
        };
        const conv = data.conversations.find((c) => c.id === conversationId);
        if (conv) {
          if (status) conv.status = status;
          if (followUpAt !== undefined) conv.followUpAt = followUpAt;
          if (assignee) conv.assignee = assignee;
          conv.updatedAt = "Just now";
        }
        break;
      }

      case "create_ticket": {
        const { customerId, subject, description, category, priority } = payload as {
          customerId: string;
          subject: string;
          description: string;
          category?: string;
          priority?: TicketPriority;
        };
        const customer = data.customers.find((c) => c.id === customerId) || data.customers[0];
        const nextNum = 1024 + data.tickets.length + 1;
        const slaMap: Record<TicketPriority, number> = {
          Critical: 15,
          High: 45,
          Medium: 120,
          Low: 240,
        };
        const prio: TicketPriority = priority || "Medium";
        data.tickets.unshift({
          id: `tkt-${Date.now()}`,
          ticketNumber: String(nextNum),
          customerId: customer.id,
          customerName: customer.name,
          subject: subject.trim(),
          description: description?.trim() || "Logged via BPO OneDesk workspace.",
          category: category || "General",
          priority: prio,
          status: "Open",
          slaMinutesLeft: slaMap[prio],
          assignee: "Ananya (You)",
          escalated: prio === "Critical",
          linkedNoteIds: [],
          createdAt: "Just now",
          history: [
            {
              id: `h-${Date.now()}`,
              action: `Ticket #${nextNum} created (${prio} priority)`,
              actor: "Ananya (You)",
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            },
          ],
        });
        break;
      }

      case "update_ticket": {
        const { ticketId, status, priority, escalated, assignee } = payload as {
          ticketId: string;
          status?: TicketStatus;
          priority?: TicketPriority;
          escalated?: boolean;
          assignee?: string;
        };
        const tkt = data.tickets.find((t) => t.id === ticketId);
        if (tkt) {
          const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          if (status && status !== tkt.status) {
            tkt.status = status;
            tkt.history.push({ id: `h-${Date.now()}`, action: `Status changed to ${status}`, actor: "Ananya (You)", timestamp: ts });
            if (status === "Resolved") {
              tkt.slaMinutesLeft = 0;
              const me = data.teamAgents.find((a) => a.id === "ag-1");
              if (me) me.ticketsResolved += 1;
            }
          }
          if (priority && priority !== tkt.priority) {
            tkt.priority = priority;
            tkt.history.push({ id: `h-${Date.now()}`, action: `Priority changed to ${priority}`, actor: "Ananya (You)", timestamp: ts });
          }
          if (assignee && assignee !== tkt.assignee) {
            tkt.assignee = assignee;
            tkt.history.push({ id: `h-${Date.now()}`, action: `Reassigned to ${assignee}`, actor: "Team Lead", timestamp: ts });
          }
          if (typeof escalated === "boolean" && escalated !== tkt.escalated) {
            tkt.escalated = escalated;
            tkt.history.push({
              id: `h-${Date.now()}`,
              action: escalated ? "Escalated to Tier 2 / Team Lead" : "Escalation cleared",
              actor: "Ananya (You)",
              timestamp: ts,
            });
          }
        }
        break;
      }

      case "add_qa_audit": {
        const {
          agentName,
          referenceType,
          referenceId,
          greetingScore,
          kycScore,
          sopScore,
          communicationScore,
          dispositionScore,
          feedback,
        } = payload as {
          agentName: string;
          referenceType: "Call" | "Ticket" | "Email";
          referenceId: string;
          greetingScore: number;
          kycScore: number;
          sopScore: number;
          communicationScore: number;
          dispositionScore: number;
          feedback: string;
        };
        const total =
          Number(greetingScore) +
          Number(kycScore) +
          Number(sopScore) +
          Number(communicationScore) +
          Number(dispositionScore);
        if (!data.qaAudits) data.qaAudits = [];
        data.qaAudits.unshift({
          id: `qa-${Date.now()}`,
          agentName: agentName || "Ananya (You)",
          auditorName: "Rohan Das (Team Lead)",
          referenceType: referenceType || "Ticket",
          referenceId: referenceId || "#1024",
          greetingScore: Number(greetingScore),
          kycScore: Number(kycScore),
          sopScore: Number(sopScore),
          communicationScore: Number(communicationScore),
          dispositionScore: Number(dispositionScore),
          totalScore: total,
          feedback: feedback || "Reviewed in QA Audit.",
          createdAt: "Just now",
        });
        break;
      }

      case "log_call": {
        const { customerId, customerName, phone, direction, durationSec, disposition, notes, aiSummary } = payload as {
          customerId?: string;
          customerName: string;
          phone: string;
          direction: "inbound" | "outbound";
          durationSec: number;
          disposition: CallDisposition;
          notes: string;
          aiSummary: string;
        };
        data.calls.unshift({
          id: `call-${Date.now()}`,
          customerId: customerId || "cust-1",
          customerName: customerName || "Unknown Caller",
          phone: phone || "+91 98765 43210",
          direction: direction || "outbound",
          durationSec: durationSec || 60,
          disposition: disposition || "Resolved",
          notes: notes || "",
          aiSummary: aiSummary || notes || "Call completed.",
          timestamp: "Just now",
        });
        const me = data.teamAgents.find((a) => a.id === "ag-1");
        if (me) me.callsHandled += 1;
        break;
      }

      case "add_note": {
        const { type, title, content, customerId, ticketId } = payload as {
          type: "customer" | "personal" | "handover" | "process_update";
          title: string;
          content: string;
          customerId?: string;
          ticketId?: string;
        };
        const customer = customerId ? data.customers.find((c) => c.id === customerId) : undefined;
        const noteId = `note-${Date.now()}`;
        data.notes.unshift({
          id: noteId,
          type: type || "personal",
          title: title.trim(),
          content: content.trim(),
          customerId: customer?.id,
          customerName: customer?.name,
          ticketId: ticketId || undefined,
          author: "Ananya (You)",
          pinned: type === "handover",
          createdAt: "Just now",
        });
        if (ticketId) {
          const tkt = data.tickets.find((t) => t.id === ticketId);
          if (tkt && !tkt.linkedNoteIds.includes(noteId)) {
            tkt.linkedNoteIds.push(noteId);
          }
        }
        break;
      }

      case "toggle_pin_note": {
        const { noteId } = payload as { noteId: string };
        const note = data.notes.find((n) => n.id === noteId);
        if (note) note.pinned = !note.pinned;
        break;
      }

      case "add_remote_session": {
        const { customerId, tool, sessionCode, issue } = payload as {
          customerId: string;
          tool: "AnyDesk" | "TeamViewer" | "QuickAssist";
          sessionCode: string;
          issue: string;
        };
        const customer = data.customers.find((c) => c.id === customerId) || data.customers[0];
        data.remoteSessions.unshift({
          id: `rem-${Date.now()}`,
          customerId: customer.id,
          customerName: customer.name,
          tool: tool || "AnyDesk",
          sessionCode: sessionCode.trim(),
          issue: issue.trim(),
          status: "Active",
          agent: "Ananya (You)",
          createdAt: "Just now",
        });
        break;
      }

      case "update_remote_session": {
        const { sessionId, status } = payload as {
          sessionId: string;
          status: "Requested" | "Active" | "Completed";
        };
        const s = data.remoteSessions.find((r) => r.id === sessionId);
        if (s) s.status = status;
        break;
      }

      case "trigger_password_reset": {
        const { customerId, verifiedBy } = payload as {
          customerId: string;
          verifiedBy: string;
        };
        const customer = data.customers.find((c) => c.id === customerId) || data.customers[0];
        data.passwordResets.unshift({
          id: `pwr-${Date.now()}`,
          customerId: customer.id,
          customerName: customer.name,
          email: customer.email,
          verifiedBy: verifiedBy || "Employee ID + Billing Last 4",
          status: "Reset Sent",
          timestamp: "Just now",
        });
        break;
      }

      case "add_customer": {
        const { name, email, phone, company, tier, location } = payload as {
          name: string;
          email: string;
          phone: string;
          company: string;
          tier: "VIP" | "Enterprise" | "Standard";
          location: string;
        };
        data.customers.unshift({
          id: `cust-${Date.now()}`,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          company: company.trim() || "Independent",
          tier: tier || "Standard",
          location: location.trim() || "India",
          tags: [tier || "Standard"],
          accountHealth: "Healthy",
          orders: [],
          joinedAt: new Date().toISOString().slice(0, 10),
        });
        break;
      }

      case "reset_demo_data": {
        writeWorkspaceData(SEED_DATA);
        return NextResponse.json(SEED_DATA);
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }

    const updated = writeWorkspaceData(data);
    await syncActionToSupabase(action, payload, updated);
    return NextResponse.json(updated);
  } catch (err) {
    console.error("Workspace API error:", err);
    return NextResponse.json({ error: "Failed to process workspace update" }, { status: 500 });
  }
}
