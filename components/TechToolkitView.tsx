"use client";

import React, { useMemo, useState } from "react";
import {
  Wrench,
  Search,
  KeyRound,
  MonitorSmartphone,
  CheckSquare,
  Square,
  Copy,
  Check,
  Terminal,
} from "lucide-react";
import { WorkspaceData } from "@/lib/types";

interface TechToolkitViewProps {
  data: WorkspaceData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
}

const CHECKLIST_ITEMS = [
  "Confirm customer identity & affected environment (Prod / Staging)",
  "Capture exact error code & timestamp (e.g., ERR_AUTH_401, VPN_TLS_102)",
  "Run network ping / DNS flush / MTU 1380 check if connectivity issue",
  "Verify browser cache, SAML metadata expiry, or TLS 1.3 handshake",
  "Attach diagnostic logs or AnyDesk session ID before escalating to L2",
];

export function TechToolkitView({ data, onAction }: TechToolkitViewProps) {
  const [errSearch, setErrSearch] = useState("");
  const [checked, setChecked] = useState<Record<number, boolean>>({ 0: true });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Password reset state
  const [resetCustId, setResetCustId] = useState(data.customers[0]?.id || "");
  const [verifiedBy, setVerifiedBy] = useState("Employee ID + Billing Last 4");

  // Remote session state
  const [remCustId, setRemCustId] = useState(data.customers[0]?.id || "");
  const [remTool, setRemTool] = useState<"AnyDesk" | "TeamViewer" | "QuickAssist">("AnyDesk");
  const [remCode, setRemCode] = useState("");
  const [remIssue, setRemIssue] = useState("");

  const filteredErrors = useMemo(() => {
    if (!errSearch.trim()) return data.errorCodes;
    const q = errSearch.toLowerCase();
    return data.errorCodes.filter(
      (e) =>
        e.code.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
    );
  }, [data.errorCodes, errSearch]);

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      {/* Top Grid: Checklist + Error Codes DB */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Wrench className="h-4 w-4 text-teal-600" /> L1/L2 Troubleshooting Checklist
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Standardize diagnostics before resolution or L2 escalation
          </p>
          <div className="mt-4 space-y-2.5">
            {CHECKLIST_ITEMS.map((item, idx) => {
              const isDone = Boolean(checked[idx]);
              return (
                <button
                  key={idx}
                  onClick={() => setChecked((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition ${
                    isDone
                      ? "border-emerald-200 bg-emerald-50/60 text-emerald-950"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-white"
                  }`}
                >
                  {isDone ? (
                    <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <span className={isDone ? "line-through opacity-75" : ""}>{item}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Common Error Codes DB */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Common Error Codes Database</h2>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={errSearch}
                onChange={(e) => setErrSearch(e.target.value)}
                placeholder="Search code (e.g. VPN_TLS_102)..."
                className="rounded-lg border border-slate-200 bg-slate-50 py-1 pl-8 pr-3 text-xs outline-none focus:border-indigo-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredErrors.map((err) => (
              <div key={err.code} className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {err.code}
                  </span>
                  <button
                    onClick={() =>
                      copyText(
                        err.code,
                        `${err.code} (${err.title})\nCause: ${err.cause}\nFix:\n- ${err.resolutionSteps.join("\n- ")}`
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    {copiedId === err.code ? (
                      <>
                        <Check className="h-3 w-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy Fix
                      </>
                    )}
                  </button>
                </div>
                <div className="text-xs font-bold text-slate-900">{err.title}</div>
                <div className="text-[11px] text-slate-500">{err.cause}</div>
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate-700">
                  {err.resolutionSteps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Password Reset Workflow + Remote Support Tracker */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Password Reset Workflow */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-amber-600" /> Password Reset Request Workflow
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={resetCustId}
              onChange={(e) => setResetCustId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
            <input
              value={verifiedBy}
              onChange={(e) => setVerifiedBy(e.target.value)}
              placeholder="KYC Verification Method"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
          </div>
          <button
            onClick={() =>
              onAction("trigger_password_reset", {
                customerId: resetCustId,
                verifiedBy,
              })
            }
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Verify KYC & Send Reset Link
          </button>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            {data.passwordResets.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900">{pr.customerName}</div>
                  <div className="text-[11px] text-slate-500">
                    {pr.email} · Verified: {pr.verifiedBy}
                  </div>
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  {pr.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Remote Support Session Tracker */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <MonitorSmartphone className="h-4 w-4 text-sky-600" /> Remote Support Tracker
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={remCustId}
              onChange={(e) => setRemCustId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={remTool}
              onChange={(e) =>
                setRemTool(e.target.value as "AnyDesk" | "TeamViewer" | "QuickAssist")
              }
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <option value="AnyDesk">AnyDesk</option>
              <option value="TeamViewer">TeamViewer</option>
              <option value="QuickAssist">QuickAssist</option>
            </select>
            <input
              value={remCode}
              onChange={(e) => setRemCode(e.target.value)}
              placeholder="Session Code (e.g. 482 910)"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <input
              value={remIssue}
              onChange={(e) => setRemIssue(e.target.value)}
              placeholder="Issue description..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
            <button
              onClick={async () => {
                if (!remCode.trim()) return;
                await onAction("add_remote_session", {
                  customerId: remCustId,
                  tool: remTool,
                  sessionCode: remCode,
                  issue: remIssue || "Remote diagnostic session",
                });
                setRemCode("");
                setRemIssue("");
              }}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Start Session
            </button>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            {data.remoteSessions.map((rs) => (
              <div
                key={rs.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {rs.customerName} · {rs.tool} ({rs.sessionCode})
                  </div>
                  <div className="text-[11px] text-slate-500">{rs.issue}</div>
                </div>
                <select
                  value={rs.status}
                  onChange={(e) =>
                    onAction("update_remote_session", {
                      sessionId: rs.id,
                      status: e.target.value,
                    })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                >
                  <option value="Requested">Requested</option>
                  <option value="Active">Active</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
