"use client";

import React, { useMemo, useState } from "react";
import {
  Ticket as TicketIcon,
  Plus,
  Sparkles,
  AlertTriangle,
  Clock,
  CheckCircle2,
  History,
  Search,
} from "lucide-react";
import { Ticket, TicketPriority, TicketStatus, WorkspaceData } from "@/lib/types";

interface TicketsViewProps {
  data: WorkspaceData;
  selectedTicketId?: string | null;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
  onCallAi: (task: string, input: Record<string, unknown>) => Promise<string>;
}

export function TicketsView({ data, selectedTicketId, onAction, onCallAi }: TicketsViewProps) {
  const [statusFilter, setStatusFilter] = useState<"All" | TicketStatus>("All");
  const [priorityFilter, setPriorityFilter] = useState<"All" | TicketPriority>("All");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(
    selectedTicketId || data.tickets[0]?.id || ""
  );

  React.useEffect(() => {
    if (selectedTicketId) setSelectedId(selectedTicketId);
  }, [selectedTicketId]);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [customerId, setCustomerId] = useState(data.customers[0]?.id || "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("General");
  const [priority, setPriority] = useState<TicketPriority>("Medium");
  const [classifying, setClassifying] = useState(false);

  const filtered = useMemo(() => {
    return data.tickets.filter((t) => {
      if (statusFilter !== "All" && t.status !== statusFilter) return false;
      if (priorityFilter !== "All" && t.priority !== priorityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          t.ticketNumber.includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          t.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.tickets, statusFilter, priorityFilter, search]);

  const activeTicket =
    data.tickets.find((t) => t.id === selectedId) || filtered[0] || data.tickets[0];

  const handleAiClassify = async () => {
    if (!subject.trim() && !description.trim()) return;
    setClassifying(true);
    const raw = await onCallAi("ticket_classifier", { subject, description });
    try {
      const cleaned = raw.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(cleaned) as { category?: string; priority?: TicketPriority };
      if (parsed.category) setCategory(parsed.category);
      if (parsed.priority) setPriority(parsed.priority);
    } catch {
      // ignore parse fallback
    }
    setClassifying(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    await onAction("create_ticket", {
      customerId,
      subject,
      description,
      category,
      priority,
    });
    setSubject("");
    setDescription("");
    setShowCreate(false);
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search #ticket, customer..."
              className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-400"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "All" | TicketStatus)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Pending">Pending</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as "All" | TicketPriority)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>

        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" /> Create Ticket
        </button>
      </div>

      {/* Create Ticket Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">New Support Ticket</h3>
            <button
              type="button"
              onClick={handleAiClassify}
              disabled={classifying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {classifying ? "Classifying..." : "AI Auto-Classify"}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.company})
                </option>
              ))}
            </select>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category (e.g. Authentication)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>
          </div>
          <input
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Ticket Subject..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe issue, error codes, or customer impact..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Save Ticket
            </button>
          </div>
        </form>
      )}

      {/* Split List + Ticket Detail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-6">
          {filtered.map((t) => (
            <button
              key={t.id}
              onClick={() => setSelectedId(t.id)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                activeTicket?.id === t.id
                  ? "border-indigo-500 bg-indigo-50/50 shadow-sm"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-500">
                    #{t.ticketNumber}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      t.priority === "Critical"
                        ? "bg-rose-100 text-rose-700"
                        : t.priority === "High"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-sky-100 text-sky-700"
                    }`}
                  >
                    {t.priority}
                  </span>
                  {t.escalated && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      Escalated
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold text-indigo-700">{t.status}</span>
              </div>
              <div className="mt-1.5 text-sm font-bold text-slate-900">{t.subject}</div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {t.customerName} · {t.category}
                </span>
                {t.status !== "Resolved" ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                    <Clock className="h-3 w-3" /> {t.slaMinutesLeft}m SLA
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                    <CheckCircle2 className="h-3 w-3" /> Resolved
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-6">
          {activeTicket ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <TicketIcon className="h-4 w-4 text-indigo-600" />
                    <span className="font-mono text-xs font-bold text-slate-500">
                      TICKET #{activeTicket.ticketNumber}
                    </span>
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">{activeTicket.subject}</h3>
                  <p className="text-xs text-slate-500">
                    Customer: {activeTicket.customerName} · Created {activeTicket.createdAt}
                  </p>
                </div>

                <button
                  onClick={() =>
                    onAction("update_ticket", {
                      ticketId: activeTicket.id,
                      escalated: !activeTicket.escalated,
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    activeTicket.escalated
                      ? "bg-rose-600 text-white"
                      : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {activeTicket.escalated ? "Escalated" : "Escalate"}
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                {activeTicket.description}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Status</label>
                  <select
                    value={activeTicket.status}
                    onChange={(e) =>
                      onAction("update_ticket", {
                        ticketId: activeTicket.id,
                        status: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Priority</label>
                  <select
                    value={activeTicket.priority}
                    onChange={(e) =>
                      onAction("update_ticket", {
                        ticketId: activeTicket.id,
                        priority: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-500">Assignee</label>
                  <select
                    value={activeTicket.assignee}
                    onChange={(e) =>
                      onAction("update_ticket", {
                        ticketId: activeTicket.id,
                        assignee: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {data.teamAgents.map((ag) => (
                      <option key={ag.id} value={ag.name}>
                        {ag.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ticket History */}
              <div className="border-t border-slate-100 pt-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <History className="h-3.5 w-3.5 text-indigo-600" /> Audit & Activity Timeline
                </div>
                <div className="space-y-2">
                  {activeTicket.history.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="text-slate-700">{h.action}</span>
                      <span className="text-[11px] text-slate-400">
                        {h.actor} · {h.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
