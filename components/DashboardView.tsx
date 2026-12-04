"use client";

import React from "react";
import {
  Phone,
  Mail,
  Ticket as TicketIcon,
  Clock,
  FileText,
  Users,
  BookOpen,
  Wrench,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { AgentRole, Customer, Ticket, WorkspaceData } from "@/lib/types";

export type NavTab =
  | "dashboard"
  | "inbox"
  | "calls"
  | "tickets"
  | "customers"
  | "notes"
  | "tech"
  | "qa"
  | "analytics"
  | "profile";

interface DashboardViewProps {
  data: WorkspaceData;
  role: AgentRole;
  agentName: string;
  onNavigate: (tab: NavTab) => void;
  onStartCall: (customer: Customer) => void;
  onOpenTicket: (ticket: Ticket) => void;
  onQuickCompose: () => void;
  onQuickTicket: () => void;
}

export function DashboardView({
  data,
  role,
  agentName,
  onNavigate,
  onStartCall,
  onOpenTicket,
  onQuickCompose,
  onQuickTicket,
}: DashboardViewProps) {
  const hour = new Date().getHours();
  const greetingPrefix =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const me = data.teamAgents[0];
  const openTickets = data.tickets.filter((t) => t.status !== "Resolved");
  const followUps = data.conversations.filter((c) => Boolean(c.followUpAt)).length;

  const roleSubtitle: Record<AgentRole, string> = {
    cx: "AGENT WORKSPACE · CUSTOMER EXPERIENCE",
    tech: "ENGINEER WORKSPACE · TECHNICAL SUPPORT L1/L2",
    process: "ASSOCIATE WORKSPACE · SOPs & SHIFT OPERATIONS",
    tl: "SUPERVISOR WORKSPACE · TEAM LEADER & SLA MONITOR",
  };

  const priorityBadge = (p: Ticket["priority"]) => {
    switch (p) {
      case "Critical":
        return "bg-rose-100 text-rose-700 border-rose-200";
      case "High":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Medium":
        return "bg-sky-100 text-sky-700 border-sky-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  const statusBadge = (s: Ticket["status"]) => {
    switch (s) {
      case "Resolved":
        return "bg-emerald-100 text-emerald-700";
      case "In Progress":
        return "bg-indigo-100 text-indigo-700";
      case "Pending":
        return "bg-amber-100 text-amber-700";
      default:
        return "bg-slate-100 text-slate-700";
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-lg">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wider text-indigo-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              {roleSubtitle[role]}
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight md:text-3xl">
              {greetingPrefix}, {agentName}!
            </h1>
            <p className="mt-1 text-sm text-indigo-200">
              Your daily work at one place — calls, omnichannel emails, tickets, Customer 360°, SOPs & AI copilot.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="rounded-xl bg-white/10 px-4 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wider text-indigo-200">AHT</div>
              <div className="text-lg font-bold">
                {Math.floor(me.ahtSec / 60)}m {me.ahtSec % 60}s
              </div>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wider text-indigo-200">FCR</div>
              <div className="text-lg font-bold text-emerald-300">{me.fcrPercent}%</div>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-2.5 backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wider text-indigo-200">CSAT</div>
              <div className="text-lg font-bold text-amber-300">{me.csat} / 5.0</div>
            </div>
          </div>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          onClick={() => onNavigate("calls")}
          className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Calls</span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 group-hover:bg-emerald-100">
              <Phone className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {String(me.callsHandled).padStart(2, "0")}
          </div>
          <div className="mt-1 text-xs text-slate-500">Handled today · Click to dial</div>
        </button>

        <button
          onClick={() => onNavigate("inbox")}
          className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Emails & Chats</span>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600 group-hover:bg-indigo-100">
              <Mail className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {String(me.emailsHandled).padStart(2, "0")}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data.conversations.filter((c) => c.unread).length} unread in omnichannel inbox
          </div>
        </button>

        <button
          onClick={() => onNavigate("tickets")}
          className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tickets</span>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600 group-hover:bg-amber-100">
              <TicketIcon className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {String(data.tickets.length).padStart(2, "0")}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {openTickets.length} active · {me.ticketsResolved} resolved
          </div>
        </button>

        <button
          onClick={() => onNavigate("inbox")}
          className="group rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Follow-ups</span>
            <div className="rounded-lg bg-rose-50 p-2 text-rose-600 group-hover:bg-rose-100">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {String(followUps).padStart(2, "0")}
          </div>
          <div className="mt-1 text-xs text-slate-500">Scheduled callbacks & reminders</div>
        </button>
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800">Quick Actions</h2>
          <span className="text-xs text-slate-400">One-click workspace shortcuts</span>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          <button
            onClick={() => onStartCall(data.customers[0])}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
          >
            <Phone className="h-5 w-5 text-emerald-600" />
            Call
          </button>
          <button
            onClick={onQuickCompose}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <Mail className="h-5 w-5 text-indigo-600" />
            Email
          </button>
          <button
            onClick={onQuickTicket}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
          >
            <TicketIcon className="h-5 w-5 text-amber-600" />
            Ticket
          </button>
          <button
            onClick={() => onNavigate("notes")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
          >
            <FileText className="h-5 w-5 text-violet-600" />
            Notes
          </button>
          <button
            onClick={() => onNavigate("customers")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
          >
            <Users className="h-5 w-5 text-sky-600" />
            Customer 360°
          </button>
          <button
            onClick={() => onNavigate(role === "tech" ? "tech" : "notes")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700"
          >
            {role === "tech" ? (
              <Wrench className="h-5 w-5 text-teal-600" />
            ) : (
              <BookOpen className="h-5 w-5 text-teal-600" />
            )}
            {role === "tech" ? "Tech Toolkit" : "SOPs & KB"}
          </button>
        </div>
      </div>

      {/* Main Split: My Work Queue + Handover/AI Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">My Work Queue</h2>
              <p className="text-xs text-slate-500">Live prioritized tickets with SLA countdowns</p>
            </div>
            <button
              onClick={() => onNavigate("tickets")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View all tickets <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-3">
            {data.tickets.slice(0, 5).map((tkt) => (
              <div
                key={tkt.id}
                onClick={() => onOpenTicket(tkt)}
                className="flex cursor-pointer flex-col gap-2 rounded-xl border border-slate-200 p-4 transition hover:border-indigo-300 hover:bg-indigo-50/30 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">
                      #{tkt.ticketNumber}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityBadge(
                        tkt.priority
                      )}`}
                    >
                      {tkt.priority}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadge(
                        tkt.status
                      )}`}
                    >
                      {tkt.status}
                    </span>
                    {tkt.escalated && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <AlertTriangle className="h-3 w-3" /> Escalated
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{tkt.subject}</div>
                  <div className="text-xs text-slate-500">
                    Customer: <span className="font-medium text-slate-700">{tkt.customerName}</span> · {tkt.category}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {tkt.status !== "Resolved" ? (
                    <div
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        tkt.slaMinutesLeft <= 20
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      SLA: {tkt.slaMinutesLeft}m left
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Closed
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Shift Handover & Pinned Updates */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-950">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Shift Focus & AI Brief
            </div>
            <p className="mt-2 text-xs leading-relaxed text-indigo-900/80">
              {openTickets.length} active tickets in your queue. Ticket #1026 (FinScale VPN_TLS_102) has the tightest SLA (14m). Rahul Sharma&apos;s SSO callback is scheduled for 2:30 PM.
            </p>
            <button
              onClick={() => onNavigate("analytics")}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <TrendingUp className="h-3.5 w-3.5" /> Generate AI Shift Summary
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Pinned Shift & Process Notes</h3>
              <button
                onClick={() => onNavigate("notes")}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                All Notes
              </button>
            </div>
            <div className="space-y-3">
              {data.notes
                .filter((n) => n.pinned || n.type === "process_update")
                .slice(0, 3)
                .map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-950">{note.title}</span>
                      <span className="text-[10px] uppercase text-amber-700">
                        {note.type.replace("_", " ")}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-amber-900/80">
                      {note.content}
                    </p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
