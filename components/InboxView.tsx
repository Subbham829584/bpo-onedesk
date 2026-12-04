"use client";

import React, { useMemo, useState } from "react";
import {
  Mail,
  MessageSquare,
  Phone,
  Search,
  Sparkles,
  Send,
  Lock,
  Clock,
  CheckCircle2,
  User,
  Wand2,
  FileText,
  Tag,
  Plus,
} from "lucide-react";
import {
  ChannelType,
  Conversation,
  Customer,
  WorkspaceData,
} from "@/lib/types";

interface InboxViewProps {
  data: WorkspaceData;
  selectedConvId: string | null;
  onSelectConv: (id: string) => void;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
  onCallAi: (task: string, input: Record<string, unknown>) => Promise<string>;
  onStartCall: (customer: Customer) => void;
  onCreateTicketFromConv: (conv: Conversation) => void;
}

export function InboxView({
  data,
  selectedConvId,
  onSelectConv,
  onAction,
  onCallAi,
  onStartCall,
  onCreateTicketFromConv,
}: InboxViewProps) {
  const [channelFilter, setChannelFilter] = useState<"all" | ChannelType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "pending" | "resolved">("all");
  const [search, setSearch] = useState("");
  const [replyMode, setReplyMode] = useState<"reply" | "note">("reply");
  const [draft, setDraft] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [copilotAnswer, setCopilotAnswer] = useState("");
  const [copilotQuery, setCopilotQuery] = useState("");
  const [rightTab, setRightTab] = useState<"customer" | "copilot">("customer");
  const [showTemplates, setShowTemplates] = useState(false);
  const [followUpInput, setFollowUpInput] = useState("");
  const [showFollowUp, setShowFollowUp] = useState(false);

  const filtered = useMemo(() => {
    return data.conversations.filter((c) => {
      if (channelFilter !== "all" && c.channel !== channelFilter) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.subject.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.conversations, channelFilter, statusFilter, search]);

  const activeConv =
    data.conversations.find((c) => c.id === selectedConvId) || filtered[0] || data.conversations[0];

  const activeCustomer = data.customers.find((c) => c.id === activeConv?.customerId);
  const customerTickets = data.tickets.filter((t) => t.customerId === activeCustomer?.id);

  const channelIcon = (ch: ChannelType) => {
    switch (ch) {
      case "email":
        return <Mail className="h-3.5 w-3.5 text-indigo-600" />;
      case "whatsapp":
        return <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />;
      case "chat":
        return <MessageSquare className="h-3.5 w-3.5 text-sky-600" />;
      case "voice":
        return <Phone className="h-3.5 w-3.5 text-amber-600" />;
    }
  };

  const handleSend = async () => {
    if (!activeConv || !draft.trim()) return;
    await onAction("add_message", {
      conversationId: activeConv.id,
      text: draft,
      isInternalNote: replyMode === "note",
    });
    setDraft("");
  };

  const handleAiReply = async () => {
    if (!activeConv) return;
    setAiLoading(true);
    const thread = activeConv.messages
      .filter((m) => !m.isInternalNote)
      .map((m) => `${m.senderName}: ${m.body}`)
      .join("\n");
    const res = await onCallAi("reply_assistant", {
      customerName: activeConv.customerName,
      subject: activeConv.subject,
      thread,
    });
    setReplyMode("reply");
    setDraft(res);
    setAiLoading(false);
  };

  const handleAiGrammar = async () => {
    if (!draft.trim()) return;
    setAiLoading(true);
    const res = await onCallAi("grammar_check", { draft });
    setDraft(res);
    setAiLoading(false);
  };

  const handleAskCopilot = async () => {
    if (!copilotQuery.trim()) return;
    setAiLoading(true);
    const res = await onCallAi("knowledge_assistant", { query: copilotQuery });
    setCopilotAnswer(res);
    setAiLoading(false);
  };

  return (
    <div className="grid h-[calc(100vh-140px)] min-h-[620px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12">
      {/* Left Pane: Conversation List */}
      <div className="flex flex-col border-b border-slate-200 lg:col-span-3 lg:border-b-0 lg:border-r">
        <div className="border-b border-slate-200 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Omnichannel Inbox</h2>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
              {filtered.length} threads
            </span>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or subject..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-400 focus:bg-white"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {(["all", "email", "whatsapp", "chat"] as const).map((ch) => (
              <button
                key={ch}
                onClick={() => setChannelFilter(ch)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize transition ${
                  channelFilter === ch
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
          <div className="flex gap-1 border-t border-slate-100 pt-2">
            {(["all", "open", "pending", "resolved"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`flex-1 rounded-md py-1 text-[11px] font-medium capitalize ${
                  statusFilter === st
                    ? "bg-slate-900 text-white"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filtered.map((conv) => {
            const isSelected = activeConv?.id === conv.id;
            return (
              <button
                key={conv.id}
                onClick={() => onSelectConv(conv.id)}
                className={`w-full p-3.5 text-left transition ${
                  isSelected ? "bg-indigo-50/80 border-l-4 border-l-indigo-600" : "hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 truncate">
                    {channelIcon(conv.channel)}
                    <span className="truncate text-xs font-bold text-slate-900">
                      {conv.customerName}
                    </span>
                    {conv.unread && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">{conv.updatedAt}</span>
                </div>
                <div className="mt-1 truncate text-xs font-medium text-slate-700">
                  {conv.subject}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {conv.category}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                      conv.status === "resolved"
                        ? "bg-emerald-100 text-emerald-700"
                        : conv.status === "pending"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-sky-100 text-sky-700"
                    }`}
                  >
                    {conv.status}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Center Pane: Active Thread & Reply Composer */}
      <div className="flex flex-col lg:col-span-6">
        {activeConv ? (
          <>
            {/* Thread Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {channelIcon(activeConv.channel)}
                  <h3 className="truncate text-sm font-bold text-slate-900">
                    {activeConv.subject}
                  </h3>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{activeConv.customerName}</span>
                  <span>·</span>
                  <span>Assignee: {activeConv.assignee}</span>
                  {activeConv.followUpAt && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                      <Clock className="h-3 w-3" /> Follow-up: {activeConv.followUpAt}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowFollowUp((v) => !v)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  title="Schedule Follow-up"
                >
                  <Clock className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onCreateTicketFromConv(activeConv)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Ticket
                </button>
                <button
                  onClick={() =>
                    onAction("update_conversation", {
                      conversationId: activeConv.id,
                      status: activeConv.status === "resolved" ? "open" : "resolved",
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                    activeConv.status === "resolved"
                      ? "bg-slate-600 hover:bg-slate-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {activeConv.status === "resolved" ? "Reopen" : "Resolve"}
                </button>
              </div>
            </div>

            {showFollowUp && (
              <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs">
                <span className="font-semibold text-amber-900">Set Follow-up Reminder:</span>
                <input
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  placeholder="e.g. Tomorrow, 11:00 AM"
                  className="flex-1 rounded border border-amber-300 bg-white px-2 py-1 text-xs"
                />
                <button
                  onClick={async () => {
                    await onAction("update_conversation", {
                      conversationId: activeConv.id,
                      followUpAt: followUpInput || "Today, 05:00 PM",
                    });
                    setShowFollowUp(false);
                    setFollowUpInput("");
                  }}
                  className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                >
                  Save
                </button>
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4">
              {activeConv.messages.map((msg) => {
                if (msg.isInternalNote) {
                  return (
                    <div
                      key={msg.id}
                      className="mx-auto max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs shadow-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold text-amber-900">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" /> Private Internal Note · {msg.senderName}
                        </span>
                        <span className="text-amber-700">{msg.timestamp}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-amber-950">{msg.body}</p>
                    </div>
                  );
                }
                const isAgent = msg.sender === "agent";
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAgent ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs ${
                        isAgent
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-white text-slate-800"
                      }`}
                    >
                      <div
                        className={`mb-1 flex items-center justify-between gap-4 text-[10px] font-semibold ${
                          isAgent ? "text-indigo-200" : "text-slate-400"
                        }`}
                      >
                        <span>{msg.senderName}</span>
                        <span>{msg.timestamp}</span>
                      </div>
                      <p className="whitespace-pre-line">{msg.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Composer */}
            <div className="border-t border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                  <button
                    onClick={() => setReplyMode("reply")}
                    className={`rounded-md px-3 py-1 transition ${
                      replyMode === "reply"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    Reply to Customer
                  </button>
                  <button
                    onClick={() => setReplyMode("note")}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1 transition ${
                      replyMode === "note"
                        ? "bg-amber-100 text-amber-900 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    <Lock className="h-3 w-3" /> Private Note (@team)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setShowTemplates((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" /> Templates
                  </button>
                  <button
                    onClick={handleAiReply}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiLoading ? "Drafting..." : "AI Reply"}
                  </button>
                  <button
                    onClick={handleAiGrammar}
                    disabled={aiLoading || !draft.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" /> Grammar Fix
                  </button>
                </div>
              </div>

              {showTemplates && (
                <div className="mb-2 grid grid-cols-1 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 sm:grid-cols-3">
                  {data.emailTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => {
                        setDraft(tpl.body.replace("{{name}}", activeConv.customerName));
                        setShowTemplates(false);
                      }}
                      className="rounded-lg border border-slate-200 bg-white p-2 text-left text-[11px] hover:border-indigo-300"
                    >
                      <div className="font-semibold text-slate-800">{tpl.name}</div>
                      <div className="text-slate-400">{tpl.category}</div>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <textarea
                  rows={3}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    replyMode === "note"
                      ? "Write an internal note for teammates (e.g. @Vikram please check)..."
                      : "Write your reply or click AI Reply to draft..."
                  }
                  className={`flex-1 resize-none rounded-xl border p-2.5 text-xs outline-none ${
                    replyMode === "note"
                      ? "border-amber-300 bg-amber-50/50 focus:border-amber-500"
                      : "border-slate-200 bg-slate-50 focus:border-indigo-400 focus:bg-white"
                  }`}
                />
                <button
                  onClick={handleSend}
                  disabled={!draft.trim()}
                  className={`self-end rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition disabled:opacity-40 ${
                    replyMode === "note"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            Select a conversation to begin
          </div>
        )}
      </div>

      {/* Right Pane: Customer 360° & AI Copilot */}
      <div className="flex flex-col border-t border-slate-200 bg-slate-50/50 lg:col-span-3 lg:border-t-0 lg:border-l">
        <div className="flex border-b border-slate-200 bg-white">
          <button
            onClick={() => setRightTab("customer")}
            className={`flex-1 py-2.5 text-xs font-semibold ${
              rightTab === "customer"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500"
            }`}
          >
            Customer 360°
          </button>
          <button
            onClick={() => setRightTab("copilot")}
            className={`flex-1 py-2.5 text-xs font-semibold ${
              rightTab === "copilot"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500"
            }`}
          >
            AI Copilot
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {rightTab === "customer" && activeCustomer ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                      {activeCustomer.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {activeCustomer.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{activeCustomer.company}</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    {activeCustomer.tier}
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{activeCustomer.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{activeCustomer.phone}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-slate-400" />
                    <span>{activeCustomer.location}</span>
                  </div>
                </div>
                <button
                  onClick={() => onStartCall(activeCustomer)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Phone className="h-3.5 w-3.5" /> Click-to-Call
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Tag className="h-3.5 w-3.5 text-indigo-600" /> Linked Tickets ({customerTickets.length})
                </div>
                <div className="space-y-2">
                  {customerTickets.map((t) => (
                    <div key={t.id} className="rounded-lg bg-slate-50 p-2 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>#{t.ticketNumber}</span>
                        <span className="text-indigo-600">{t.status}</span>
                      </div>
                      <div className="mt-0.5 truncate text-slate-600">{t.subject}</div>
                    </div>
                  ))}
                </div>
              </div>

              {activeCustomer.orders.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="mb-2 text-xs font-bold text-slate-800">Recent Order</div>
                  {activeCustomer.orders.map((ord) => (
                    <div key={ord.orderId} className="space-y-1 text-xs text-slate-600">
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>{ord.orderId}</span>
                        <span>{ord.amount}</span>
                      </div>
                      <div>{ord.item}</div>
                      <div className="text-[11px] text-emerald-700 font-medium">
                        Status: {ord.status}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
                <div className="flex items-center gap-1.5 font-bold">
                  <Sparkles className="h-4 w-4 text-indigo-600" /> AI Knowledge Copilot
                </div>
                <p className="mt-1 text-[11px] text-indigo-800">
                  Ask about SOPs, refund limits, or error codes (e.g., ERR_AUTH_401, VPN_TLS_102).
                </p>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={copilotQuery}
                  onChange={(e) => setCopilotQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAskCopilot()}
                  placeholder="Ask SOP or error code..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                />
                <button
                  onClick={handleAskCopilot}
                  disabled={aiLoading}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Ask
                </button>
              </div>
              {copilotAnswer && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs whitespace-pre-line leading-relaxed text-slate-700">
                  {copilotAnswer}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
