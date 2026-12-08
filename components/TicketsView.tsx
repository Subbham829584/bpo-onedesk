"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Clock,
  Columns3,
  Flag,
  LayoutList,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  StickyNote,
  Ticket as TicketIcon,
  Trash2,
  User,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { ExportButton } from "./ExportButton";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  Textarea,
  priorityTone,
  slaTone,
  ticketStatusTone,
  usePagination,
} from "./ui";
import { addTicketComment, createTicket, deleteTicket, getTicketEvents, updateTicket } from "@/app/actions/tickets";
import { createNote } from "@/app/actions/knowledge";
import { aiClassifyTicket } from "@/app/actions/ai";
import { agentName, cn, formatDateTime, formatRelative, humanMinutes, slaInfo } from "@/lib/format";
import { PRIORITIES, TICKET_STATUSES, type Ticket, type TicketEvent, type TicketPriority, type TicketStatus } from "@/lib/types";
import type { CsvColumn } from "@/lib/csv";

const COMMON_CATEGORIES = [
  "General",
  "Billing",
  "Technical",
  "Account Access",
  "Order & Delivery",
  "Refund",
  "Product Defect",
  "Complaint",
];

const PRIORITY_RANK: Record<TicketPriority, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

type StatusFilter = "active" | "all" | TicketStatus;
type SortKey = "sla" | "newest" | "priority";
type ViewMode = "list" | "board";

/** The Resolved column keeps the board fast by showing only the latest tickets. */
const BOARD_RESOLVED_CAP = 30;

// ---- List / Board preference, persisted in localStorage -----------------------------
// useSyncExternalStore keeps server and first client render identical ("list"),
// then switches to the saved choice without a hydration mismatch.
const VIEW_KEY = "onedesk.tickets.view";
const viewListeners = new Set<() => void>();
let memoryView: ViewMode = "list"; // used when localStorage is unavailable

