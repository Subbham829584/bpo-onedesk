"use client";

import React, { useState } from "react";
import {
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Sparkles,
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { CallDisposition, Customer, WorkspaceData } from "@/lib/types";

interface CallingViewProps {
  data: WorkspaceData;
  activeCall: {
    customer: Customer;
    seconds: number;
    muted: boolean;
    onHold: boolean;
  } | null;
  onStartCall: (customer: Customer) => void;
  onEndCallWithDisposition: (
    disposition: CallDisposition,
    notes: string,
    aiSummary: string
  ) => Promise<void>;
  onToggleMute: () => void;
  onToggleHold: () => void;
  onCallAi: (task: string, input: Record<string, unknown>) => Promise<string>;
}

export function CallingView({
  data,
  activeCall,
  onStartCall,
  onEndCallWithDisposition,
  onToggleMute,
  onToggleHold,
  onCallAi,
}: CallingViewProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(data.customers[0]?.id || "");
  const [dialInput, setDialInput] = useState(data.customers[0]?.phone || "");
  const [callNotes, setCallNotes] = useState("");
  const [aiSummary, setAiSummary] = useState("");
  const [disposition, setDisposition] = useState<CallDisposition>("Resolved");
  const [summarizing, setSummarizing] = useState(false);

  const selectedCustomer =
    data.customers.find((c) => c.id === selectedCustomerId) || data.customers[0];

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleGenerateSummary = async () => {
    setSummarizing(true);
    const target = activeCall?.customer || selectedCustomer;
    const summary = await onCallAi("call_summary", {
      customerName: target?.name || "Customer",
      durationSec: activeCall?.seconds || 180,
      disposition,
      notes: callNotes,
    });
    setAiSummary(summary);
    setSummarizing(false);
  };

  const handleSaveCall = async () => {
    await onEndCallWithDisposition(
      disposition,
      callNotes || "Handled customer query on call.",
      aiSummary || `${disposition} call with ${activeCall?.customer.name || selectedCustomer?.name}.`
    );
    setCallNotes("");
    setAiSummary("");
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Softphone & Active Call Console */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Cloud Softphone (Twilio / Exotel Ready)</h2>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              SIP Connected
            </span>
          </div>

          {activeCall ? (
            <div className="mt-4 rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 p-5 text-white">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                  {activeCall.onHold ? "ON HOLD" : "LIVE CALL"}
                </span>
                <span className="font-mono text-lg font-bold">
                  {formatDuration(activeCall.seconds)}
                </span>
              </div>
              <div className="mt-3 text-lg font-bold">{activeCall.customer.name}</div>
              <div className="text-xs text-indigo-200">
                {activeCall.customer.phone} · {activeCall.customer.company}
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  onClick={onToggleMute}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
                    activeCall.muted ? "bg-amber-500 text-slate-950" : "bg-white/10 hover:bg-white/20"
                  }`}
                >
                  {activeCall.muted ? "Unmute" : "Mute"}
                </button>
                <button
                  onClick={onToggleHold}
                  className={`flex-1 rounded-xl py-2 text-xs font-semibold transition ${
                    activeCall.onHold ? "bg-amber-500 text-slate-950" : "bg-white/10 hover:bg-white/20"
                  }`}
                >
                  {activeCall.onHold ? "Resume" : "Hold"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Select Customer</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    setSelectedCustomerId(e.target.value);
                    const c = data.customers.find((x) => x.id === e.target.value);
                    if (c) setDialInput(c.phone);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium outline-none focus:border-indigo-400"
                >
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.company}) — {c.phone}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">Dial Number</label>
                <input
                  value={dialInput}
                  onChange={(e) => setDialInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm outline-none focus:border-indigo-400"
                />
              </div>

              <button
                onClick={() => selectedCustomer && onStartCall(selectedCustomer)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                <PhoneCall className="h-4 w-4" /> Start Outbound Call
              </button>
            </div>
          )}

          {/* Call Notes + Disposition + AI Auto Summary */}
          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Call Notes & Disposition</span>
              <button
                onClick={handleGenerateSummary}
                disabled={summarizing}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {summarizing ? "Summarizing..." : "AI Call Summary"}
              </button>
            </div>

            <textarea
              rows={3}
              value={callNotes}
              onChange={(e) => setCallNotes(e.target.value)}
              placeholder="Log key call discussion points, verification status, next steps..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs outline-none focus:border-indigo-400 focus:bg-white"
            />

            {aiSummary && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
                <div className="mb-1 font-bold text-indigo-700">AI Call Summary</div>
                <p className="whitespace-pre-line">{aiSummary}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {(["Resolved", "Escalated", "Follow-up"] as CallDisposition[]).map((d) => (
                <button
                  key={d}
                  onClick={() => setDisposition(d)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    disposition === d
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <button
              onClick={handleSaveCall}
              className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {activeCall ? "End Call & Save Disposition" : "Log Call Record"}
            </button>
          </div>
        </div>

        {/* Call Script Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-indigo-600" /> Standard BPO Call Script
          </div>
          <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs text-slate-600">
            <li>
              <strong>Greeting:</strong> &ldquo;Thank you for calling BPO OneDesk Support, my name is Ananya. How may I assist you today?&rdquo;
            </li>
            <li>
              <strong>Verification:</strong> Confirm Customer Name, Registered Email, and Ticket/Order ID.
            </li>
            <li>
              <strong>Resolution / Hold:</strong> &ldquo;Allow me 60 seconds while I check this in our system.&rdquo;
            </li>
            <li>
              <strong>Closing:</strong> Summarize action taken, share Ticket #, and confirm satisfaction.
            </li>
          </ol>
        </div>
      </div>

      {/* Right: Call History */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Call History & AI Summaries</h2>
            <p className="text-xs text-slate-500">Complete voice interaction log synced with Customer 360°</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {data.calls.length} calls
          </span>
        </div>

        <div className="space-y-3">
          {data.calls.map((call) => (
            <div
              key={call.id}
              className="rounded-xl border border-slate-200 p-4 transition hover:border-indigo-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`rounded-lg p-2 ${
                      call.direction === "inbound"
                        ? "bg-sky-50 text-sky-600"
                        : "bg-emerald-50 text-emerald-600"
                    }`}
                  >
                    {call.direction === "inbound" ? (
                      <PhoneIncoming className="h-4 w-4" />
                    ) : (
                      <PhoneOutgoing className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{call.customerName}</div>
                    <div className="text-xs text-slate-500">
                      {call.phone} · {call.timestamp}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                    <Clock className="h-3 w-3" /> {formatDuration(call.durationSec)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      call.disposition === "Resolved"
                        ? "bg-emerald-100 text-emerald-700"
                        : call.disposition === "Escalated"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {call.disposition === "Resolved" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertCircle className="h-3 w-3" />
                    )}
                    {call.disposition}
                  </span>
                </div>
              </div>

              <div className="mt-3 rounded-lg bg-indigo-50/70 p-2.5 text-xs text-indigo-950">
                <span className="font-semibold text-indigo-700">AI Summary: </span>
                {call.aiSummary}
              </div>
              {call.notes && (
                <div className="mt-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-700">Agent Notes: </span>
                  {call.notes}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
