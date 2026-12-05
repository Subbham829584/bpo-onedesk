"use server";

import { z } from "zod";
import { must, mustAffect, parse, runAction } from "@/lib/actions";
import { QA_REFERENCE_TYPES } from "@/lib/types";

const score = (max: number) => z.number().int().min(0).max(max);

const auditSchema = z.object({
  agentId: z.uuid({ error: "Select the agent being audited." }),
  referenceType: z.enum(QA_REFERENCE_TYPES),
  referenceId: z.string().trim().min(1, { error: "Reference (ticket #, call or email) is required." }).max(120),
  greetingScore: score(20),
  kycScore: score(20),
  sopScore: score(25),
  communicationScore: score(20),
  dispositionScore: score(15),
  feedback: z.string().trim().min(3, { error: "Add coaching feedback." }).max(4000),
});

export type QaAuditInput = z.input<typeof auditSchema>;

function toRow(a: z.infer<typeof auditSchema>) {
  return {
    reference_type: a.referenceType,
    reference_id: a.referenceId,
    greeting_score: a.greetingScore,
    kyc_score: a.kycScore,
    sop_score: a.sopScore,
    communication_score: a.communicationScore,
    disposition_score: a.dispositionScore,
    feedback: a.feedback,
  };
}

export async function createQaAudit(input: QaAuditInput) {
  return runAction(
    async ({ supabase, me }) => {
      const a = parse(auditSchema, input);
      must(await supabase.from("qa_audits").insert({ ...toRow(a), agent_id: a.agentId, auditor_id: me.id }));
    },
    { roles: ["tl"] }
  );
}

export async function updateQaAudit(auditId: string, input: QaAuditInput) {
  return runAction(
    async ({ supabase }) => {
      const a = parse(auditSchema, input);
      mustAffect(
        await supabase.from("qa_audits").update(toRow(a)).eq("id", parse(z.uuid(), auditId)).select("id"),
        "audit"
      );
    },
    { roles: ["tl"] }
  );
}

export async function deleteQaAudit(auditId: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(await supabase.from("qa_audits").delete().eq("id", parse(z.uuid(), auditId)).select("id"), "audit");
    },
    { roles: ["tl"] }
  );
}
