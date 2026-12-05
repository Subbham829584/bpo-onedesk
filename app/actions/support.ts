"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction } from "@/lib/actions";
import { REMOTE_STATUSES, REMOTE_TOOLS, RESET_STATUSES } from "@/lib/types";

const id = z.string().trim().min(1).max(100);

// ---------------- Remote support sessions ----------------

const remoteSchema = z.object({
  customerId: id,
  tool: z.enum(REMOTE_TOOLS),
  sessionCode: z.string().trim().min(3, { error: "Session code is required." }).max(60),
  issue: z.string().trim().min(3, { error: "Describe the issue." }).max(2000),
  status: z.enum(REMOTE_STATUSES).default("Requested"),
});

export type RemoteSessionInput = z.input<typeof remoteSchema>;

export async function createRemoteSession(input: RemoteSessionInput) {
  return runAction(async ({ supabase, me }) => {
    const r = parse(remoteSchema, input);
    must(
      await supabase.from("remote_sessions").insert({
        customer_id: r.customerId,
        tool: r.tool,
        session_code: r.sessionCode,
        issue: r.issue,
        status: r.status,
        agent: me.fullName,
        agent_id: me.id,
      })
    );
  });
}

const remoteUpdateSchema = z
  .object({
    status: z.enum(REMOTE_STATUSES).optional(),
    issue: z.string().trim().min(3).max(2000).optional(),
    sessionCode: z.string().trim().min(3).max(60).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { error: "Nothing to update." });

export async function updateRemoteSession(sessionId: string, input: z.input<typeof remoteUpdateSchema>) {
  return runAction(async ({ supabase }) => {
    const u = parse(remoteUpdateSchema, input);
    const patch: Record<string, unknown> = {};
    if (u.status !== undefined) patch.status = u.status;
    if (u.issue !== undefined) patch.issue = u.issue;
    if (u.sessionCode !== undefined) patch.session_code = u.sessionCode;
    mustAffect(
      await supabase.from("remote_sessions").update(patch).eq("id", parse(id, sessionId)).select("id"),
      "remote session"
    );
  });
}

export async function deleteRemoteSession(sessionId: string) {
  return runAction(async ({ supabase }) => {
    mustAffect(
      await supabase.from("remote_sessions").delete().eq("id", parse(id, sessionId)).select("id"),
      "remote session"
    );
  });
}

// ---------------- Customer password-reset requests (KYC log) ----------------

const resetSchema = z.object({
  customerId: id,
  verifiedBy: z.string().trim().min(3, { error: "Record how the customer was verified." }).max(200),
  status: z.enum(RESET_STATUSES).default("Pending Verification"),
});

export type PasswordResetInput = z.input<typeof resetSchema>;

export async function createPasswordReset(input: PasswordResetInput) {
  return runAction(async ({ supabase, me }) => {
    const r = parse(resetSchema, input);
    const customer = one(
      await supabase.from("customers").select("id, email").eq("id", r.customerId).single<{ id: string; email: string }>()
      );
    must(
      await supabase.from("password_resets").insert({
        customer_id: customer.id,
        email: customer.email,
        verified_by: r.verifiedBy,
        status: r.status,
        requested_by: me.id,
      })
    );
  });
}

export async function updatePasswordReset(resetId: string, status: string) {
  return runAction(async ({ supabase }) => {
    const s = parse(z.enum(RESET_STATUSES), status);
    mustAffect(
      await supabase.from("password_resets").update({ status: s }).eq("id", parse(id, resetId)).select("id"),
      "reset request"
    );
  });
}

export async function deletePasswordReset(resetId: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(
        await supabase.from("password_resets").delete().eq("id", parse(id, resetId)).select("id"),
        "reset request"
      );
    },
    { roles: ["tl"] }
  );
}
