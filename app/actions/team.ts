"use server";

import { z } from "zod";
import { must, mustAffect, parse, runAction, UserError } from "@/lib/actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendCustomerEmail } from "@/lib/mailer";
import { serverEnv } from "@/lib/env";
import { logAudit } from "@/lib/audit";
import { AGENT_ROLES, PRIORITIES, ROLE_LABELS } from "@/lib/types";

const optional = (max: number) => z.string().trim().max(max).optional();

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid work email." })),
  fullName: z.string().trim().min(2, { error: "Full name is required." }).max(120),
  role: z.enum(AGENT_ROLES),
  department: optional(120),
  shift: optional(120),
});

export type InviteAgentInput = z.input<typeof inviteSchema>;

/**
 * Registers an agent's work email. The agent then signs in at /login: they
 * receive an email OTP, verify it, and create their own password.
 */
export async function inviteAgent(input: InviteAgentInput) {
  return runAction<{ emailed: boolean }>(
    async ({ me }) => {
      const a = parse(inviteSchema, input);
      const admin = createAdminClient();

      const { data: existing } = await admin
        .from("agent_profiles")
        .select("id")
        .eq("email", a.email)
        .maybeSingle<{ id: string }>();
      if (existing) throw new UserError("An agent with this email is already registered.");

      const { data, error } = await admin.auth.admin.createUser({
        email: a.email,
        email_confirm: true,
        user_metadata: { full_name: a.fullName, department: a.department ?? null },
        app_metadata: { role: a.role, onedesk_invited: true, invited_by: me.id },
      });
      if (error || !data.user) {
        if (error?.code === "email_exists") throw new UserError("This email already has an account.");
        throw new UserError(error?.message ?? "Could not register the agent.");
      }

      // The auth trigger creates the profile; fill in optional HR fields.
      must(
        await admin
          .from("agent_profiles")
          .update({
            full_name: a.fullName,
            role: a.role,
            is_active: true,
            department: a.department || null,
            shift: a.shift || null,
            invited_by: me.id,
          })
          .eq("id", data.user.id)
      );

      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "account.invited",
        targetType: "agent",
        targetId: data.user.id,
        targetLabel: a.fullName,
        details: { email: a.email, role: a.role },
      });

      // Courtesy notification over SMTP when configured (OTP itself is sent
      // by Supabase Auth when the agent first signs in).
      const site = serverEnv().siteUrl;
      const result = await sendCustomerEmail({
        to: a.email,
        subject: "You've been added to BPO OneDesk",
        body:
          `Hi ${a.fullName},\n\n${me.fullName} added you to BPO OneDesk as ${ROLE_LABELS[a.role]}.\n\n` +
          `To get started, open ${site ? `${site}/login` : "the BPO OneDesk sign-in page"} and enter this email address. ` +
          `We'll email you a one-time verification code, then you'll create your password.`,
        agentName: "BPO OneDesk",
      });
      return { emailed: result === "sent" };
    },
    { roles: ["tl"] }
  );
}

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(AGENT_ROLES),
  department: optional(120),
  employeeId: optional(40),
  shift: optional(120),
});

export type UpdateAgentInput = z.input<typeof updateSchema>;

export async function updateAgent(agentId: string, input: UpdateAgentInput) {
  return runAction(
    async ({ me }) => {
      const id = parse(z.uuid(), agentId);
      const u = parse(updateSchema, input);
      if (id === me.id && u.role !== "tl") {
        throw new UserError("You can't remove your own Team Leader role. Ask another Team Leader.");
      }
      const admin = createAdminClient();
      const { data: before } = await admin
        .from("agent_profiles")
        .select("role, full_name")
        .eq("id", id)
        .maybeSingle<{ role: string; full_name: string }>();
      mustAffect(
        await admin
          .from("agent_profiles")
          .update({
            full_name: u.fullName,
            role: u.role,
            department: u.department || null,
            employee_id: u.employeeId || null,
            shift: u.shift || null,
          })
          .eq("id", id)
          .select("id"),
        "agent"
      );
      const { error } = await admin.auth.admin.updateUserById(id, { app_metadata: { role: u.role } });
      if (error) console.error("[team] failed to sync app_metadata role:", error.message);
      if (before && before.role !== u.role) {
        await logAudit({
          actorId: me.id,
          actorName: me.fullName,
          action: "account.role_changed",
          targetType: "agent",
          targetId: id,
          targetLabel: u.fullName,
          details: { from: before.role, to: u.role },
        });
      }
    },
    { roles: ["tl"] }
  );
}

