"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction } from "@/lib/actions";
import { logAudit } from "@/lib/audit";
import { mapTicketEvent } from "@/lib/data/mappers";
import { PRIORITIES, TICKET_STATUSES, type TicketEvent } from "@/lib/types";

const id = z.string().trim().min(1).max(100);
const uuidOrNull = z.uuid().nullable();

const createSchema = z.object({
  customerId: id,
  subject: z.string().trim().min(3, { error: "Subject must be at least 3 characters." }).max(200),
  description: z.string().trim().max(10000).optional().default(""),
  category: z.string().trim().max(80).optional().default("General"),
  priority: z.enum(PRIORITIES).default("Medium"),
  assignedTo: uuidOrNull.optional(),
});

export type CreateTicketInput = z.input<typeof createSchema>;

export async function createTicket(input: CreateTicketInput) {
  return runAction(async ({ supabase, me }) => {
    const t = parse(createSchema, input);
    const row = one(
      await supabase
        .from("tickets")
        .insert({
          customer_id: t.customerId,
          subject: t.subject,
          description: t.description || "No description provided.",
          category: t.category || "General",
          priority: t.priority,
          status: "Open",
          assigned_to: t.assignedTo === undefined ? me.id : t.assignedTo,
          created_by: me.id,
        })
        .select("id, ticket_number")
        .single<{ id: string; ticket_number: string }>()
      );
    return { id: row.id, ticketNumber: row.ticket_number };
  });
}

const updateSchema = z
  .object({
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignedTo: uuidOrNull.optional(),
    escalated: z.boolean().optional(),
    subject: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(10000).optional(),
    category: z.string().trim().min(1).max(80).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Nothing to update." });

export type UpdateTicketInput = z.input<typeof updateSchema>;

export async function updateTicket(ticketId: string, input: UpdateTicketInput) {
  return runAction(async ({ supabase }) => {
    const u = parse(updateSchema, input);
    const patch: Record<string, unknown> = {};
    if (u.status !== undefined) patch.status = u.status;
    if (u.priority !== undefined) patch.priority = u.priority;
    if (u.assignedTo !== undefined) patch.assigned_to = u.assignedTo;
    if (u.escalated !== undefined) patch.escalated = u.escalated;
    if (u.subject !== undefined) patch.subject = u.subject;
    if (u.description !== undefined) patch.description = u.description;
    if (u.category !== undefined) patch.category = u.category;
    mustAffect(await supabase.from("tickets").update(patch).eq("id", parse(id, ticketId)).select("id"), "ticket");
  });
}

export async function deleteTicket(ticketId: string) {
  return runAction(
    async ({ supabase, me }) => {
      const tid = parse(id, ticketId);
      const { data: before } = await supabase
        .from("tickets")
        .select("ticket_number, subject, customer_name")
        .eq("id", tid)
        .maybeSingle<{ ticket_number: string; subject: string; customer_name: string }>();
      mustAffect(await supabase.from("tickets").delete().eq("id", tid).select("id"), "ticket");
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "ticket.deleted",
        targetType: "ticket",
        targetId: tid,
        targetLabel: before ? `#${before.ticket_number}` : undefined,
        details: { subject: before?.subject, customer: before?.customer_name },
      });
    },
    { roles: ["tl"] }
  );
}

export async function getTicketEvents(ticketId: string) {
  return runAction<TicketEvent[]>(
    async ({ supabase }) => {
      const rows = must(
        await supabase
          .from("ticket_history")
          .select("*")
          .eq("ticket_id", parse(id, ticketId))
          .order("created_at", { ascending: true })
          .limit(500)
      );
      return (rows ?? []).map(mapTicketEvent);
    },
    { refresh: false }
  );
}

export async function addTicketComment(ticketId: string, body: string) {
  return runAction(async ({ supabase, me }) => {
    const text = parse(z.string().trim().min(1, { error: "Comment is empty." }).max(4000), body);
    must(
      await supabase.from("ticket_history").insert({
        ticket_id: parse(id, ticketId),
        action: text,
        actor: me.fullName,
        actor_id: me.id,
        kind: "comment",
      })
    );
  });
}
