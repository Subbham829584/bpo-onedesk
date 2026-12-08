import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AuditAction } from "@/lib/types";

export interface AuditInput {
  actorId?: string | null;
  actorName?: string;
  action: AuditAction;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  details?: Record<string, unknown>;
}

/**
 * Appends an entry to the audit log (written with the service role; Team Leads
 * can read it, nobody can edit it through the API).
 *
 * Best-effort by design: a logging problem (for example the audit migration
 * hasn't been applied yet) is reported in the server log but never blocks the
 * action being audited.
 */
export async function logAudit(input: AuditInput): Promise<void> {
  try {
    const { error } = await createAdminClient()
      .from("audit_log")
      .insert({
        actor_id: input.actorId ?? null,
        actor_name: input.actorName ?? "System",
        action: input.action,
        target_type: input.targetType ?? null,
        target_id: input.targetId ?? null,
        target_label: input.targetLabel ?? null,
        details: input.details ?? {},
      });
    if (error) console.error("[audit] could not write entry:", error.message);
  } catch (err) {
    console.error("[audit] could not write entry:", err);
  }
}
