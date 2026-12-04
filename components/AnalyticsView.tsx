"use client";

import React, { useState } from "react";
import {
  BarChart3,
  Sparkles,
  Copy,
  Check,
  Users,
  Award,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { WorkspaceData } from "@/lib/types";

interface AnalyticsViewProps {
  data: WorkspaceData;
  onCallAi: (task: string, input: Record<string, unknown>) => Promise<string>;
}

export function AnalyticsView({ data, onCallAi }: AnalyticsViewProps) {
  const [shiftSummary, setShiftSummary] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const me = data.teamAgents[0];
  const resolvedCount = data.tickets.filter((t) => t.status === "Resolved").length;
  const pendingCount = data.tickets.filter((t) => t.status !== "Resolved").length;

  const handleGenerateShiftSummary = async () => {
    setGenerating(true);
    const res = await onCallAi("shift_summary", {});
    setShiftSummary(res);
    setGenerating(false);
  };

  const handleCopy = () => {
    if (!shiftSummary) return;
    navigator.clipboard.writeText(shiftSummary);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const weeklyTrend = [
    { day: "Mon", calls: 10, emails: 22, tickets: 7 },
    { day: "Tue", calls: 14, emails: 26, tickets: 9 },
    { day: "Wed", calls: 11, emails: 24, tickets: 8 },
    { day: "Thu", calls: 15, emails: 30, tickets: 11 },
    { day: "Today", calls: me.callsHandled, emails: me.emailsHandled, tickets: resolvedCount + pendingCount },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Calls Handled</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{me.callsHandled}</div>
          <div className="mt-1 text-[11px] text-emerald-600 font-medium">+12% vs avg</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Emails Handled</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{me.emailsHandled}</div>
          <div className="mt-1 text-[11px] text-indigo-600 font-medium">Omnichannel</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Tickets Resolved</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{resolvedCount}</div>
          <div className="mt-1 text-[11px] text-amber-600 font-medium">{pendingCount} pending</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <Clock className="h-3.5 w-3.5" /> Avg Handling Time
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {Math.floor(me.ahtSec / 60)}m {me.ahtSec % 60}s
          </div>
          <div className="mt-1 text-[11px] text-emerald-600 font-medium">Target &lt; 4m 00s</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <Award className="h-3.5 w-3.5" /> FCR & CSAT
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {me.fcrPercent}% · {me.csat}★
          </div>
          <div className="mt-1 text-[11px] text-slate-500">First Contact Resolution</div>
        </div>
      </div>

      {/* Chart + AI Shift Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Weekly Productivity Trend</h2>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium">
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" /> Emails
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Calls
              </span>
            </div>
          </div>

          <div className="flex h-48 items-end justify-between gap-3 pt-4">
            {weeklyTrend.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex w-full items-end justify-center gap-1.5 h-36">
                  <div
                    style={{ height: `${Math.min(100, d.emails * 3)}%` }}
                    className="w-5 rounded-t-md bg-indigo-600 transition-all"
                    title={`Emails: ${d.emails}`}
                  />
                  <div
                    style={{ height: `${Math.min(100, d.calls * 5)}%` }}
                    className="w-5 rounded-t-md bg-emerald-500 transition-all"
                    title={`Calls: ${d.calls}`}
                  />
                </div>
                <span className="text-xs font-semibold text-slate-600">{d.day}</span>
              </div>
            ))}
          </div>
        </div>

        {/* AI Shift Summary Generator */}
        <div className="lg:col-span-6 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold text-indigo-950">
              <Sparkles className="h-4 w-4 text-indigo-600" /> AI Shift Summary Report
            </div>
            <button
              onClick={handleGenerateShiftSummary}
              disabled={generating}
              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generating ? "Generating..." : "Generate EOD Report"}
            </button>
          </div>
          <p className="text-xs text-indigo-900/75">
            Automatically compiles your calls, emails, resolved tickets, KPIs, and pending handovers into a ready-to-submit shift report.
          </p>

          {shiftSummary ? (
            <div className="relative rounded-xl border border-indigo-200 bg-white p-4 text-xs whitespace-pre-line leading-relaxed text-slate-800">
              <button
                onClick={handleCopy}
                className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
              {shiftSummary}
            </div>
          ) : (
            <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-indigo-200 text-xs text-indigo-400">
              Click &ldquo;Generate EOD Report&rdquo; to create your AI shift handover summary
            </div>
          )}
        </div>
      </div>

      {/* Team Leader Live Agent Board */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Team Leader Live Floor Board</h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> 94% SLA Compliance
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-semibold">Agent</th>
                <th className="py-2.5 pr-4 font-semibold">Role</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 pr-4 font-semibold">Calls</th>
                <th className="py-2.5 pr-4 font-semibold">Emails</th>
                <th className="py-2.5 pr-4 font-semibold">Tickets</th>
                <th className="py-2.5 pr-4 font-semibold">AHT</th>
                <th className="py-2.5 pr-4 font-semibold">FCR</th>
                <th className="py-2.5 font-semibold">CSAT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.teamAgents.map((ag) => (
                <tr key={ag.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4 font-bold text-slate-900">{ag.name}</td>
                  <td className="py-3 pr-4 text-slate-600">{ag.role}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ag.status === "Online"
                          ? "bg-emerald-100 text-emerald-700"
                          : ag.status === "On Call"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {ag.status}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-semibold">{ag.callsHandled}</td>
                  <td className="py-3 pr-4 font-semibold">{ag.emailsHandled}</td>
                  <td className="py-3 pr-4 font-semibold">{ag.ticketsResolved}</td>
                  <td className="py-3 pr-4">
                    {Math.floor(ag.ahtSec / 60)}m {ag.ahtSec % 60}s
                  </td>
                  <td className="py-3 pr-4 font-semibold text-emerald-700">{ag.fcrPercent}%</td>
                  <td className="py-3 font-semibold text-amber-600">{ag.csat} ★</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
