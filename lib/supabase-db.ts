import { getAdminSupabase } from "./supabase";
import { SEED_DATA } from "./seed";
import { WorkspaceData } from "./types";

export async function readFromSupabase(): Promise<WorkspaceData | null> {
  const sb = getAdminSupabase();
  if (!sb) return null;

  try {
    const [
      customersRes,
      ordersRes,
      convsRes,
      msgsRes,
      callsRes,
      ticketsRes,
      histRes,
      notesRes,
      sopsRes,
      errRes,
      remRes,
      pwrRes,
      tplRes,
      teamRes,
    ] = await Promise.all([
      sb.from("customers").select("*").order("created_at", { ascending: false }),
      sb.from("customer_orders").select("*"),
      sb.from("conversations").select("*").order("created_at", { ascending: false }),
      sb.from("conversation_messages").select("*").order("created_at", { ascending: true }),
      sb.from("calls").select("*").order("created_at", { ascending: false }),
      sb.from("tickets").select("*").order("created_at", { ascending: false }),
      sb.from("ticket_history").select("*").order("created_at", { ascending: true }),
      sb.from("notes").select("*").order("created_at", { ascending: false }),
      sb.from("sops").select("*"),
      sb.from("error_codes").select("*"),
      sb.from("remote_sessions").select("*").order("created_at", { ascending: false }),
      sb.from("password_resets").select("*").order("created_at", { ascending: false }),
      sb.from("email_templates").select("*"),
      sb.from("team_agents").select("*"),
    ]);

    if (customersRes.error || !customersRes.data || customersRes.data.length === 0) {
      return null;
    }

    const ordersByCust = new Map<string, WorkspaceData["customers"][0]["orders"]>();
    for (const o of ordersRes.data || []) {
      const arr = ordersByCust.get(o.customer_id) || [];
      arr.push({
        orderId: o.order_id,
        item: o.item,
        amount: o.amount,
        status: o.status,
        trackingNumber: o.tracking_number || undefined,
        date: o.order_date,
      });
      ordersByCust.set(o.customer_id, arr);
    }

    const msgsByConv = new Map<string, WorkspaceData["conversations"][0]["messages"]>();
    for (const m of msgsRes.data || []) {
      const arr = msgsByConv.get(m.conversation_id) || [];
      arr.push({
        id: m.id,
        sender: m.sender,
        senderName: m.sender_name,
        body: m.body,
        timestamp: m.timestamp_label,
        isInternalNote: m.is_internal_note,
      });
      msgsByConv.set(m.conversation_id, arr);
    }

    const histByTkt = new Map<string, WorkspaceData["tickets"][0]["history"]>();
    for (const h of histRes.data || []) {
      const arr = histByTkt.get(h.ticket_id) || [];
      arr.push({
        id: h.id,
        action: h.action,
        actor: h.actor,
        timestamp: h.timestamp_label,
      });
      histByTkt.set(h.ticket_id, arr);
    }

    return {
      customers: customersRes.data.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        company: c.company,
        tier: c.tier,
        location: c.location,
        tags: c.tags || [],
        accountHealth: c.account_health,
        joinedAt: c.joined_at,
        orders: ordersByCust.get(c.id) || [],
      })),
      conversations: (convsRes.data || []).map((cv) => ({
        id: cv.id,
        customerId: cv.customer_id,
        customerName: cv.customer_name,
        channel: cv.channel,
        subject: cv.subject,
        category: cv.category,
        status: cv.status,
        priority: cv.priority,
        assignee: cv.assignee,
        unread: cv.unread,
        followUpAt: cv.follow_up_at || undefined,
        tags: cv.tags || [],
        updatedAt: cv.updated_at,
        messages: msgsByConv.get(cv.id) || [],
      })),
      calls: (callsRes.data || []).map((cl) => ({
        id: cl.id,
        customerId: cl.customer_id,
        customerName: cl.customer_name,
        phone: cl.phone,
        direction: cl.direction,
        durationSec: cl.duration_sec,
        disposition: cl.disposition,
        notes: cl.notes,
        aiSummary: cl.ai_summary,
        timestamp: cl.timestamp_label,
      })),
      tickets: (ticketsRes.data || []).map((t) => ({
        id: t.id,
        ticketNumber: t.ticket_number,
        customerId: t.customer_id,
        customerName: t.customer_name,
        subject: t.subject,
        description: t.description,
        category: t.category,
        priority: t.priority,
        status: t.status,
        slaMinutesLeft: t.sla_minutes_left,
        assignee: t.assignee,
        escalated: t.escalated,
        linkedNoteIds: t.linked_note_ids || [],
        createdAt: t.created_at_label,
        history: histByTkt.get(t.id) || [],
      })),
      notes: (notesRes.data || []).map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        content: n.content,
        customerId: n.customer_id || undefined,
        customerName: n.customer_name || undefined,
        ticketId: n.ticket_id || undefined,
        author: n.author,
        pinned: n.pinned,
        createdAt: n.created_at_label,
      })),
      sops: (sopsRes.data || []).map((s) => ({
        id: s.id,
        title: s.title,
        category: s.category,
        summary: s.summary,
        steps: s.steps || [],
        tags: s.tags || [],
        updatedAt: s.updated_at,
      })),
      errorCodes: (errRes.data || []).map((e) => ({
        code: e.code,
        title: e.title,
        category: e.category,
        cause: e.cause,
        resolutionSteps: e.resolution_steps || [],
      })),
      remoteSessions: (remRes.data || []).map((r) => ({
        id: r.id,
        customerId: r.customer_id,
        customerName: r.customer_name,
        tool: r.tool,
        sessionCode: r.session_code,
        issue: r.issue,
        status: r.status,
        agent: r.agent,
        createdAt: r.created_at_label,
      })),
      passwordResets: (pwrRes.data || []).map((p) => ({
        id: p.id,
        customerId: p.customer_id,
        customerName: p.customer_name,
        email: p.email,
        verifiedBy: p.verified_by,
        status: p.status,
        timestamp: p.timestamp_label,
      })),
      emailTemplates: (tplRes.data || []).map((tp) => ({
        id: tp.id,
        name: tp.name,
        category: tp.category,
        subject: tp.subject,
        body: tp.body,
      })),
      teamAgents: (teamRes.data || []).map((ag) => ({
        id: ag.id,
        name: ag.name,
        role: ag.role,
        status: ag.status,
        callsHandled: ag.calls_handled,
        emailsHandled: ag.emails_handled,
        ticketsResolved: ag.tickets_resolved,
        ahtSec: ag.aht_sec,
        fcrPercent: ag.fcr_percent,
        csat: Number(ag.csat),
      })),
      qaAudits: SEED_DATA.qaAudits,
    };
  } catch (err) {
    console.error("Supabase read error:", err);
    return null;
  }
}