function subscribeView(cb: () => void) {
  viewListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === VIEW_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    viewListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
function readView(): ViewMode {
  try {
    const s = window.localStorage.getItem(VIEW_KEY);
    if (s === "board" || s === "list") return s;
  } catch {
    /* storage blocked: fall back to memory */
  }
  return memoryView;
}
function writeView(v: ViewMode) {
  memoryView = v;
  try {
    window.localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* storage blocked: memory only */
  }
  viewListeners.forEach((l) => l());
}
function useViewMode() {
  const view = useSyncExternalStore(subscribeView, readView, () => "list" as ViewMode);
  return [view, writeView] as const;
}

export function TicketsView() {
  const ws = useWorkspace();
  const { data, me, now } = ws;

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [priority, setPriority] = useState<"all" | TicketPriority>("all");
  const [assignee, setAssignee] = useState<string>("all");
  const [escalatedOnly, setEscalatedOnly] = useState(false);
  const [atRiskOnly, setAtRiskOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("sla");
  const [creating, setCreating] = useState(false);
  const [view, setView] = useViewMode();

  // Every filter except status, already sorted. The board uses this directly
  // (its columns *are* the statuses); the list narrows it further by status.
  const base = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const list = data.tickets.filter((t) => {
      if (priority !== "all" && t.priority !== priority) return false;
      if (assignee === "mine" && t.assignedTo !== me.id) return false;
      if (assignee === "unassigned" && t.assignedTo) return false;
      if (assignee !== "all" && assignee !== "mine" && assignee !== "unassigned" && t.assignedTo !== assignee) return false;
      if (escalatedOnly && !t.escalated) return false;
      if (atRiskOnly) {
        const s = slaInfo(t, now).state;
        if (s !== "breached" && s !== "critical") return false;
      }
      if (q) {
        const hay = `${t.ticketNumber} ${t.subject} ${t.customerName} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
      if (sort === "priority") {
        const d = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        return d !== 0 ? d : b.createdAt.localeCompare(a.createdAt);
      }
      // SLA due soonest: open tickets with a due date first, then open without, then resolved.
      const rank = (t: Ticket) => (t.status === "Resolved" ? 2 : t.slaDueAt ? 0 : 1);
      const r = rank(a) - rank(b);
      if (r !== 0) return r;
      if (a.slaDueAt && b.slaDueAt) return a.slaDueAt.localeCompare(b.slaDueAt);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [data.tickets, query, priority, assignee, escalatedOnly, atRiskOnly, sort, me.id, now]);

  const filtered = useMemo(
    () =>
      base.filter((t) => {
        if (status === "active") return t.status !== "Resolved";
        if (status === "all") return true;
        return t.status === status;
      }),
    [base, status]
  );

  const exportRows = view === "board" ? base : filtered;
  const exportColumns = useMemo<CsvColumn<Ticket>[]>(
    () => [
      { header: "Ticket #", value: (t) => t.ticketNumber },
      { header: "Subject", value: (t) => t.subject },
      { header: "Customer", value: (t) => t.customerName },
      { header: "Category", value: (t) => t.category },
      { header: "Priority", value: (t) => t.priority },
      { header: "Status", value: (t) => t.status },
      { header: "Escalated", value: (t) => (t.escalated ? "Yes" : "No") },
      { header: "Assignee", value: (t) => agentName(data.agents, t.assignedTo, "Unassigned") },
      { header: "SLA due", value: (t) => (t.slaDueAt ? formatDateTime(t.slaDueAt) : "") },
      { header: "SLA state", value: (t) => slaInfo(t, now).label },
      { header: "Resolved at", value: (t) => (t.resolvedAt ? formatDateTime(t.resolvedAt) : "") },
      { header: "Created at", value: (t) => formatDateTime(t.createdAt) },
      { header: "Created by", value: (t) => (t.createdBy ? agentName(data.agents, t.createdBy, "") : "") },
    ],
    [data.agents, now]
  );

  const filterKey = `${query}|${status}|${priority}|${assignee}|${escalatedOnly}|${atRiskOnly}|${sort}`;
  const pager = usePagination(filtered, 15, filterKey);

  // The explicitly opened ticket wins (even if filtered out); otherwise the first match.
  // If it was deleted elsewhere we silently fall back.
  const selected =
    data.tickets.find((t) => t.id === ws.selectedTicketId) ?? filtered[0] ?? null;

  const openCount = data.tickets.filter((t) => t.status !== "Resolved").length;
  const breachedCount = data.tickets.filter((t) => slaInfo(t, now).state === "breached").length;
  const activeAgents = data.agents.filter((a) => a.isActive);

  return (
    <div>
      <PageHeader
        title="Tickets"
        subtitle={`${openCount} open · ${breachedCount} breaching SLA · ${data.tickets.length} total loaded`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Ticket view" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(
                [
                  { mode: "list", label: "List", icon: <LayoutList className="h-3.5 w-3.5" /> },
                  { mode: "board", label: "Board", icon: <Columns3 className="h-3.5 w-3.5" /> },
                ] as const
              ).map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  aria-pressed={view === m.mode}
                  onClick={() => setView(m.mode)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                    view === m.mode ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </div>
            <ExportButton filename="tickets" rows={exportRows} columns={exportColumns} />
            <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>
              Create ticket
            </Button>
          </div>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search #number, subject, customer…"
            className="min-w-[220px] flex-1"
          />
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className="w-auto"
            disabled={view === "board"}
            title={view === "board" ? "The board shows every status as a column" : undefined}
          >
            <option value="active">All unresolved</option>
            <option value="all">All statuses</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as "all" | TicketPriority)}
            className="w-auto"
          >
            <option value="all">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
          <Select aria-label="Assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-auto">
            <option value="all">All assignees</option>
            <option value="mine">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {data.agents
              .filter((a) => a.id !== me.id)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}
                  {a.isActive ? "" : " (inactive)"}
                </option>
              ))}
          </Select>
          <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="w-auto">
            <option value="sla">Sort: SLA due soonest</option>
            <option value="newest">Sort: Newest first</option>
            <option value="priority">Sort: Priority</option>
          </Select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={escalatedOnly} onChange={(e) => setEscalatedOnly(e.target.checked)} className="accent-indigo-600" />
            Escalated only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={atRiskOnly} onChange={(e) => setAtRiskOnly(e.target.checked)} className="accent-indigo-600" />
            SLA at risk
          </label>
        </div>
      </Card>

      {view === "board" ? (
        data.tickets.length === 0 ? (
          <Card>
            <EmptyState
              icon={<TicketIcon className="h-6 w-6" />}
              title="No tickets yet"
              description="Tickets you and your team create will appear here with live SLA tracking."
              action={
                <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>
                  Create the first ticket
                </Button>
              }
            />
          </Card>
        ) : base.length === 0 ? (
          <Card>
            <EmptyState
              icon={<TicketIcon className="h-6 w-6" />}
              title="No tickets match these filters"
              description="Try clearing the search or widening the priority / assignee filters."
            />
          </Card>
        ) : (
          <TicketBoard
            tickets={base}
            onOpen={(id) => {
              ws.openTicket(id);
              setView("list");
            }}
          />
        )
      ) : (
      <div className="grid gap-4 lg:grid-cols-[minmax(300px,420px)_1fr]">
        <Card className="flex flex-col overflow-hidden">
          {data.tickets.length === 0 ? (
            <EmptyState
              icon={<TicketIcon className="h-6 w-6" />}
              title="No tickets yet"
              description="Tickets you and your team create will appear here with live SLA tracking."
              action={
                <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreating(true)}>
                  Create the first ticket
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<TicketIcon className="h-6 w-6" />}
              title="No tickets match these filters"
              description="Try clearing the search or widening the status / assignee filters."
            />
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {pager.pageItems.map((t) => (
                  <TicketRow
                    key={t.id}
                    ticket={t}
                    active={selected?.id === t.id}
                    assigneeName={agentName(data.agents, t.assignedTo)}
                    now={now}
                    onSelect={() => ws.openTicket(t.id)}
                  />
                ))}
              </ul>
              <Pagination
                className="mt-auto border-t border-slate-100 px-4 py-2.5"
                page={pager.page}
                pageCount={pager.pageCount}
                total={pager.total}
                pageSize={pager.pageSize}
                onChange={pager.setPage}
              />
            </>
          )}
        </Card>

        <div className="min-w-0">
          {selected ? (
            <TicketDetail key={selected.id} ticket={selected} />
          ) : (
            <Card>
              <EmptyState
                icon={<TicketIcon className="h-6 w-6" />}
                title="Select a ticket"
                description="Choose a ticket from the list to see its details, SLA and activity."
              />
            </Card>
          )}
        </div>
      </div>
      )}

      <CreateTicketModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          ws.openTicket(id);
        }}
        agents={activeAgents}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Board

function TicketBoard({ tickets, onOpen }: { tickets: Ticket[]; onOpen: (id: string) => void }) {
  const ws = useWorkspace();
  const { data, now } = ws;
  const [dragId, setDragId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<TicketStatus | null>(null);
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set());

  const columns = useMemo(
    () =>
      TICKET_STATUSES.map((status) => {
        const all = tickets.filter((t) => t.status === status);
        if (status !== "Resolved") return { status, total: all.length, shown: all, hidden: 0 };
        // Most recently resolved first; capped so the board stays fast.
        const recent = [...all].sort((a, b) => (b.resolvedAt ?? b.updatedAt).localeCompare(a.resolvedAt ?? a.updatedAt));
        return { status, total: all.length, shown: recent.slice(0, BOARD_RESOLVED_CAP), hidden: Math.max(0, all.length - BOARD_RESOLVED_CAP) };
      }),
    [tickets]
  );

  const move = async (ticket: Ticket, to: TicketStatus) => {
    if (ticket.status === to || moving.has(ticket.id)) return;
    setMoving((prev) => new Set(prev).add(ticket.id));
    await ws.run(() => updateTicket(ticket.id, { status: to }), { success: `#${ticket.ticketNumber} moved to ${to}.` });
    setMoving((prev) => {
      const next = new Set(prev);
      next.delete(ticket.id);
      return next;
    });
  };

  const clearDrag = () => {
    setDragId(null);
    setOverColumn(null);
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-2" role="group" aria-label="Ticket board">
      {columns.map((col) => {
        const isOver = overColumn === col.status && dragId !== null;
        return (
          <section
            key={col.status}
            aria-label={`${col.status} tickets`}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (overColumn !== col.status) setOverColumn(col.status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverColumn(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain") || dragId;
              clearDrag();
              const ticket = id ? data.tickets.find((t) => t.id === id) : undefined;
              if (ticket) void move(ticket, col.status);
            }}
            className={cn(
              "flex min-w-[260px] flex-1 flex-col rounded-2xl border bg-slate-50/70 transition",
              isOver ? "border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-300" : "border-slate-200"
            )}
          >
            <header className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2.5">
              <Badge tone={ticketStatusTone(col.status)}>{col.status}</Badge>
              <span className="text-xs font-semibold tabular-nums text-slate-500" aria-label={`${col.total} tickets`}>
                {col.total}
              </span>
            </header>
            <div className="max-h-[calc(100vh-20rem)] min-h-[120px] space-y-2 overflow-y-auto p-2">
              {col.shown.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-slate-400">No tickets</p>
              ) : (
                col.shown.map((t) => (
                  <BoardCard
                    key={t.id}
                    ticket={t}
                    now={now}
                    assigneeName={t.assignedTo ? agentName(data.agents, t.assignedTo) : null}
                    dragging={dragId === t.id}
                    pending={moving.has(t.id)}
                    onOpen={() => onOpen(t.id)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", t.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragId(t.id);
                    }}
                    onDragEnd={clearDrag}
                    onMove={(to) => void move(t, to)}
                  />
                ))
              )}
              {col.hidden > 0 && (
                <p className="px-2 py-2 text-center text-[11px] text-slate-500">
                  +{col.hidden} more — use List view
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function BoardCard({
  ticket: t,
  now,
  assigneeName,
  dragging,
  pending,
  onOpen,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  ticket: Ticket;
  now: number;
  assigneeName: string | null;
  dragging: boolean;
  pending: boolean;
  onOpen: () => void;
  onDragStart: (e: React.DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onMove: (to: TicketStatus) => void;
}) {
  const sla = slaInfo(t, now);
  return (
    <article
      draggable={!pending}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      aria-busy={pending}
      className={cn(
        "rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm transition",
        !pending && "cursor-grab hover:border-indigo-300 hover:shadow active:cursor-grabbing",
        dragging && "opacity-40",
        pending && "animate-pulse opacity-60"
      )}
    >
      <button type="button" onClick={onOpen} className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-slate-500">#{t.ticketNumber}</span>
          <Badge tone={slaTone(sla.state)}>
            <Clock className="h-3 w-3" />
            {sla.label}
          </Badge>
        </div>
        <p className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">{t.subject}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
          {t.escalated && (
            <Badge tone="rose">
              <Flag className="h-3 w-3" />
              Escalated
            </Badge>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate">{t.customerName}</span>
          {assigneeName ? (
            <span title={`Assigned to ${assigneeName}`} className="shrink-0">
              <Avatar name={assigneeName} size="sm" />
            </span>
          ) : (
            <span className="shrink-0 italic text-slate-400">Unassigned</span>
          )}
        </div>
      </button>
      <select
        aria-label={`Move ticket #${t.ticketNumber} to status`}
        value={t.status}
        disabled={pending}
        onChange={(e) => onMove(e.target.value as TicketStatus)}
        onClick={(e) => e.stopPropagation()}
        className="mt-2 w-full rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
      >
        {TICKET_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s === t.status ? `Status: ${s}` : `Move to ${s}`}
          </option>
        ))}
      </select>
    </article>
  );
}

// ------------------------------------------------------------------ Row

function TicketRow({
  ticket: t,
  active,
  assigneeName,
  now,
  onSelect,
}: {
  ticket: Ticket;
  active: boolean;
  assigneeName: string;
  now: number;
  onSelect: () => void;
}) {
  const sla = slaInfo(t, now);
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cn(
          "block w-full px-4 py-3 text-left transition hover:bg-slate-50",
          active && "bg-indigo-50/70 hover:bg-indigo-50"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-slate-500">#{t.ticketNumber}</span>
          <Badge tone={slaTone(sla.state)}>
            <Clock className="h-3 w-3" />
            {sla.label}
          </Badge>
        </div>
        <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900">{t.subject}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
          <Badge tone={ticketStatusTone(t.status)}>{t.status}</Badge>
          {t.escalated && (
            <Badge tone="rose">
              <Flag className="h-3 w-3" />
              Escalated
            </Badge>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate">{t.customerName}</span>
          <span className="flex shrink-0 items-center gap-1">
            <User className="h-3 w-3" />
            {assigneeName}
          </span>
        </div>
      </button>
    </li>
  );
}

// ------------------------------------------------------------------ Detail

function TicketDetail({ ticket }: { ticket: Ticket }) {
  const ws = useWorkspace();
  const { data, me, now, isTeamLead } = ws;
  const sla = slaInfo(ticket, now);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ subject: ticket.subject, description: ticket.description, category: ticket.category });
  const [saving, setSaving] = useState(false);
  const [pendingField, setPendingField] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const customer = data.customers.find((c) => c.id === ticket.customerId);
  const assignable = data.agents.filter((a) => a.isActive || a.id === ticket.assignedTo);
  const categories = useMemo(
    () => Array.from(new Set([...COMMON_CATEGORIES, ...data.tickets.map((t) => t.category)])).sort(),
    [data.tickets]
  );

  async function patch(field: string, input: Parameters<typeof updateTicket>[1], success?: string) {
    setPendingField(field);
    await ws.run(() => updateTicket(ticket.id, input), { success });
    setPendingField(null);
  }

  async function saveEdits() {
    setSaving(true);
    const res = await ws.run(
      () =>
        updateTicket(ticket.id, {
          subject: draft.subject,
          description: draft.description,
          category: draft.category || "General",
        }),
      { success: "Ticket updated" }
    );
    setSaving(false);
    if (res.ok) setEditing(false);
  }

  async function remove() {
    setDeleting(true);
    const res = await ws.run(() => deleteTicket(ticket.id), { success: `Ticket #${ticket.ticketNumber} deleted` });
    setDeleting(false);
    if (res.ok) {
      setConfirmDelete(false);
      ws.openTicket(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-500">#{ticket.ticketNumber}</span>
              <Badge tone={priorityTone(ticket.priority)}>{ticket.priority}</Badge>
              <Badge tone={ticketStatusTone(ticket.status)}>{ticket.status}</Badge>
              {ticket.escalated && (
                <Badge tone="rose">
                  <Flag className="h-3 w-3" /> Escalated
                </Badge>
              )}
            </div>
            {!editing && <h2 className="mt-1.5 text-lg font-bold text-slate-900">{ticket.subject}</h2>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!editing && (
              <Button
                variant="secondary"
                icon={<Pencil className="h-3.5 w-3.5" />}
                onClick={() => {
                  setDraft({ subject: ticket.subject, description: ticket.description, category: ticket.category });
                  setEditing(true);
                }}
              >
                Edit
              </Button>
            )}
            <Button
              variant={ticket.escalated ? "secondary" : "subtle"}
              icon={<Flag className="h-3.5 w-3.5" />}
              loading={pendingField === "escalated"}
              onClick={() =>
                patch("escalated", { escalated: !ticket.escalated }, ticket.escalated ? "Escalation removed" : "Ticket escalated")
              }
            >
              {ticket.escalated ? "De-escalate" : "Escalate"}
            </Button>
            {isTeamLead && (
              <Button variant="ghost" className="text-rose-600 hover:bg-rose-50" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-5 p-5 xl:grid-cols-[1fr_260px]">
          <div className="min-w-0 space-y-4">
            {editing ? (
              <div className="space-y-3">
                <Field label="Subject" required>
                  <Input value={draft.subject} onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))} maxLength={200} />
                </Field>
                <Field label="Category">
                  <Input
                    list="ticket-category-options"
                    value={draft.category}
                    onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                    maxLength={80}
                  />
                </Field>
                <Field label="Description">
                  <Textarea
                    rows={6}
                    value={draft.description}
                    onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                    maxLength={10000}
                  />
                </Field>
                <datalist id="ticket-category-options">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setEditing(false)} disabled={saving}>
                    Cancel
                  </Button>
                  <Button onClick={saveEdits} loading={saving} disabled={draft.subject.trim().length < 3}>
                    Save changes
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Description · <span className="normal-case tracking-normal">{ticket.category}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{ticket.description}</p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Status">
                <Select
                  value={ticket.status}
                  disabled={pendingField !== null}
                  onChange={(e) => patch("status", { status: e.target.value as TicketStatus }, `Status set to ${e.target.value}`)}
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority" hint="Changing priority recalculates the SLA.">
                <Select
                  value={ticket.priority}
                  disabled={pendingField !== null}
                  onChange={(e) => patch("priority", { priority: e.target.value as TicketPriority }, `Priority set to ${e.target.value}`)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Assignee">
                <Select
                  value={ticket.assignedTo ?? ""}
                  disabled={pendingField !== null}
                  onChange={(e) =>
                    patch(
                      "assignee",
                      { assignedTo: e.target.value || null },
                      e.target.value ? `Assigned to ${agentName(data.agents, e.target.value)}` : "Ticket unassigned"
                    )
                  }
                >
                  <option value="">Unassigned</option>
                  {assignable.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName}
                      {a.id === me.id ? " (me)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>

          <aside className="space-y-3">
            <div
              className={cn(
                "rounded-xl border p-3.5",
                sla.state === "breached" || sla.state === "critical"
                  ? "border-rose-200 bg-rose-50"
                  : sla.state === "warning"
                    ? "border-amber-200 bg-amber-50"
                    : sla.state === "resolved"
                      ? "border-emerald-200 bg-emerald-50"
                      : "border-slate-200 bg-slate-50"
              )}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <Clock className="h-3.5 w-3.5" /> SLA
              </div>
              <div className="mt-1 text-base font-bold text-slate-900">{sla.label}</div>
              <dl className="mt-2 space-y-1 text-xs text-slate-600">
                <div className="flex justify-between gap-2">
                  <dt>Due</dt>
                  <dd className="font-medium text-slate-800">{formatDateTime(ticket.slaDueAt)}</dd>
                </div>
                {ticket.status === "Resolved" && (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt>Resolved</dt>
                      <dd className="font-medium text-slate-800">{formatDateTime(ticket.resolvedAt)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>Resolved by</dt>
                      <dd className="font-medium text-slate-800">{agentName(data.agents, ticket.resolvedBy, "—")}</dd>
                    </div>
                    {sla.met !== null && (
                      <div className="flex justify-between gap-2">
                        <dt>Outcome</dt>
                        <dd className={cn("font-semibold", sla.met ? "text-emerald-700" : "text-rose-700")}>
                          {sla.met ? "Met SLA" : "Missed SLA"}
                        </dd>
                      </div>
                    )}
                  </>
                )}
                {sla.state !== "resolved" && sla.minutesLeft !== null && sla.minutesLeft >= 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Time left</dt>
                    <dd className="font-medium text-slate-800">{humanMinutes(sla.minutesLeft)}</dd>
                  </div>
                )}
              </dl>
            </div>

            <dl className="space-y-2 rounded-xl border border-slate-200 p-3.5 text-xs">
              <div>
                <dt className="text-slate-500">Customer</dt>
                <dd>
                  {customer ? (
                    <button
                      type="button"
                      className="font-semibold text-indigo-700 hover:underline"
                      onClick={() => {
                        ws.openCustomer(customer.id);
                        ws.navigate("customers");
                      }}
                    >
                      {customer.name}
                    </button>
                  ) : (
                    <span className="font-semibold text-slate-800">{ticket.customerName}</span>
                  )}
                  {customer && <div className="text-slate-500">{customer.email}</div>}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Created</dt>
                <dd className="font-medium text-slate-800">
                  {formatDateTime(ticket.createdAt)} by {agentName(data.agents, ticket.createdBy, "System")}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last updated</dt>
                <dd className="font-medium text-slate-800">{formatRelative(ticket.updatedAt, now)}</dd>
              </div>
            </dl>
          </aside>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <TicketActivity ticketId={ticket.id} />
        <LinkedNotes ticket={ticket} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ticket #${ticket.ticketNumber}?`}
        message="This permanently removes the ticket and its activity history. This cannot be undone."
        loading={deleting}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

// ------------------------------------------------------------------ Activity timeline

function TicketActivity({ ticketId }: { ticketId: string }) {
  const ws = useWorkspace();
  const loadedAt = ws.data.loadedAt;
  const [state, setState] = useState<{ ticketId: string; events: TicketEvent[]; error: string | null } | null>(null);
  const [nonce, setNonce] = useState(0);
  const [comment, setComment] = useState("");
  const [posting, setPosting] = useState(false);

  // Fetch on selection, whenever the workspace snapshot refreshes (realtime / other
  // agents' changes), and after posting a comment.
  useEffect(() => {
    let cancelled = false;
    getTicketEvents(ticketId)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setState({ ticketId, events: res.data, error: null });
        else setState((prev) => ({ ticketId, events: prev?.ticketId === ticketId ? prev.events : [], error: res.error }));
      })
      .catch(() => {
        if (!cancelled) setState((prev) => ({ ticketId, events: prev?.ticketId === ticketId ? prev.events : [], error: "Could not load activity." }));
      });
    return () => {
      cancelled = true;
    };
  }, [ticketId, loadedAt, nonce]);

  const loading = !state || state.ticketId !== ticketId;

  async function post() {
    setPosting(true);
    const res = await ws.run(() => addTicketComment(ticketId, comment), { success: "Comment added" });
    setPosting(false);
    if (res.ok) {
      setComment("");
      setNonce((n) => n + 1);
    }
  }

  return (
    <Card className="flex flex-col">
      <CardHeader title="Activity" subtitle="Status changes and team comments" icon={<MessageSquare className="h-4 w-4" />} />
      <div className="max-h-[420px] flex-1 overflow-y-auto px-5 py-4">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-5/6" />
            <Skeleton className="h-10 w-4/6" />
          </div>
        ) : state.error && state.events.length === 0 ? (
          <Notice tone="rose" title="Could not load activity">
            {state.error}
          </Notice>
        ) : state.events.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No activity recorded yet.</p>
        ) : (
          <ol className="space-y-3">
            {state.events.map((e) =>
              e.kind === "comment" ? (
                <li key={e.id} className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-indigo-800">{e.actor}</span>
                    <time className="text-slate-500" dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>
                      {formatRelative(e.createdAt, ws.now)}
                    </time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{e.action}</p>
                </li>
              ) : (
                <li key={e.id} className="flex gap-2.5 text-xs">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-300" aria-hidden />
                  <div className="min-w-0">
                    <span className="text-slate-700">{e.action}</span>
                    <div className="text-[11px] text-slate-500">
                      {e.actor} · {formatDateTime(e.createdAt)}
                    </div>
                  </div>
                </li>
              )
            )}
          </ol>
        )}
      </div>
      <div className="border-t border-slate-100 p-4">
        <label htmlFor={`comment-${ticketId}`} className="sr-only">
          Add a comment
        </label>
        <Textarea
          id={`comment-${ticketId}`}
          rows={2}
          placeholder="Add an internal comment for the team…"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && comment.trim()) {
              e.preventDefault();
              void post();
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Ctrl + Enter to post</span>
          <Button size="sm" onClick={post} loading={posting} disabled={!comment.trim()}>
            Post comment
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ Linked notes

function LinkedNotes({ ticket }: { ticket: Ticket }) {
  const ws = useWorkspace();
  const notes = ws.data.notes
    .filter((n) => n.ticketId === ticket.id)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<"handover" | "customer">("handover");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const res = await ws.run(
      () => createNote({ type, title, content, ticketId: ticket.id, customerId: ticket.customerId }),
      { success: "Note added to ticket" }
    );
    setSaving(false);
    if (res.ok) {
      setTitle("");
      setContent("");
      setAdding(false);
    }
  }

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Linked notes"
        subtitle="Handover and customer notes attached to this ticket"
        icon={<StickyNote className="h-4 w-4" />}
        actions={
          !adding && (
            <Button size="xs" variant="subtle" icon={<Plus className="h-3 w-3" />} onClick={() => setAdding(true)}>
              Add note
            </Button>
          )
        }
      />
      <div className="max-h-[420px] flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {adding && (
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="grid gap-2.5 sm:grid-cols-[150px_1fr]">
              <Field label="Type">
                <Select value={type} onChange={(e) => setType(e.target.value as "handover" | "customer")}>
                  <option value="handover">Shift handover</option>
                  <option value="customer">Customer note</option>
                </Select>
              </Field>
              <Field label="Title" required>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
              </Field>
            </div>
            <Field label="Note" required>
              <Textarea rows={3} value={content} onChange={(e) => setContent(e.target.value)} maxLength={20000} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAdding(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={save} loading={saving} disabled={!title.trim() || !content.trim()}>
                Save note
              </Button>
            </div>
          </div>
        )}
        {notes.length === 0 && !adding ? (
          <p className="py-6 text-center text-xs text-slate-500">No notes linked to this ticket.</p>
        ) : (
          notes.map((n) => (
            <div key={n.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-slate-900">{n.title}</span>
                <Badge tone={n.type === "handover" ? "amber" : n.type === "customer" ? "sky" : "slate"}>
                  {n.type === "handover" ? "Handover" : n.type === "customer" ? "Customer" : n.type === "personal" ? "Private" : "Process"}
                </Badge>
              </div>
              <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-xs text-slate-600">{n.content}</p>
              <div className="mt-1.5 text-[11px] text-slate-400">
                {n.author} · {formatRelative(n.createdAt, ws.now)}
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ Create modal

function CreateTicketModal({
  open,
  onClose,
  onCreated,
  agents,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  agents: { id: string; fullName: string }[];
}) {
  const ws = useWorkspace();
  const { data, me } = ws;
  const blank = { customerId: "", subject: "", description: "", category: "General", priority: "Medium" as TicketPriority, assignedTo: me.id };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  // Reset the form each time the modal opens (render-time sync, no effect needed).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setForm(blank);
  }

  const categories = useMemo(
    () => Array.from(new Set([...COMMON_CATEGORIES, ...data.tickets.map((t) => t.category)])).sort(),
    [data.tickets]
  );
  const customers = useMemo(() => [...data.customers].sort((a, b) => a.name.localeCompare(b.name)), [data.customers]);

  async function classify() {
    setClassifying(true);
    const res = await ws.run(() => aiClassifyTicket(form.subject, form.description));
    setClassifying(false);
    if (res.ok) {
      setForm((f) => ({ ...f, category: res.data.category, priority: res.data.priority }));
      ws.toast.info(`AI suggests ${res.data.priority} priority · ${res.data.category}`);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await ws.run(
      () =>
        createTicket({
          customerId: form.customerId,
          subject: form.subject,
          description: form.description,
          category: form.category || "General",
          priority: form.priority,
          assignedTo: form.assignedTo || null,
        }),
      {}
    );
    setSaving(false);
    if (res.ok) {
      ws.toast.success(`Ticket #${res.data.ticketNumber} created`);
      onCreated(res.data.id);
    }
  }

  const valid = form.customerId && form.subject.trim().length >= 3;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create ticket"
      description="The SLA due time is set automatically from the priority."
      size="lg"
      footer={
        customers.length > 0 && (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="create-ticket-form" loading={saving} disabled={!valid}>
              Create ticket
            </Button>
          </>
        )
      }
    >
      {customers.length === 0 ? (
        <EmptyState
          icon={<User className="h-6 w-6" />}
          title="Add a customer first"
          description="Every ticket belongs to a customer. Create one in the Customers tab, then come back."
          action={
            <Button
              onClick={() => {
                onClose();
                ws.navigate("customers");
              }}
            >
              Go to Customers
            </Button>
          }
        />
      ) : (
        <form id="create-ticket-form" onSubmit={submit} className="space-y-3">
          <Field label="Customer" required>
            <Select value={form.customerId} onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))} required>
              <option value="">Select a customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Subject" required>
            <Input
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              maxLength={200}
              placeholder="Short summary of the issue"
              required
            />
          </Field>
          <Field label="Description">
            <Textarea
              rows={5}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              maxLength={10000}
              placeholder="Steps to reproduce, impact, what the customer has tried…"
            />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 px-3 py-2">
            <span className="text-xs text-slate-600">
              {ws.data.features.ai
                ? "Let AI suggest a category and priority from the subject and description."
                : "AI classification is unavailable — GEMINI_API_KEY is not configured on the server."}
            </span>
            <Button
              size="xs"
              variant="subtle"
              icon={<Sparkles className="h-3 w-3" />}
              onClick={classify}
              loading={classifying}
              disabled={!ws.data.features.ai || form.subject.trim().length < 3}
            >
              AI classify
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Category">
              <Input
                list="new-ticket-categories"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                maxLength={80}
              />
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as TicketPriority }))}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assign to">
              <Select value={form.assignedTo} onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}>
                <option value="">Unassigned</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName}
                    {a.id === me.id ? " (me)" : ""}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {form.priority === "Critical" && (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700">
              <AlertTriangle className="h-3.5 w-3.5" /> Critical tickets are escalated automatically.
            </p>
          )}
          <datalist id="new-ticket-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </form>
      )}
    </Modal>
  );
}
