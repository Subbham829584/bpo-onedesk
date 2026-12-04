"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  Phone,
  Mail,
  MapPin,
  Building2,
  Plus,
  Ticket as TicketIcon,
  FileText,
  ShoppingBag,
  ShieldAlert,
} from "lucide-react";
import { Customer, WorkspaceData } from "@/lib/types";

interface CustomersViewProps {
  data: WorkspaceData;
  selectedCustomerId?: string | null;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
  onStartCall: (customer: Customer) => void;
  onOpenTicket?: (ticketId: string) => void;
  onOpenConv?: (convId: string) => void;
}

export function CustomersView({
  data,
  selectedCustomerId,
  onAction,
  onStartCall,
  onOpenTicket,
  onOpenConv,
}: CustomersViewProps) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(
    selectedCustomerId || data.customers[0]?.id || ""
  );

  React.useEffect(() => {
    if (selectedCustomerId) setSelectedId(selectedCustomerId);
  }, [selectedCustomerId]);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [tier, setTier] = useState<"VIP" | "Enterprise" | "Standard">("Standard");
  const [location, setLocation] = useState("");
  const [noteText, setNoteText] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim()) return data.customers;
    const q = search.toLowerCase();
    return data.customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.phone.includes(q)
    );
  }, [data.customers, search]);

  const active =
    data.customers.find((c) => c.id === selectedId) || filtered[0] || data.customers[0];

  const customerTickets = data.tickets.filter((t) => t.customerId === active?.id);
  const customerCalls = data.calls.filter((c) => c.customerId === active?.id);
  const customerConvs = data.conversations.filter((c) => c.customerId === active?.id);
  const customerNotes = data.notes.filter((n) => n.customerId === active?.id);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    await onAction("add_customer", { name, email, phone, company, tier, location });
    setName("");
    setEmail("");
    setPhone("");
    setCompany("");
    setLocation("");
    setShowAdd(false);
  };

  const handleAddCustomerNote = async () => {
    if (!active || !noteText.trim()) return;
    await onAction("add_note", {
      type: "customer",
      title: `Note for ${active.name}`,
      content: noteText,
      customerId: active.id,
    });
    setNoteText("");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Customer 360° by name, email, phone, company..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-400"
          />
        </div>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" /> Add Customer
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAddCustomer}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 md:grid-cols-3"
        >
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name *"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address *"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (+91 ...)"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <input
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, Country"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as "VIP" | "Enterprise" | "Standard")}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="Standard">Standard</option>
              <option value="Enterprise">Enterprise</option>
              <option value="VIP">VIP</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Save
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Customer Directory */}
        <div className="space-y-2 lg:col-span-4">
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => setSelectedId(c.id)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                active?.id === c.id
                  ? "border-indigo-500 bg-indigo-50/50 shadow-sm"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-900">{c.name}</div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    c.tier === "VIP"
                      ? "bg-amber-100 text-amber-800"
                      : c.tier === "Enterprise"
                      ? "bg-indigo-100 text-indigo-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {c.tier}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{c.company}</div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>{c.phone}</span>
                <span
                  className={`font-semibold ${
                    c.accountHealth === "Escalated"
                      ? "text-rose-600"
                      : c.accountHealth === "At Risk"
                      ? "text-amber-600"
                      : "text-emerald-600"
                  }`}
                >
                  {c.accountHealth}
                </span>
              </div>
            </button>
          ))}
        </div>

        {/* Customer 360° Detail */}
        <div className="lg:col-span-8">
          {active && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white">
                      {active.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">{active.name}</h2>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                          {active.tier}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" /> {active.company}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" /> {active.location}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onStartCall(active)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Phone className="h-3.5 w-3.5" /> Click-to-Call
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Mail className="h-4 w-4 text-slate-400" /> {active.email}
                  </div>
                  <div className="flex items-center gap-2 text-slate-700">
                    <Phone className="h-4 w-4 text-slate-400" /> {active.phone}
                  </div>
                  <div className="flex items-center gap-2 text-slate-700">
                    <ShieldAlert className="h-4 w-4 text-slate-400" /> Health: {active.accountHealth}
                  </div>
                </div>
              </div>

              {/* 360° Timeline Grid */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800">
                    <TicketIcon className="h-4 w-4 text-amber-600" /> Tickets ({customerTickets.length})
                  </div>
                  <div className="space-y-2">
                    {customerTickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onOpenTicket?.(t.id)}
                        className="w-full rounded-xl bg-slate-50 p-2.5 text-left text-xs transition hover:bg-indigo-50"
                      >
                        <div className="flex justify-between font-semibold">
                          <span>#{t.ticketNumber} · {t.priority}</span>
                          <span className="text-indigo-600">{t.status}</span>
                        </div>
                        <div className="mt-0.5 text-slate-700">{t.subject}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800">
                    <Phone className="h-4 w-4 text-emerald-600" /> Calls & Conversations ({customerCalls.length + customerConvs.length})
                  </div>
                  <div className="space-y-2">
                    {customerCalls.map((c) => (
                      <div key={c.id} className="rounded-xl bg-emerald-50/60 p-2.5 text-xs">
                        <div className="flex justify-between font-semibold text-emerald-900">
                          <span>{c.direction.toUpperCase()} CALL</span>
                          <span>{c.disposition}</span>
                        </div>
                        <div className="mt-0.5 text-emerald-800">{c.aiSummary}</div>
                      </div>
                    ))}
                    {customerConvs.map((cv) => (
                      <button
                        key={cv.id}
                        type="button"
                        onClick={() => onOpenConv?.(cv.id)}
                        className="w-full rounded-xl bg-indigo-50/60 p-2.5 text-left text-xs transition hover:bg-indigo-100/70"
                      >
                        <div className="flex justify-between font-semibold text-indigo-900">
                          <span>{cv.channel.toUpperCase()}</span>
                          <span>{cv.status}</span>
                        </div>
                        <div className="mt-0.5 text-indigo-800">{cv.subject}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Orders & Customer Notes */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800">
                    <ShoppingBag className="h-4 w-4 text-indigo-600" /> Orders & Subscriptions
                  </div>
                  {active.orders.length > 0 ? (
                    active.orders.map((o) => (
                      <div key={o.orderId} className="rounded-xl bg-slate-50 p-3 text-xs space-y-1">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span>{o.orderId}</span>
                          <span>{o.amount}</span>
                        </div>
                        <div className="text-slate-700">{o.item}</div>
                        <div className="text-[11px] text-slate-500">
                          {o.status} · {o.date} {o.trackingNumber ? `· ${o.trackingNumber}` : ""}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-slate-400">No orders recorded yet.</div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800">
                    <FileText className="h-4 w-4 text-violet-600" /> Customer-Specific Notes
                  </div>
                  <div className="space-y-2 mb-3">
                    {customerNotes.map((n) => (
                      <div key={n.id} className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-950">
                        <div className="font-semibold">{n.title}</div>
                        <div className="mt-0.5 text-amber-900/80">{n.content}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add private customer note..."
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-indigo-400"
                    />
                    <button
                      onClick={handleAddCustomerNote}
                      className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