export async function setAgentActive(agentId: string, active: boolean) {
  return runAction(
    async ({ me }) => {
      const id = parse(z.uuid(), agentId);
      if (id === me.id) throw new UserError("You can't deactivate your own account.");
      const admin = createAdminClient();
      mustAffect(
        await admin
          .from("agent_profiles")
          .update({ is_active: Boolean(active), ...(active ? {} : { status: "Offline" }) })
          .eq("id", id)
          .eq("approval_status", "approved")
          .select("id"),
        "agent"
      );
      // Banning revokes refresh; RLS (is_active) blocks data access immediately.
      const { error } = await admin.auth.admin.updateUserById(id, {
        ban_duration: active ? "none" : "876000h",
      });
      if (error) throw new UserError(`Profile updated, but auth status failed: ${error.message}`);
      const { data: who } = await admin.from("agent_profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>();
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: active ? "account.activated" : "account.deactivated",
        targetType: "agent",
        targetId: id,
        targetLabel: who?.full_name,
      });
    },
    { roles: ["tl"] }
  );
}

/**
 * Approves a self-registered account (or re-approves a rejected one) and
 * assigns its role. Only then can the person see any workspace data.
 */
export async function approveAgent(agentId: string, role: string) {
  return runAction(
    async ({ me }) => {
      const id = parse(z.uuid(), agentId);
      const r = parse(z.enum(AGENT_ROLES), role);
      const admin = createAdminClient();
      mustAffect(
        await admin
          .from("agent_profiles")
          .update({
            is_active: true,
            approval_status: "approved",
            role: r,
            approved_by: me.id,
            approved_at: new Date().toISOString(),
          })
          .eq("id", id)
          .neq("approval_status", "approved")
          .select("id"),
        "registration"
      );
      const { error } = await admin.auth.admin.updateUserById(id, {
        app_metadata: { role: r, onedesk_invited: true, invited_by: me.id },
        ban_duration: "none",
      });
      if (error) throw new UserError(`Approved, but syncing the account failed: ${error.message}`);
      const { data: who } = await admin.from("agent_profiles").select("full_name, email").eq("id", id).maybeSingle<{ full_name: string; email: string }>();
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "account.approved",
        targetType: "agent",
        targetId: id,
        targetLabel: who?.full_name,
        details: { email: who?.email, role: r },
      });
    },
    { roles: ["tl"] }
  );
}

export async function rejectAgent(agentId: string) {
  return runAction(
    async ({ me }) => {
      const id = parse(z.uuid(), agentId);
      if (id === me.id) throw new UserError("You can't reject your own account.");
      const admin = createAdminClient();
      mustAffect(
        await admin
          .from("agent_profiles")
          .update({ is_active: false, approval_status: "rejected", status: "Offline" })
          .eq("id", id)
          .eq("approval_status", "pending")
          .select("id"),
        "pending registration"
      );
      const { data: who } = await admin.from("agent_profiles").select("full_name, email").eq("id", id).maybeSingle<{ full_name: string; email: string }>();
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "account.rejected",
        targetType: "agent",
        targetId: id,
        targetLabel: who?.full_name,
        details: { email: who?.email },
      });
    },
    { roles: ["tl"] }
  );
}

/**
 * Permanently removes a pending or rejected registration (frees the email so
 * the person can register again). Approved accounts can only be deactivated,
 * never deleted, so their ticket/call history stays attributable.
 */
export async function deleteRegistration(agentId: string) {
  return runAction(
    async ({ me }) => {
      const id = parse(z.uuid(), agentId);
      if (id === me.id) throw new UserError("You can't delete your own account.");
      const admin = createAdminClient();
      const { data } = await admin
        .from("agent_profiles")
        .select("approval_status, full_name, email")
        .eq("id", id)
        .maybeSingle<{ approval_status: string; full_name: string; email: string }>();
      if (!data) throw new UserError("That registration no longer exists.");
      if (data.approval_status === "approved") {
        throw new UserError("Approved accounts can't be deleted. Deactivate the account instead.");
      }
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw new UserError(`Could not delete the registration: ${error.message}`);
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "account.registration_deleted",
        targetType: "agent",
        targetId: id,
        targetLabel: data.full_name,
        details: { email: data.email },
      });
    },
    { roles: ["tl"] }
  );
}

export async function updateSlaPolicy(priority: string, minutes: number) {
  return runAction(
    async ({ supabase, me }) => {
      const p = parse(z.enum(PRIORITIES), priority);
      const m = parse(z.number().int().min(5, { error: "Minimum 5 minutes." }).max(60 * 24 * 30), minutes);
      mustAffect(
        await supabase.from("sla_policies").update({ resolution_minutes: m }).eq("priority", p).select("priority"),
        "SLA policy"
      );
      await logAudit({
        actorId: me.id,
        actorName: me.fullName,
        action: "sla.updated",
        targetType: "sla_policy",
        targetId: p,
        targetLabel: `${p} priority`,
        details: { minutes: m },
      });
    },
    { roles: ["tl"] }
  );
}
