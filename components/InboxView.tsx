"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  Inbox,
  Lock,
  Mail,
  MessageCircle,
  MessagesSquare,
  Phone,
  Plus,
  Send,
  Sparkles,
  Ticket as TicketIcon,
  Trash2,
  UserRound,
  Wand2,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-context";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Notice,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  priorityTone,
  slaTone,
  ticketStatusTone,
  usePagination,
} from "@/components/ui";
import {
  addMessage,
  deleteConversation,
  getConversationMessages,
  markConversationRead,
  updateConversation,
} from "@/app/actions/conversations";
import { createTicket } from "@/app/actions/tickets";
import { aiAskKnowledgeBase, aiDraftReply, aiImproveText } from "@/app/actions/ai";
import {
  CHANNELS,
  CONVERSATION_STATUSES,
  PRIORITIES,
  type ChannelType,
  type Conversation,
  type ConversationMessage,
  type ConversationStatus,
  type TicketPriority,
} from "@/lib/types";
import { agentName, cn, formatDateTime, formatRelative, fromLocalInput, slaInfo, toLocalInput } from "@/lib/format";

// ------------------------------------------------------------------ helpers

const CHANNEL_META: Record<ChannelType, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  email: { label: "Email", icon: Mail },
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  chat: { label: "Chat", icon: MessagesSquare },
  voice: { label: "Voice", icon: Phone },
};

const STATUS_LABEL: Record<ConversationStatus, string> = { open: "Open", pending: "Pending", resolved: "Resolved" };
const STATUS_TONE: Record<ConversationStatus, "indigo" | "amber" | "emerald"> = {
  open: "indigo",
  pending: "amber",
  resolved: "emerald",
};

type ComposeMode = "reply" | "note" | "customer";

function fillTemplate(text: string, customerName: string, agent: string) {
  return text
    .replace(/\{\{\s*(name|customer_name|customer)\s*\}\}/gi, customerName)
    .replace(/\{\{\s*(agent|agent_name)\s*\}\}/gi, agent);
}