export async function syncActionToSupabase(
  action: string,
  payload: Record<string, unknown>,
  data: WorkspaceData
) {
  const sb = getAdminSupabase();
  if (!sb) return;

  try {
    switch (action) {
      case "add_message": {
        const conv = data.conversations.find((c) => c.id === payload.conversationId);
        const latest = conv?.messages[conv.messages.length - 1];
        if (conv && latest) {
          await sb.from("conversation_messages").insert({
            id: latest.id,
            conversation_id: conv.id,
            sender: latest.sender,
            sender_name: latest.senderName,
            body: latest.body,
            timestamp_label: latest.timestamp,
            is_internal_note: Boolean(latest.isInternalNote),
          });
          await sb
            .from("conversations")
            .update({ updated_at: "Just now", unread: false })
            .eq("id", conv.id);
        }
        break;
      }
      case "create_conversation": {
        const conv = data.conversations[0];
        if (conv) {
          await sb.from("conversations").insert({
            id: conv.id,
            customer_id: conv.customerId,
            customer_name: conv.customerName,
            channel: conv.channel,
            subject: conv.subject,
            category: conv.category,
            status: conv.status,
            priority: conv.priority,
            assignee: conv.assignee,
            unread: conv.unread,
            tags: conv.tags,
            updated_at: conv.updatedAt,
          });
          if (conv.messages[0]) {
            await sb.from("conversation_messages").insert({
              id: conv.messages[0].id,
              conversation_id: conv.id,
              sender: conv.messages[0].sender,
              sender_name: conv.messages[0].senderName,
              body: conv.messages[0].body,
              timestamp_label: conv.messages[0].timestamp,
              is_internal_note: false,
            });
          }
        }
        break;
      }
      case "update_conversation": {
        const conv = data.conversations.find((c) => c.id === payload.conversationId);
        if (conv) {
          await sb
            .from("conversations")
            .update({
              status: conv.status,
              follow_up_at: conv.followUpAt || null,
              assignee: conv.assignee,
              updated_at: "Just now",
            })
            .eq("id", conv.id);
        }
        break;
      }
      case "create_ticket": {
        const t = data.tickets[0];
        if (t) {
          await sb.from("tickets").insert({
            id: t.id,
            ticket_number: t.ticketNumber,
            customer_id: t.customerId,
            customer_name: t.customerName,
            subject: t.subject,
            description: t.description,
            category: t.category,
            priority: t.priority,
            status: t.status,
            sla_minutes_left: t.slaMinutesLeft,
            assignee: t.assignee,
            escalated: t.escalated,
            linked_note_ids: t.linkedNoteIds,
            created_at_label: t.createdAt,
          });
          if (t.history[0]) {
            await sb.from("ticket_history").insert({
              id: t.history[0].id,
              ticket_id: t.id,
              action: t.history[0].action,
              actor: t.history[0].actor,
              timestamp_label: t.history[0].timestamp,
            });
          }
        }
        break;
      }
      case "update_ticket": {
        const t = data.tickets.find((x) => x.id === payload.ticketId);
        if (t) {
          await sb
            .from("tickets")
            .update({
              status: t.status,
              priority: t.priority,
              escalated: t.escalated,
              sla_minutes_left: t.slaMinutesLeft,
            })
            .eq("id", t.id);
          const latestHist = t.history[t.history.length - 1];
          if (latestHist) {
            await sb.from("ticket_history").upsert({
              id: latestHist.id,
              ticket_id: t.id,
              action: latestHist.action,
              actor: latestHist.actor,
              timestamp_label: latestHist.timestamp,
            });
          }
        }
        break;
      }
      case "log_call": {
        const c = data.calls[0];
        if (c) {
          await sb.from("calls").insert({
            id: c.id,
            customer_id: c.customerId,
            customer_name: c.customerName,
            phone: c.phone,
            direction: c.direction,
            duration_sec: c.durationSec,
            disposition: c.disposition,
            notes: c.notes,
            ai_summary: c.aiSummary,
            timestamp_label: c.timestamp,
          });
        }
        break;
      }
      case "add_note": {
        const n = data.notes[0];
        if (n) {
          await sb.from("notes").insert({
            id: n.id,
            type: n.type,
            title: n.title,
            content: n.content,
            customer_id: n.customerId || null,
            customer_name: n.customerName || null,
            ticket_id: n.ticketId || null,
            author: n.author,
            pinned: n.pinned,
            created_at_label: n.createdAt,
          });
        }
        break;
      }
      case "toggle_pin_note": {
        const n = data.notes.find((x) => x.id === payload.noteId);
        if (n) {
          await sb.from("notes").update({ pinned: n.pinned }).eq("id", n.id);
        }
        break;
      }
      case "add_remote_session": {
        const r = data.remoteSessions[0];
        if (r) {
          await sb.from("remote_sessions").insert({
            id: r.id,
            customer_id: r.customerId,
            customer_name: r.customerName,
            tool: r.tool,
            session_code: r.sessionCode,
            issue: r.issue,
            status: r.status,
            agent: r.agent,
            created_at_label: r.createdAt,
          });
        }
        break;
      }
      case "update_remote_session": {
        const r = data.remoteSessions.find((x) => x.id === payload.sessionId);
        if (r) {
          await sb.from("remote_sessions").update({ status: r.status }).eq("id", r.id);
        }
        break;
      }
      case "trigger_password_reset": {
        const p = data.passwordResets[0];
        if (p) {
          await sb.from("password_resets").insert({
            id: p.id,
            customer_id: p.customerId,
            customer_name: p.customerName,
            email: p.email,
            verified_by: p.verifiedBy,
            status: p.status,
            timestamp_label: p.timestamp,
          });
        }
        break;
      }
      case "add_customer": {
        const c = data.customers[0];
        if (c) {
          await sb.from("customers").insert({
            id: c.id,
            name: c.name,
            email: c.email,
            phone: c.phone,
            company: c.company,
            tier: c.tier,
            location: c.location,
            tags: c.tags,
            account_health: c.accountHealth,
            joined_at: c.joinedAt,
          });
        }
        break;
      }
    }
  } catch (err) {
    console.error("Supabase sync error:", err);
  }
}
