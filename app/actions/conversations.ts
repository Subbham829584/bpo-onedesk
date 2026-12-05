"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction, UserError } from "@/lib/actions";
import { mapMessage } from "@/lib/data/mappers";
import { sendCustomerEmail } from "@/lib/mailer";
import { CHANNELS, CONVERSATION_STATUSES, PRIORITIES, type ConversationMessage, type DeliveryStatus } from "@/lib/types";

const id = z.string().trim().min(1).max(100);
const uuidOrNull = z.uuid().nullable();
const isoOrNull = z.iso.datetime({ offset: true }).nullable();

const createSchema = z.object({
  customerId: id,
  channel: z.enum(CHANNELS),
  subject: z.string().trim().min(2, { error: "Subject is required." }).max(200),
  category: z.string().trim().max(80).optional().default("General Support"),
  priority: z.enum(PRIORITIES).default("Medium"),
  firstMessage: z.string().trim().min(1, { error: "Write the first message." }).max(10000),
  firstMessageFrom: z.enum(["agent", "customer"]),
  assignedTo: uuidOrNull.optional(),
});

export type CreateConversationInput = z.input<typeof createSchema>;

async function deliverIfEmail(opts: {
  channel: string;
  customerEmail: string;
  subject: string;
  body: string;
  agentName: string;
}): Promise<DeliveryStatus> {
  if (opts.channel !== "email") return "not_applicable";
  return sendCustomerEmail({
    to: opts.customerEmail,
    subject: opts.subject,
    body: opts.body,
    agentName: opts.agentName,
  });
}

export async function createConversation(input: CreateConversationInput) {
  return runAction(async ({ supabase, me }) => {
    const c = parse(createSchema, input);
    const customer = one(
      await supabase.from("customers").select("id, name, email").eq("id", c.customerId).single<{ id: string; name: string; email: string }>()
      );

    const conv = one(
      await supabase
        .from("conversations")
        .insert({
          customer_id: customer.id,
          channel: c.channel,
          subject: c.subject,
          category: c.category || "General Support",
          priority: c.priority,
          status: "open",
          assigned_to: c.assignedTo === undefined ? me.id : c.assignedTo,
          unread: false,
          tags: [c.channel],
          created_by: me.id,
        })
        .select("id")
        .single<{ id: string }>()
      );

    const fromAgent = c.firstMessageFrom === "agent";
    const delivery = fromAgent
      ? await deliverIfEmail({
          channel: c.channel,
          customerEmail: customer.email,
          subject: c.subject,
          body: c.firstMessage,
          agentName: me.fullName,
        })
      : "not_applicable";

    must(
      await supabase.from("conversation_messages").insert({
        conversation_id: conv.id,
        sender: fromAgent ? "agent" : "customer",
        sender_name: fromAgent ? me.fullName : customer.name,
        body: c.firstMessage,
        is_internal_note: false,
        delivery_status: delivery,
        author_id: me.id,
      })
    );
    return { id: conv.id, delivery };
  });
}

const updateSchema = z
  .object({
    status: z.enum(CONVERSATION_STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignedTo: uuidOrNull.optional(),
    followUpDue: isoOrNull.optional(),
    category: z.string().trim().min(1).max(80).optional(),
    subject: z.string().trim().min(2).max(200).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Nothing to update." });

export type UpdateConversationInput = z.input<typeof updateSchema>;

export async function updateConversation(conversationId: string, input: UpdateConversationInput) {
  return runAction(async ({ supabase }) => {
    const u = parse(updateSchema, input);
    const patch: Record<string, unknown> = {};
    if (u.status !== undefined) patch.status = u.status;
    if (u.priority !== undefined) patch.priority = u.priority;
    if (u.assignedTo !== undefined) patch.assigned_to = u.assignedTo;
    if (u.followUpDue !== undefined) patch.follow_up_due = u.followUpDue;
    if (u.category !== undefined) patch.category = u.category;
    if (u.subject !== undefined) patch.subject = u.subject;
    mustAffect(
      await supabase.from("conversations").update(patch).eq("id", parse(id, conversationId)).select("id"),
      "conversation"
    );
  });
}

export async function markConversationRead(conversationId: string) {
  return runAction(async ({ supabase }) => {
    must(await supabase.from("conversations").update({ unread: false }).eq("id", parse(id, conversationId)).eq("unread", true));
  });
}

export async function deleteConversation(conversationId: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(
        await supabase.from("conversations").delete().eq("id", parse(id, conversationId)).select("id"),
        "conversation"
      );
    },
    { roles: ["tl"] }
  );
}

export async function getConversationMessages(conversationId: string) {
  return runAction<ConversationMessage[]>(
    async ({ supabase }) => {
      const rows = must(
        await supabase
          .from("conversation_messages")
          .select("*")
          .eq("conversation_id", parse(id, conversationId))
          .order("created_at", { ascending: true })
          .limit(1000)
      );
      return (rows ?? []).map(mapMessage);
    },
    { refresh: false }
  );
}

const messageSchema = z.object({
  conversationId: id,
  body: z.string().trim().min(1, { error: "Message is empty." }).max(10000),
  mode: z.enum(["reply", "note", "customer"]),
});

export type AddMessageInput = z.input<typeof messageSchema>;

/**
 * reply    — agent reply to the customer (emailed when channel=email and SMTP is set up)
 * note     — internal note, never shown to the customer
 * customer — record an inbound customer message received outside OneDesk
 */
export async function addMessage(input: AddMessageInput) {
  return runAction<{ delivery: DeliveryStatus }>(async ({ supabase, me }) => {
    const m = parse(messageSchema, input);
    const conv = one(
      await supabase
        .from("conversations")
        .select("id, subject, channel, customer_id, customer_name, customers(email)")
        .eq("id", m.conversationId)
        .single<{
          id: string;
          subject: string;
          channel: string;
          customer_id: string;
          customer_name: string;
          customers: { email: string } | null;
        }>()
      );

    let delivery: DeliveryStatus = "not_applicable";
    if (m.mode === "reply") {
      if (conv.channel === "email" && !conv.customers?.email) {
        throw new UserError("This customer has no email address on file.");
      }
      delivery = await deliverIfEmail({
        channel: conv.channel,
        customerEmail: conv.customers?.email ?? "",
        subject: conv.subject.startsWith("Re:") ? conv.subject : `Re: ${conv.subject}`,
        body: m.body,
        agentName: me.fullName,
      });
    }

    must(
      await supabase.from("conversation_messages").insert({
        conversation_id: conv.id,
        sender: m.mode === "customer" ? "customer" : "agent",
        sender_name: m.mode === "customer" ? conv.customer_name : me.fullName,
        body: m.body,
        is_internal_note: m.mode === "note",
        delivery_status: delivery,
        author_id: me.id,
      })
    );
    return { delivery };
  });
}