/** Wraps a disabled control so its explanation is still visible on hover. */
function Hint({ text, children }: { text?: string; children: React.ReactNode }) {
  if (!text) return <>{children}</>;
  return (
    <span title={text} className="inline-flex">
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ view

export function InboxView() {
  const ws = useWorkspace();
  const { data, me } = ws;

  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState<"all" | ChannelType>("all");
  const [status, setStatus] = useState<"active" | "all" | ConversationStatus>("active");
  const [assignment, setAssignment] = useState<"all" | "mine" | "unassigned">("all");

  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.conversations.filter((c) => {
      if (channel !== "all" && c.channel !== channel) return false;
      if (status === "active" && c.status === "resolved") return false;
      if (status !== "active" && status !== "all" && c.status !== status) return false;
      if (q) {
        const hay = `${c.subject} ${c.customerName} ${c.category} ${c.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.conversations, search, channel, status]);

  const counts = useMemo(
    () => ({
      all: baseFiltered.length,
      mine: baseFiltered.filter((c) => c.assignedTo === me.id).length,
      unassigned: baseFiltered.filter((c) => !c.assignedTo).length,
    }),
    [baseFiltered, me.id]
  );

  const filtered = useMemo(() => {
    const list = baseFiltered.filter((c) =>
      assignment === "mine" ? c.assignedTo === me.id : assignment === "unassigned" ? !c.assignedTo : true
    );
    return list.sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
  }, [baseFiltered, assignment, me.id]);

  const pager = usePagination(filtered, 25, `${search}|${channel}|${status}|${assignment}`);

  const explicit = ws.selectedConversationId
    ? data.conversations.find((c) => c.id === ws.selectedConversationId) ?? null
    : null;
  const selected = explicit ?? filtered[0] ?? null;
  const unreadTotal = data.conversations.filter((c) => c.unread).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Omnichannel inbox</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {data.conversations.length} conversations · {unreadTotal} unread
            {!data.features.outboundEmail && " · outbound email not configured"}
          </p>
        </div>
        <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => ws.openComposer()}>
          New conversation
        </Button>
      </div>

      <div className="grid gap-4 lg:h-[calc(100vh-11rem)] lg:min-h-[560px] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_300px]">
        {/* ---------------- list ---------------- */}
        <Card className={cn("flex min-h-0 flex-col overflow-hidden", explicit && "hidden lg:flex")}>
          <div className="space-y-2.5 border-b border-slate-100 p-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search subject, customer, tag…" />
            <div className="grid grid-cols-2 gap-2">
              <Select
                aria-label="Filter by channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as typeof channel)}
              >
                <option value="all">All channels</option>
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_META[c].label}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="active">Open & pending</option>
                <option value="all">All statuses</option>
                {CONVERSATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </div>
            <Tabs
              className="w-full"
              value={assignment}
              onChange={setAssignment}
              options={[
                { value: "all", label: "All", count: counts.all },
                { value: "mine", label: "Mine", count: counts.mine },
                { value: "unassigned", label: "Unassigned", count: counts.unassigned },
              ]}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {pager.pageItems.length === 0 ? (
              <EmptyState
                icon={<Inbox className="h-5 w-5" />}
                title={data.conversations.length === 0 ? "No conversations yet" : "Nothing matches these filters"}
                description={
                  data.conversations.length === 0
                    ? "Start a conversation with a customer or log an inbound message."
                    : "Try clearing the search or switching filters."
                }
                action={
                  data.conversations.length === 0 ? (
                    <Button size="sm" onClick={() => ws.openComposer()}>
                      New conversation
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {pager.pageItems.map((c) => {
                  const Icon = CHANNEL_META[c.channel].icon;
                  const active = selected?.id === c.id;
                  const followDue = c.followUpDue && new Date(c.followUpDue).getTime() <= ws.now && c.status !== "resolved";
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => ws.openConversation(c.id)}
                        aria-current={active ? "true" : undefined}
                        className={cn(
                          "flex w-full gap-3 px-3.5 py-3 text-left transition",
                          active ? "bg-indigo-50/70" : "hover:bg-slate-50"
                        )}
                      >
                        <div
                          className={cn(
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"
                          )}
                          title={CHANNEL_META[c.channel].label}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {c.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-600" aria-label="Unread" />}
                            <span className={cn("truncate text-sm", c.unread ? "font-bold text-slate-900" : "font-semibold text-slate-700")}>
                              {c.customerName}
                            </span>
                            <span className="ml-auto shrink-0 text-[10px] text-slate-400">
                              {formatRelative(c.lastActivityAt, ws.now)}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-600">{c.subject}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            <Badge tone={priorityTone(c.priority)}>{c.priority}</Badge>
                            <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                            {!c.assignedTo && <Badge tone="violet">Unassigned</Badge>}
                            {followDue && (
                              <Badge tone="rose">
                                <CalendarClock className="h-3 w-3" /> Follow-up due
                              </Badge>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="border-t border-slate-100 px-3 py-2">
            <Pagination
              page={pager.page}
              pageCount={pager.pageCount}
              total={pager.total}
              pageSize={pager.pageSize}
              onChange={pager.setPage}
            />
          </div>
        </Card>

        {/* ---------------- thread + customer ---------------- */}
        {selected ? (
          <ConversationPane
            key={selected.id}
            conv={selected}
            showBack={Boolean(explicit)}
            hiddenOnMobile={!explicit}
            onBack={() => ws.openConversation(null)}
          />
        ) : (
          <Card className="hidden min-h-0 items-center justify-center lg:flex xl:col-span-2">
            <EmptyState
              icon={<MessagesSquare className="h-5 w-5" />}
              title="No conversation selected"
              description="Pick a conversation from the list, or start a new one."
            />
          </Card>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ conversation pane

function ConversationPane({
  conv,
  showBack,
  hiddenOnMobile,
  onBack,
}: {
  conv: Conversation;
  showBack: boolean;
  hiddenOnMobile: boolean;
  onBack: () => void;
}) {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const customer = data.customers.find((c) => c.id === conv.customerId) ?? null;
  const ChannelIcon = CHANNEL_META[conv.channel].icon;

  // ---- messages (loaded lazily; refetched whenever the workspace refreshes)
  const [thread, setThread] = useState<{ messages: ConversationMessage[] | null; error: string | null }>({
    messages: null,
    error: null,
  });
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getConversationMessages(conv.id)
      .then((res) => {
        if (cancelled) return;
        setThread(res.ok ? { messages: res.data, error: null } : { messages: null, error: res.error });
      })
      .catch(() => {
        if (!cancelled) setThread({ messages: null, error: "Could not load messages. Check your connection." });
      });
    return () => {
      cancelled = true;
    };
  }, [conv.id, data.loadedAt, reloadKey]);

  // ---- mark as read (silently) whenever the open conversation becomes unread
  const marking = useRef(false);
  useEffect(() => {
    if (!conv.unread || marking.current) return;
    marking.current = true;
    markConversationRead(conv.id)
      .catch(() => undefined)
      .finally(() => {
        marking.current = false;
      });
  }, [conv.id, conv.unread]);

  // ---- auto-scroll to newest message
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageCount = thread.messages?.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messageCount]);

  // ---- header actions
  const [busy, setBusy] = useState<string | null>(null);
  async function act<T>(key: string, fn: () => Promise<T>) {
    setBusy(key);
    try {
      return await fn();
    } finally {
      setBusy(null);
    }
  }
  const update = (key: string, patch: Parameters<typeof updateConversation>[1], success?: string) =>
    act(key, () => ws.run(() => updateConversation(conv.id, patch), { success }));

  const [followDraft, setFollowDraft] = useState(toLocalInput(conv.followUpDue));
  const [followSynced, setFollowSynced] = useState(conv.followUpDue);
  if (conv.followUpDue !== followSynced) {
    // Someone (maybe another agent) changed the follow-up — show the new value.
    setFollowSynced(conv.followUpDue);
    setFollowDraft(toLocalInput(conv.followUpDue));
  }
  const followChanged = followDraft !== toLocalInput(conv.followUpDue);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);

  const assignable = data.agents.filter((a) => a.isActive || a.id === conv.assignedTo);

  // ---- composer
  const [mode, setMode] = useState<ComposeMode>("reply");
  const [draft, setDraft] = useState("");
  const [aiBusy, setAiBusy] = useState<"draft" | "improve" | null>(null);
  const aiDisabled = !data.features.ai ? "AI assistant is not configured (GEMINI_API_KEY missing on the server)." : undefined;

  async function send() {
    const body = draft.trim();
    if (!body) return;
    const res = await act("send", () => ws.run(() => addMessage({ conversationId: conv.id, body, mode })));
    if (!res.ok) return;
    setDraft("");
    setReloadKey((k) => k + 1);
    if (mode === "note") ws.toast.success("Internal note added");
    else if (mode === "customer") ws.toast.success("Customer message logged");
    else if (res.data.delivery === "sent") ws.toast.success("Reply emailed to the customer");
    else if (res.data.delivery === "failed")
      ws.toast.error("Reply saved, but the email could not be delivered. Check the SMTP settings and resend.");
    else if (res.data.delivery === "not_configured")
      ws.toast.info("Reply saved in OneDesk — not emailed because outbound SMTP is not configured.");
    else ws.toast.success("Reply recorded");
  }

  async function aiDraft() {
    setAiBusy("draft");
    try {
      const res = await ws.run(() => aiDraftReply(conv.id));
      if (res.ok) {
        setDraft(res.data);
        setMode("reply");
      }
    } finally {
      setAiBusy(null);
    }
  }
  async function aiImprove() {
    if (!draft.trim()) return;
    setAiBusy("improve");
    try {
      const res = await ws.run(() => aiImproveText(draft));
      if (res.ok) setDraft(res.data);
    } finally {
      setAiBusy(null);
    }
  }

  const firstCustomerMessage = thread.messages?.find((m) => m.sender === "customer" && !m.isInternalNote)?.body ?? "";
  const channelHint =
    mode !== "reply"
      ? null
      : conv.channel === "email"
        ? data.features.outboundEmail
          ? `Replies are emailed to ${customer?.email ?? "the customer"}.`
          : "Outbound SMTP is not configured — replies are saved in OneDesk but not emailed."
        : `${CHANNEL_META[conv.channel].label} has no live integration — replies are recorded here; send them through your ${CHANNEL_META[conv.channel].label.toLowerCase()} tool.`;

  return (
    <>
      <Card className={cn("flex min-h-[520px] min-w-0 flex-col overflow-hidden lg:min-h-0", hiddenOnMobile && "hidden lg:flex")}>
        {/* header */}
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex items-start gap-2">
            {showBack && (
              <IconButton label="Back to list" className="lg:hidden" onClick={onBack}>
                <ArrowLeft className="h-4 w-4" />
              </IconButton>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <ChannelIcon className="h-4 w-4 text-slate-400" />
                <h2 className="truncate text-base font-bold text-slate-900">{conv.subject}</h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {conv.customerName} · {CHANNEL_META[conv.channel].label} · {conv.category} · opened{" "}
                {formatRelative(conv.createdAt, ws.now)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="secondary"
                size="xs"
                icon={<TicketIcon className="h-3.5 w-3.5" />}
                onClick={() => setTicketOpen(true)}
              >
                Create ticket
              </Button>
              {isTeamLead && (
                <IconButton label="Delete conversation" onClick={() => setConfirmDelete(true)} className="hover:text-rose-600">
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="Conversation status">
              {CONVERSATION_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => s !== conv.status && update("status", { status: s }, `Marked ${STATUS_LABEL[s].toLowerCase()}`)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60",
                    conv.status === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  )}
                  aria-pressed={conv.status === s}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <Select
              aria-label="Assignee"
              className="h-8 w-44 text-xs"
              value={conv.assignedTo ?? ""}
              disabled={busy !== null}
              onChange={(e) => update("assign", { assignedTo: e.target.value || null }, "Assignment updated")}
            >
              <option value="">Unassigned</option>
              {assignable.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}
                  {a.id === me.id ? " (me)" : ""}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Priority"
              className="h-8 w-28 text-xs"
              value={conv.priority}
              disabled={busy !== null}
              onChange={(e) => update("priority", { priority: e.target.value as TicketPriority }, "Priority updated")}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
            <div className="flex items-center gap-1">
              <label className="sr-only" htmlFor={`follow-${conv.id}`}>
                Follow-up due
              </label>
              <CalendarClock className="h-4 w-4 text-slate-400" aria-hidden />
              <Input
                id={`follow-${conv.id}`}
                type="datetime-local"
                className="h-8 w-48 text-xs"
                value={followDraft}
                onChange={(e) => setFollowDraft(e.target.value)}
              />
              {followChanged && (
                <Button
                  size="xs"
                  loading={busy === "follow"}
                  onClick={() =>
                    update(
                      "follow",
                      { followUpDue: fromLocalInput(followDraft) },
                      followDraft ? "Follow-up scheduled" : "Follow-up cleared"
                    )
                  }
                >
                  Save
                </Button>
              )}
              {conv.followUpDue && !followChanged && (
                <Button
                  size="xs"
                  variant="ghost"
                  loading={busy === "follow-clear"}
                  onClick={async () => {
                    const res = await update("follow-clear", { followUpDue: null }, "Follow-up cleared");
                    if (res.ok) setFollowDraft("");
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* messages */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4">
          {thread.error ? (
            <Notice tone="rose" title="Messages could not be loaded">
              {thread.error}{" "}
              <button type="button" className="font-semibold underline" onClick={() => setReloadKey((k) => k + 1)}>
                Retry
              </button>
            </Notice>
          ) : thread.messages === null ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-2/3" />
              <Skeleton className="ml-auto h-12 w-1/2" />
              <Skeleton className="h-20 w-3/5" />
            </div>
          ) : thread.messages.length === 0 ? (
            <EmptyState title="No messages yet" description="Log the customer's message or write the first reply below." />
          ) : (
            thread.messages.map((m) => <MessageBubble key={m.id} m={m} channel={conv.channel} />)
          )}
        </div>

        {/* composer */}
        <div className="space-y-2 border-t border-slate-100 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              value={mode}
              onChange={setMode}
              options={[
                { value: "reply", label: "Reply" },
                { value: "note", label: <><Lock className="h-3 w-3" /> Internal note</> },
                { value: "customer", label: "Log customer message" },
              ]}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {mode === "reply" && data.emailTemplates.length > 0 && (
                <Select
                  aria-label="Insert template"
                  className="h-8 w-44 text-xs"
                  value=""
                  onChange={(e) => {
                    const t = data.emailTemplates.find((x) => x.id === e.target.value);
                    if (t) setDraft(fillTemplate(t.body, conv.customerName, me.fullName));
                  }}
                >
                  <option value="">Insert template…</option>
                  {data.emailTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
              {mode !== "customer" && (
                <>
                  <Hint text={aiDisabled}>
                    <Button
                      variant="subtle"
                      size="xs"
                      icon={<Sparkles className="h-3.5 w-3.5" />}
                      disabled={Boolean(aiDisabled) || aiBusy !== null}
                      loading={aiBusy === "draft"}
                      onClick={aiDraft}
                    >
                      AI draft
                    </Button>
                  </Hint>
                  <Hint text={aiDisabled ?? (!draft.trim() ? "Write a draft first" : undefined)}>
                    <Button
                      variant="subtle"
                      size="xs"
                      icon={<Wand2 className="h-3.5 w-3.5" />}
                      disabled={Boolean(aiDisabled) || aiBusy !== null || !draft.trim()}
                      loading={aiBusy === "improve"}
                      onClick={aiImprove}
                    >
                      Improve
                    </Button>
                  </Hint>
                </>
              )}
            </div>
          </div>
          <Textarea
            aria-label={mode === "note" ? "Internal note" : mode === "customer" ? "Customer message" : "Reply"}
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={
              mode === "note"
                ? "Internal note — only visible to your team…"
                : mode === "customer"
                  ? `Paste the message ${conv.customerName} sent outside OneDesk…`
                  : `Reply to ${conv.customerName}…`
            }
            className={cn(mode === "note" && "border-amber-200 bg-amber-50/60")}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              {channelHint ?? (mode === "note" ? "Notes are never sent to the customer." : "Records an inbound message from the customer.")}{" "}
              <span className="hidden sm:inline">Ctrl+Enter to send.</span>
            </p>
            <Button
              icon={<Send className="h-3.5 w-3.5" />}
              loading={busy === "send"}
              disabled={!draft.trim() || busy !== null}
              onClick={() => void send()}
              variant={mode === "note" ? "secondary" : "primary"}
            >
              {mode === "note" ? "Add note" : mode === "customer" ? "Log message" : "Send reply"}
            </Button>
          </div>
        </div>
      </Card>

      <CustomerSidePanel conv={conv} />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete conversation?"
        message={
          <>
            This permanently deletes <strong>{conv.subject}</strong> and all of its messages. This cannot be undone.
          </>
        }
        loading={busy === "delete"}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const res = await act("delete", () => ws.run(() => deleteConversation(conv.id), { success: "Conversation deleted" }));
          if (res.ok) {
            setConfirmDelete(false);
            ws.openConversation(null);
          }
        }}
      />

      <CreateTicketFromConversation
        open={ticketOpen}
        onClose={() => setTicketOpen(false)}
        conv={conv}
        description={firstCustomerMessage}
      />
    </>
  );
}

function MessageBubble({ m, channel }: { m: ConversationMessage; channel: ChannelType }) {
  if (m.sender === "system") {
    return (
      <div className="text-center text-[11px] text-slate-500">
        {m.body} · {formatDateTime(m.createdAt)}
      </div>
    );
  }
  const fromCustomer = m.sender === "customer";
  const note = m.isInternalNote;
  return (
    <div className={cn("flex gap-2", fromCustomer ? "justify-start" : "justify-end")}>
      {fromCustomer && <Avatar name={m.senderName} size="sm" />}
      <div className={cn("max-w-[85%] sm:max-w-[75%]", !fromCustomer && "text-right")}>
        <div
          className={cn(
            "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-left text-sm leading-relaxed",
            note
              ? "border border-amber-200 bg-amber-50 text-amber-950"
              : fromCustomer
                ? "border border-slate-200 bg-white text-slate-800"
                : "bg-indigo-600 text-white"
          )}
        >
          {note && (
            <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">
              <Lock className="h-3 w-3" /> Internal note
            </div>
          )}
          {m.body}
        </div>
        <div className={cn("mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400", !fromCustomer && "justify-end")}>
          <span className="font-medium text-slate-500">{m.senderName}</span>
          <span>·</span>
          <span>{formatDateTime(m.createdAt)}</span>
          {!fromCustomer && !note && channel === "email" && m.deliveryStatus === "sent" && <Badge tone="emerald">Emailed</Badge>}
          {!fromCustomer && !note && channel === "email" && m.deliveryStatus === "failed" && (
            <Badge tone="rose">Email failed</Badge>
          )}
          {!fromCustomer && !note && channel === "email" && m.deliveryStatus === "not_configured" && (
            <Badge tone="amber">Not delivered – SMTP not configured</Badge>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ customer side panel

function CustomerSidePanel({ conv }: { conv: Conversation }) {
  const ws = useWorkspace();
  const { data } = ws;
  const customer = data.customers.find((c) => c.id === conv.customerId) ?? null;
  const tickets = useMemo(
    () =>
      data.tickets
        .filter((t) => t.customerId === conv.customerId)
        .sort((a, b) => Number(a.status === "Resolved") - Number(b.status === "Resolved") || b.createdAt.localeCompare(a.createdAt)),
    [data.tickets, conv.customerId]
  );
  const otherConversations = data.conversations.filter((c) => c.customerId === conv.customerId && c.id !== conv.id).length;

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  async function ask() {
    const q = question.trim();
    if (!q) return;
    setAsking(true);
    try {
      const res = await ws.run(() => aiAskKnowledgeBase(q));
      if (res.ok) setAnswer(res.data);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="hidden min-h-0 flex-col gap-4 overflow-y-auto xl:flex">
      <Card>
        <div className="p-4">
          {customer ? (
            <>
              <div className="flex items-center gap-3">
                <Avatar name={customer.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{customer.name}</p>
                  <p className="truncate text-xs text-slate-500">{customer.company}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                <Badge tone={customer.tier === "VIP" ? "violet" : customer.tier === "Enterprise" ? "indigo" : "slate"}>
                  {customer.tier}
                </Badge>
                <Badge
                  tone={customer.accountHealth === "Healthy" ? "emerald" : customer.accountHealth === "At Risk" ? "amber" : "rose"}
                >
                  {customer.accountHealth}
                </Badge>
              </div>
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="truncate">
                    <a className="text-indigo-600 hover:underline" href={`mailto:${customer.email}`}>
                      {customer.email}
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Phone</dt>
                  <dd className="truncate text-slate-800">{customer.phone || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="truncate text-slate-800">{customer.location || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Orders</dt>
                  <dd className="text-slate-800">{customer.orders.length}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Other conversations</dt>
                  <dd className="text-slate-800">{otherConversations}</dd>
                </div>
              </dl>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Hint text={!customer.phone ? "No phone number on file" : ws.activeCall ? "Finish the current call first" : undefined}>
                  <Button
                    size="xs"
                    variant="success"
                    className="w-full"
                    icon={<Phone className="h-3.5 w-3.5" />}
                    disabled={!customer.phone || Boolean(ws.activeCall)}
                    onClick={() => ws.startCall(customer, "outbound")}
                  >
                    Call
                  </Button>
                </Hint>
                <Button
                  size="xs"
                  variant="secondary"
                  icon={<UserRound className="h-3.5 w-3.5" />}
                  onClick={() => ws.openCustomer(customer.id)}
                >
                  Profile
                </Button>
              </div>
            </>
          ) : (
            <EmptyState
              title="Customer record not loaded"
              description="This customer is outside the loaded data window or was removed."
              className="py-4"
            />
          )}
        </div>
      </Card>

      <Card>
        <div className="border-b border-slate-100 px-4 py-3 text-xs font-bold text-slate-900">
          Tickets <span className="font-normal text-slate-500">({tickets.length})</span>
        </div>
        {tickets.length === 0 ? (
          <p className="px-4 py-4 text-xs text-slate-500">No tickets for this customer.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tickets.slice(0, 6).map((t) => {
              const sla = slaInfo(t, ws.now);
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => ws.openTicket(t.id)} className="w-full px-4 py-2.5 text-left hover:bg-slate-50">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      #{t.ticketNumber} {t.subject}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge tone={ticketStatusTone(t.status)}>{t.status}</Badge>
                      <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                      {sla.state !== "none" && sla.state !== "resolved" && <Badge tone={slaTone(sla.state)}>{sla.label}</Badge>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-3 text-xs font-bold text-slate-900">
          <BookOpen className="h-3.5 w-3.5 text-indigo-600" /> Ask the knowledge base
        </div>
        <div className="space-y-2 p-4">
          {!data.features.ai ? (
            <p className="text-xs text-slate-500">AI is not configured on the server (GEMINI_API_KEY missing).</p>
          ) : (
            <>
              <Textarea
                aria-label="Question for the knowledge base"
                rows={2}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. How do I verify identity before a password reset?"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void ask();
                  }
                }}
              />
              <Button size="xs" className="w-full" loading={asking} disabled={!question.trim()} onClick={() => void ask()}>
                Ask
              </Button>
              {answer && (
                <div className="whitespace-pre-wrap rounded-lg bg-indigo-50 p-3 text-xs leading-relaxed text-indigo-950">{answer}</div>
              )}
              <p className="text-[10px] text-slate-400">Answers are generated from your SOPs and error codes — verify before sharing.</p>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------ ticket from conversation

function CreateTicketFromConversation({
  open,
  onClose,
  conv,
  description,
}: {
  open: boolean;
  onClose: () => void;
  conv: Conversation;
  description: string;
}) {
  const ws = useWorkspace();
  const [form, setForm] = useState({ subject: "", description: "", category: "", priority: conv.priority as TicketPriority });
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Prefill each time the dialog opens (render-time sync, no effect needed).
  if (open && !wasOpen) {
    setWasOpen(true);
    setForm({
      subject: conv.subject,
      description: description || "",
      category: conv.category || "General",
      priority: conv.priority,
    });
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await ws.run(
        () =>
          createTicket({
            customerId: conv.customerId,
            subject: form.subject,
            description: form.description,
            category: form.category,
            priority: form.priority,
            assignedTo: conv.assignedTo,
          }),
        {}
      );
      if (res.ok) {
        ws.toast.success(`Ticket #${res.data.ticketNumber} created`);
        onClose();
        ws.openTicket(res.data.id);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create ticket from conversation"
      description={`For ${conv.customerName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="conv-ticket-form" loading={saving}>
            Create ticket
          </Button>
        </>
      }
    >
      <form id="conv-ticket-form" onSubmit={submit} className="space-y-3">
        <Field label="Subject" required>
          <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required minLength={3} maxLength={200} />
        </Field>
        <Field label="Description" hint="Prefilled from the customer's first message.">
          <Textarea rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={10000} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} maxLength={80} />
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="text-[11px] text-slate-500">
          Assigned to {agentName(ws.data.agents, conv.assignedTo, "nobody (unassigned)")}, same as the conversation.
        </p>
      </form>
    </Modal>
  );
}
