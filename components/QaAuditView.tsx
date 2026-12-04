"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  Award,
  Users,
  Plus,
  CheckCircle2,
  GitBranch,
} from "lucide-react";
import { WorkspaceData } from "@/lib/types";

interface QaAuditViewProps {
  data: WorkspaceData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
}

export function QaAuditView({ data, onAction }: QaAuditViewProps) {
  const [agentName, setAgentName] = useState(data.teamAgents[0]?.name || "Ananya (You)");
  const [referenceType, setReferenceType] = useState<"Call" | "Ticket" | "Email">("Ticket");
  const [referenceId, setReferenceId] = useState("#1024 (Rahul Sharma)");
  const [greetingScore, setGreetingScore] = useState(20);
  const [kycScore, setKycScore] = useState(20);
  const [sopScore, setSopScore] = useState(23);
  const [communicationScore, setCommunicationScore] = useState(18);
  const [dispositionScore, setDispositionScore] = useState(14);
  const [feedback, setFeedback] = useState("");

  const totalPreview =
    greetingScore + kycScore + sopScore + communicationScore + dispositionScore;

  const audits = data.qaAudits || [];
  const avgQa =
    audits.length > 0
      ? Math.round(audits.reduce((sum, a) => sum + a.totalScore, 0) / audits.length)
      : 96;

  const handleSubmitAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAction("add_qa_audit", {
      agentName,
      referenceType,
      referenceId,
      greetingScore,
      kycScore,
      sopScore,
      communicationScore,
      dispositionScore,
      feedback: feedback || "SOP & communication standards verified.",
    });
    setFeedback("");
  };

  return (
    <div className="space-y-6">
      {/* Top Hierarchy & Average QA */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                BPO Floor Hierarchy & Escalation Path
              </h2>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              4 Active Roles
            </span>
          </div>

          <div className="space-y-3">
            {/* Level 1: Team Leader */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    LEVEL 3 · TEAM LEAD
                  </span>
                  <span className="text-sm font-bold text-slate-900">Rohan Das</span>
                </div>
                <span className="text-xs font-semibold text-indigo-700">
                  SLA Escalations · QA Sign-off · Floor Analytics
                </span>
              </div>
            </div>

            {/* Level 2 & 1 Agents */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pl-0 sm:pl-6">
              {data.teamAgents
                .filter((a) => !a.role.includes("Leader"))
                .map((ag) => (
                  <div
                    key={ag.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{ag.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ag.status === "Online"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {ag.status}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">{ag.role}</div>
                    <div className="mt-2 flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>FCR: {ag.fcrPercent}%</span>
                      <span>CSAT: {ag.csat}★</span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-emerald-900 to-slate-900 p-5 text-white shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <ShieldCheck className="h-4 w-4" /> QA Compliance Score
            </div>
            <div className="mt-3 text-4xl font-extrabold">{avgQa}%</div>
            <p className="mt-1 text-xs text-emerald-100/80">
              Floor target is 90%+. Based on {audits.length} audited interactions today.
            </p>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/10 p-3 text-xs">
            <Award className="h-5 w-5 text-amber-300 shrink-0" />
            <span>Zero fatal KYC or SOP compliance errors recorded this shift.</span>
          </div>
        </div>
      </div>

      {/* Bottom: QA Scorecard Form + Audit Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmitAudit}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">New QA Audit Scorecard</h3>
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-extrabold text-indigo-700">
              Total: {totalPreview} / 100
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
            >
              {data.teamAgents.map((a) => (
                <option key={a.id} value={a.name}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={referenceType}
              onChange={(e) =>
                setReferenceType(e.target.value as "Call" | "Ticket" | "Email")
              }
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
            >
              <option value="Ticket">Ticket</option>
              <option value="Call">Call</option>
              <option value="Email">Email</option>
            </select>
          </div>

          <input
            value={referenceId}
            onChange={(e) => setReferenceId(e.target.value)}
            placeholder="Reference (e.g. #1024 or call-1)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          />

          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs">
            {[
              { label: "Greeting & Branding (20)", val: greetingScore, max: 20, set: setGreetingScore },
              { label: "KYC / Verification (20)", val: kycScore, max: 20, set: setKycScore },
              { label: "SOP Adherence (25)", val: sopScore, max: 25, set: setSopScore },
              { label: "Communication & Empathy (20)", val: communicationScore, max: 20, set: setCommunicationScore },
              { label: "Disposition & Notes (15)", val: dispositionScore, max: 15, set: setDispositionScore },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <span className="font-medium text-slate-700">{row.label}</span>
                <input
                  type="number"
                  min={0}
                  max={row.max}
                  value={row.val}
                  onChange={(e) =>
                    row.set(Math.min(row.max, Math.max(0, Number(e.target.value))))
                  }
                  className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-bold"
                />
              </div>
            ))}
          </div>

          <textarea
            rows={2}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Coaching feedback & action items for agent..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs"
          />

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Submit QA Audit
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">Recent QA Audits & Coaching</h3>
          </div>

          <div className="space-y-3">
            {audits.map((qa) => (
              <div key={qa.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {qa.agentName}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        · {qa.referenceType} {qa.referenceId}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Audited by {qa.auditorName} · {qa.createdAt}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                      qa.totalScore >= 90
                        ? "bg-emerald-100 text-emerald-700"
                        : qa.totalScore >= 75
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> {qa.totalScore} / 100
                  </span>
                </div>
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                  {qa.feedback}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
