"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction } from "@/lib/actions";
import { CALL_DISPOSITIONS } from "@/lib/types";

const id = z.string().trim().min(1).max(100);

const callSchema = z.object({
  customerId: id,
  phone: z.string().trim().min(3, { error: "Phone number is required." }).max(40),
  direction: z.enum(["inbound", "outbound"]),
  durationSec: z.number().int().min(0).max(24 * 3600),
  disposition: z.enum(CALL_DISPOSITIONS),
  notes: z.string().trim().max(10000).optional().default(""),
  aiSummary: z.string().trim().max(4000).optional().default(""),
});

export type LogCallInput = z.input<typeof callSchema>;

export async function logCall(input: LogCallInput) {
  return runAction(async ({ supabase, me }) => {
    const c = parse(callSchema, input);
    const row = one(
      await supabase
        .from("calls")
        .insert({
          customer_id: c.customerId,
          phone: c.phone,
          direction: c.direction,
          duration_sec: c.durationSec,
          disposition: c.disposition,
          notes: c.notes,
          ai_summary: c.aiSummary,
          agent_id: me.id,
        })
        .select("id")
        .single<{ id: string }>()
      );
    return { id: row.id };
  });
}

const updateSchema = z
  .object({
    disposition: z.enum(CALL_DISPOSITIONS).optional(),
    notes: z.string().trim().max(10000).optional(),
    aiSummary: z.string().trim().max(4000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Nothing to update." });

export async function updateCall(callId: string, input: z.input<typeof updateSchema>) {
  return runAction(async ({ supabase }) => {
    const u = parse(updateSchema, input);
    const patch: Record<string, unknown> = {};
    if (u.disposition !== undefined) patch.disposition = u.disposition;
    if (u.notes !== undefined) patch.notes = u.notes;
    if (u.aiSummary !== undefined) patch.ai_summary = u.aiSummary;
    mustAffect(await supabase.from("calls").update(patch).eq("id", parse(id, callId)).select("id"), "call");
  });
}

export async function deleteCall(callId: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(await supabase.from("calls").delete().eq("id", parse(id, callId)).select("id"), "call");
    },
    { roles: ["tl"] }
  );
}
