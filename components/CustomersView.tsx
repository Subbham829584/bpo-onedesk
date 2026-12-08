"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Mail,
  MapPin,
  MessageSquarePlus,
  Package,
  Pencil,
  Phone,
  Plus,
  StickyNote,
  Ticket as TicketIcon,
  Trash2,
  Users,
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
  Pagination,
  SearchInput,
  Select,
  Tabs,
  Textarea,
  priorityTone,
  slaTone,
  ticketStatusTone,
  usePagination,
} from "@/components/ui";
import {
  createCustomer,
  createOrder,
  deleteCustomer,
  deleteOrder,
  updateCustomer,
  updateOrder,
} from "@/app/actions/customers";
import { createTicket } from "@/app/actions/tickets";
import { createNote } from "@/app/actions/knowledge";
import {
  ACCOUNT_HEALTH,
  CUSTOMER_TIERS,
  ORDER_STATUSES,
  PRIORITIES,
  type AccountHealth,
  type Customer,
  type CustomerOrder,
  type CustomerTier,
  type OrderStatus,
  type TicketPriority,
} from "@/lib/types";
import { agentName, cn, formatDate, formatDateTime, formatDuration, formatRelative, slaInfo, splitTags } from "@/lib/format";
import type { CsvColumn } from "@/lib/csv";
import { ExportButton } from "./ExportButton";

const tierTone = (t: CustomerTier) => (t === "VIP" ? "violet" : t === "Enterprise" ? "indigo" : "slate") as "violet" | "indigo" | "slate";
const healthTone = (h: AccountHealth) => (h === "Healthy" ? "emerald" : h === "At Risk" ? "amber" : "rose") as "emerald" | "amber" | "rose";
const orderTone = (s: OrderStatus) =>
  (s === "Fulfilled" ? "emerald" : s === "In Transit" ? "sky" : s === "Refunded" ? "rose" : "amber") as "emerald" | "sky" | "rose" | "amber";

// ------------------------------------------------------------------ view

export function CustomersView() {
  const ws = useWorkspace();
  const { data, isTeamLead } = ws;

  const [search, setSearch] = useState("");
  const [tier, setTier] = useState<"all" | CustomerTier>("all");
  const [health, setHealth] = useState<"all" | AccountHealth>("all");
  const [sort, setSort] = useState<"name" | "newest" | "oldest">("name");

  const [form, setForm] = useState<{ open: boolean; customer: Customer | null }>({ open: false, customer: null });
  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.customers.filter((c) => {
      if (tier !== "all" && c.tier !== tier) return false;
      if (health !== "all" && c.accountHealth !== health) return false;
      if (q && !`${c.name} ${c.email} ${c.phone} ${c.company} ${c.tags.join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "newest"
          ? b.createdAt.localeCompare(a.createdAt)
          : a.createdAt.localeCompare(b.createdAt)
    );
  }, [data.customers, search, tier, health, sort]);

  const pager = usePagination(filtered, 20, `${search}|${tier}|${health}|${sort}`);

  const exportColumns = useMemo<CsvColumn<Customer>[]>(() => {
    const openByCustomer = new Map<string, number>();
    for (const t of data.tickets) {
      if (t.status !== "Resolved") openByCustomer.set(t.customerId, (openByCustomer.get(t.customerId) ?? 0) + 1);
    }
    return [
      { header: "Name", value: (c) => c.name },
      { header: "Email", value: (c) => c.email },
      { header: "Phone", value: (c) => c.phone },
      { header: "Company", value: (c) => c.company },
      { header: "Tier", value: (c) => c.tier },
      { header: "Account health", value: (c) => c.accountHealth },
      { header: "Location", value: (c) => c.location },
      { header: "Tags", value: (c) => c.tags.join("; ") },
      { header: "Joined", value: (c) => c.joinedAt || c.createdAt },
      { header: "Open tickets", value: (c) => openByCustomer.get(c.id) ?? 0 },
      { header: "Total orders", value: (c) => c.orders.length },
    ];
  }, [data.tickets]);

  const explicit = ws.selectedCustomerId ? data.customers.find((c) => c.id === ws.selectedCustomerId) ?? null : null;
  const selected = explicit ?? filtered[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Customers</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {data.customers.length} customer{data.customers.length === 1 ? "" : "s"} ·{" "}
            {data.customers.filter((c) => c.accountHealth !== "Healthy").length} need attention
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton filename="customers" rows={filtered} columns={exportColumns} />
          <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setForm({ open: true, customer: null })}>
            Add customer
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* ---------------- directory ---------------- */}
        <Card className={cn("flex min-h-0 flex-col overflow-hidden lg:max-h-[calc(100vh-11rem)]", explicit && "hidden lg:flex")}>
          <div className="space-y-2 border-b border-slate-100 p-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, email, phone, company…" />
            <div className="grid grid-cols-3 gap-2">
              <Select aria-label="Filter by tier" value={tier} onChange={(e) => setTier(e.target.value as typeof tier)}>
                <option value="all">All tiers</option>
                {CUSTOMER_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Select aria-label="Filter by account health" value={health} onChange={(e) => setHealth(e.target.value as typeof health)}>
                <option value="all">Any health</option>
                {ACCOUNT_HEALTH.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </Select>
              <Select aria-label="Sort customers" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="name">Name A–Z</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
              </Select>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {pager.pageItems.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title={data.customers.length === 0 ? "No customers yet" : "No customers match"}
                description={data.customers.length === 0 ? "Add your first customer to start tracking conversations, tickets and orders." : "Try a different search or filter."}
                action={
                  data.customers.length === 0 ? (
                    <Button size="sm" onClick={() => setForm({ open: true, customer: null })}>
                      Add customer
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {pager.pageItems.map((c) => {
                  const active = selected?.id === c.id;
                  const openTickets = data.tickets.filter((t) => t.customerId === c.id && t.status !== "Resolved").length;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => ws.openCustomer(c.id)}
                        aria-current={active ? "true" : undefined}
                        className={cn("flex w-full items-center gap-3 px-3.5 py-3 text-left transition", active ? "bg-indigo-50/70" : "hover:bg-slate-50")}
                      >
                        <Avatar name={c.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-slate-900">{c.name}</span>
                            {c.tier !== "Standard" && <Badge tone={tierTone(c.tier)}>{c.tier}</Badge>}
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {c.company} · {c.email}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {c.accountHealth !== "Healthy" && <Badge tone={healthTone(c.accountHealth)}>{c.accountHealth}</Badge>}
                          {openTickets > 0 && <span className="text-[10px] font-medium text-slate-500">{openTickets} open ticket{openTickets === 1 ? "" : "s"}</span>}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="border-t border-slate-100 px-3 py-2">
            <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
          </div>
        </Card>

        {/* ---------------- 360 ---------------- */}
        {selected ? (
          <CustomerDetail
            key={selected.id}
            customer={selected}
            showBack={Boolean(explicit)}
            hiddenOnMobile={!explicit}
            onBack={() => ws.openCustomer(null)}
            onEdit={() => setForm({ open: true, customer: selected })}
            onDelete={isTeamLead ? () => setDeleting(selected) : undefined}
          />
        ) : (
          <Card className="hidden items-center justify-center lg:flex">
            <EmptyState icon={<Users className="h-5 w-5" />} title="No customer selected" description="Choose a customer to see their 360° view." />
          </Card>
        )}
      </div>

      <CustomerFormModal open={form.open} customer={form.customer} onClose={() => setForm({ open: false, customer: null })} />

      <ConfirmDialog
        open={deleting !== null}
        title="Delete customer?"
        message={
          deleting && (
            <>
              <strong>{deleting.name}</strong> will be permanently deleted together with their orders, tickets, conversations, calls
              and linked records. This cannot be undone.
            </>
          )
        }
        confirmLabel="Delete customer"
        loading={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteBusy(true);
          try {
            const res = await ws.run(() => deleteCustomer(deleting.id), { success: `${deleting.name} deleted` });
            if (res.ok) {
              setDeleting(null);
              ws.openCustomer(null);
            }
          } finally {
            setDeleteBusy(false);
          }
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------------ 360 detail

type DetailTab = "tickets" | "conversations" | "calls" | "orders" | "notes";

function CustomerDetail({
  customer,
  showBack,
  hiddenOnMobile,
  onBack,
  onEdit,
  onDelete,
}: {
  customer: Customer;
  showBack: boolean;
  hiddenOnMobile: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  const ws = useWorkspace();
  const { data, isTeamLead } = ws;
  const [tab, setTab] = useState<DetailTab>("tickets");
  const [ticketOpen, setTicketOpen] = useState(false);
  const [orderModal, setOrderModal] = useState<{ open: boolean; order: CustomerOrder | null }>({ open: false, order: null });
  const [deletingOrder, setDeletingOrder] = useState<CustomerOrder | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);

  const tickets = useMemo(
    () =>
      data.tickets
        .filter((t) => t.customerId === customer.id)
        .sort((a, b) => Number(a.status === "Resolved") - Number(b.status === "Resolved") || b.createdAt.localeCompare(a.createdAt)),
    [data.tickets, customer.id]
  );
  const conversations = useMemo(
    () => data.conversations.filter((c) => c.customerId === customer.id).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)),
    [data.conversations, customer.id]
  );
  const calls = useMemo(
    () => data.calls.filter((c) => c.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.calls, customer.id]
  );
  const orders = useMemo(() => [...customer.orders].sort((a, b) => b.orderDate.localeCompare(a.orderDate)), [customer.orders]);
  const notes = useMemo(
    () => data.notes.filter((n) => n.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.notes, customer.id]
  );

  const openTickets = tickets.filter((t) => t.status !== "Resolved").length;
  const callBlocked = !customer.phone ? "No phone number on file" : ws.activeCall ? "Finish the current call first" : undefined;

  return (
    <Card className={cn("min-w-0 overflow-hidden", hiddenOnMobile && "hidden lg:block")}>
      {/* header */}
      <div className="border-b border-slate-100 p-5">
        <div className="flex flex-wrap items-start gap-4">
          {showBack && (
            <IconButton label="Back to directory" className="lg:hidden" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
            </IconButton>
          )}
          <Avatar name={customer.name} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{customer.name}</h2>
              <Badge tone={tierTone(customer.tier)}>{customer.tier}</Badge>
              <Badge tone={healthTone(customer.accountHealth)}>{customer.accountHealth}</Badge>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-400" /> {customer.company}
              </span>
              <a href={`mailto:${customer.email}`} className="inline-flex items-center gap-1 text-indigo-600 hover:underline">
                <Mail className="h-3.5 w-3.5" /> {customer.email}
              </a>
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-slate-400" /> {customer.phone || "No phone"}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" /> {customer.location || "—"}
              </span>
            </div>
            {customer.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {customer.tags.map((t) => (
                  <Badge key={t}>{t}</Badge>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-slate-400">Customer since {formatDate(customer.joinedAt || customer.createdAt)}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <span title={callBlocked} className="inline-flex">
            <Button variant="success" icon={<Phone className="h-3.5 w-3.5" />} disabled={Boolean(callBlocked)} onClick={() => ws.startCall(customer, "outbound")}>
              Call
            </Button>
          </span>
          <Button variant="secondary" icon={<MessageSquarePlus className="h-3.5 w-3.5" />} onClick={() => ws.openComposer(customer.id)}>
            New conversation
          </Button>
          <Button variant="secondary" icon={<TicketIcon className="h-3.5 w-3.5" />} onClick={() => setTicketOpen(true)}>
            New ticket
          </Button>
          <Button variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onEdit}>
            Edit
          </Button>
          {onDelete && (
            <Button variant="ghost" className="text-rose-600 hover:bg-rose-50" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={onDelete}>
              Delete
            </Button>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Open tickets", value: openTickets },
            { label: "Conversations", value: conversations.length },
            { label: "Calls", value: calls.length },
            { label: "Orders", value: orders.length },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-slate-50 px-3 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{s.label}</dt>
              <dd className="text-lg font-bold tabular-nums text-slate-900">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* sections */}
      <div className="p-5">
        <div className="mb-4 overflow-x-auto">
          <Tabs
            value={tab}
            onChange={setTab}
            options={[
              { value: "tickets", label: "Tickets", count: tickets.length },
              { value: "conversations", label: "Conversations", count: conversations.length },
              { value: "calls", label: "Calls", count: calls.length },
              { value: "orders", label: "Orders", count: orders.length },
              { value: "notes", label: "Notes", count: notes.length },
            ]}
          />
        </div>

        {tab === "tickets" &&
          (tickets.length === 0 ? (
            <EmptyState
              icon={<TicketIcon className="h-5 w-5" />}
              title="No tickets"
              action={
                <Button size="sm" onClick={() => setTicketOpen(true)}>
                  New ticket
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {tickets.map((t) => {
                const sla = slaInfo(t, ws.now);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => ws.openTicket(t.id)} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-slate-50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          <span className="text-slate-400">#{t.ticketNumber}</span> {t.subject}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t.category} · {agentName(data.agents, t.assignedTo)} · opened {formatRelative(t.createdAt, ws.now)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={ticketStatusTone(t.status)}>{t.status}</Badge>
                        <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                        {sla.state !== "none" && <Badge tone={slaTone(sla.state)}>{sla.label}</Badge>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}

        {tab === "conversations" &&
          (conversations.length === 0 ? (
            <EmptyState
              icon={<MessageSquarePlus className="h-5 w-5" />}
              title="No conversations"
              action={
                <Button size="sm" onClick={() => ws.openComposer(customer.id)}>
                  New conversation
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {conversations.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => ws.openConversation(c.id)} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {c.unread && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-indigo-600" aria-label="Unread" />}
                        {c.subject}
                      </p>
                      <p className="text-[11px] capitalize text-slate-500">
                        {c.channel} · {agentName(data.agents, c.assignedTo)} · {formatRelative(c.lastActivityAt, ws.now)}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Badge tone={c.status === "resolved" ? "emerald" : c.status === "pending" ? "amber" : "indigo"}>{c.status}</Badge>
                      <Badge tone={priorityTone(c.priority)}>{c.priority}</Badge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {tab === "calls" &&
          (calls.length === 0 ? (
            <EmptyState icon={<Phone className="h-5 w-5" />} title="No calls logged" />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {calls.map((c) => (
                <li key={c.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold capitalize text-slate-900">{c.direction}</span>
                    <Badge tone={c.disposition === "Resolved" ? "emerald" : c.disposition === "Escalated" ? "rose" : c.disposition === "Follow-up" ? "amber" : "slate"}>
                      {c.disposition}
                    </Badge>
                    <span className="text-[11px] tabular-nums text-slate-500">{formatDuration(c.durationSec)}</span>
                    <span className="ml-auto text-[11px] text-slate-500">
                      {formatDateTime(c.createdAt)} · {agentName(data.agents, c.agentId, "Unknown agent")}
                    </span>
                  </div>
                  {(c.aiSummary || c.notes) && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{c.aiSummary || c.notes}</p>}
                </li>
              ))}
            </ul>
          ))}

        {tab === "orders" && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setOrderModal({ open: true, order: null })}>
                Add order
              </Button>
            </div>
            {orders.length === 0 ? (
              <EmptyState icon={<Package className="h-5 w-5" />} title="No orders on file" />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Order</th>
                      <th className="px-3 py-2 font-semibold">Item</th>
                      <th className="px-3 py-2 font-semibold">Amount</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Tracking</th>
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((o) => (
                      <tr key={o.orderId} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-800">{o.orderId}</td>
                        <td className="px-3 py-2 text-slate-700">{o.item}</td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">{o.amount}</td>
                        <td className="px-3 py-2">
                          <Badge tone={orderTone(o.status)}>{o.status}</Badge>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600">{o.trackingNumber || "—"}</td>
                        <td className="px-3 py-2 text-slate-600">{formatDate(o.orderDate)}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end">
                            <IconButton label={`Edit order ${o.orderId}`} onClick={() => setOrderModal({ open: true, order: o })}>
                              <Pencil className="h-3.5 w-3.5" />
                            </IconButton>
                            {isTeamLead && (
                              <IconButton label={`Delete order ${o.orderId}`} className="hover:text-rose-600" onClick={() => setDeletingOrder(o)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </IconButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "notes" && <CustomerNotes customer={customer} notes={notes} />}
      </div>

      <NewTicketModal open={ticketOpen} onClose={() => setTicketOpen(false)} customer={customer} />
      <OrderModal
        open={orderModal.open}
        order={orderModal.order}
        customer={customer}
        onClose={() => setOrderModal({ open: false, order: null })}
      />
      <ConfirmDialog
        open={deletingOrder !== null}
        title="Delete order?"
        message={deletingOrder ? `Order ${deletingOrder.orderId} (${deletingOrder.item}) will be permanently removed.` : ""}
        loading={orderBusy}
        onCancel={() => setDeletingOrder(null)}
        onConfirm={async () => {
          if (!deletingOrder) return;
          setOrderBusy(true);
          try {
            const res = await ws.run(() => deleteOrder(deletingOrder.orderId), { success: "Order deleted" });
            if (res.ok) setDeletingOrder(null);
          } finally {
            setOrderBusy(false);
          }
        }}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ notes

function CustomerNotes({ customer, notes }: { customer: Customer; notes: ReturnType<typeof useWorkspace>["data"]["notes"] }) {
  const ws = useWorkspace();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const pager = usePagination(notes, 10);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await ws.run(
        () => createNote({ type: "customer", title, content, customerId: customer.id }),
        { success: "Note added" }
      );
      if (res.ok) {
        setTitle("");
        setContent("");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <Input aria-label="Note title" placeholder="Note title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
        <Textarea
          aria-label="Note content"
          rows={3}
          placeholder={`What should the team know about ${customer.name}?`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={20000}
          required
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" icon={<StickyNote className="h-3.5 w-3.5" />} loading={saving} disabled={!title.trim() || !content.trim()}>
            Add note
          </Button>
        </div>
      </form>
      {notes.length === 0 ? (
        <EmptyState icon={<StickyNote className="h-5 w-5" />} title="No notes for this customer" />
      ) : (
        <>
          <ul className="space-y-2">
            {pager.pageItems.map((n) => (
              <li key={n.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  {n.pinned && <Badge tone="amber">Pinned</Badge>}
                  <span className="ml-auto text-[11px] text-slate-500">
                    {n.author} · {formatRelative(n.createdAt, ws.now)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{n.content}</p>
              </li>
            ))}
          </ul>
          <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ customer form

function CustomerFormModal({ open, customer, onClose }: { open: boolean; customer: Customer | null; onClose: () => void }) {
  const ws = useWorkspace();
  const blank = {
    name: "",
    email: "",
    phone: "",
    company: "",
    tier: "Standard" as CustomerTier,
    location: "",
    accountHealth: "Healthy" as AccountHealth,
    tags: "",
  };
  const [form, setForm] = useState(blank);
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setForm(
      customer
        ? {
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            company: customer.company === "Independent" ? "" : customer.company,
            tier: customer.tier,
            location: customer.location === "—" ? "" : customer.location,
            accountHealth: customer.accountHealth,
            tags: customer.tags.join(", "),
          }
        : blank
    );
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { ...form, tags: splitTags(form.tags) };
    setSaving(true);
    try {
      if (customer) {
        const res = await ws.run(() => updateCustomer(customer.id, input), { success: "Customer updated" });
        if (res.ok) onClose();
      } else {
        const res = await ws.run(() => createCustomer(input), { success: `${form.name.trim()} added` });
        if (res.ok) {
          onClose();
          ws.openCustomer(res.data.id);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={customer ? `Edit ${customer.name}` : "Add customer"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="customer-form" loading={saving}>
            {customer ? "Save changes" : "Add customer"}
          </Button>
        </>
      }
    >
      <form id="customer-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" required>
          <Input value={form.name} onChange={(e) => set("name", e.target.value)} required minLength={2} maxLength={120} />
        </Field>
        <Field label="Email" required>
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required maxLength={254} />
        </Field>
        <Field label="Phone">
          <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" maxLength={40} />
        </Field>
        <Field label="Company" hint="Leave blank for individual customers.">
          <Input value={form.company} onChange={(e) => set("company", e.target.value)} maxLength={160} />
        </Field>
        <Field label="Tier">
          <Select value={form.tier} onChange={(e) => set("tier", e.target.value as CustomerTier)}>
            {CUSTOMER_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Account health">
          <Select value={form.accountHealth} onChange={(e) => set("accountHealth", e.target.value as AccountHealth)}>
            {ACCOUNT_HEALTH.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Location">
          <Input value={form.location} onChange={(e) => set("location", e.target.value)} maxLength={160} />
        </Field>
        <Field label="Tags" hint="Comma-separated, e.g. billing, priority">
          <Input value={form.tags} onChange={(e) => set("tags", e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ new ticket

function NewTicketModal({ open, onClose, customer }: { open: boolean; onClose: () => void; customer: Customer }) {
  const ws = useWorkspace();
  const blank = { subject: "", description: "", category: "General", priority: "Medium" as TicketPriority };
  const [form, setForm] = useState(blank);
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setForm(blank);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await ws.run(() => createTicket({ customerId: customer.id, ...form }));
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
      title="New ticket"
      description={`For ${customer.name} · assigned to you`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="customer-ticket-form" loading={saving}>
            Create ticket
          </Button>
        </>
      }
    >
      <form id="customer-ticket-form" onSubmit={submit} className="space-y-3">
        <Field label="Subject" required>
          <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required minLength={3} maxLength={200} />
        </Field>
        <Field label="Description">
          <Textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={10000} />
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
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ orders

function OrderModal({
  open,
  order,
  customer,
  onClose,
}: {
  open: boolean;
  order: CustomerOrder | null;
  customer: Customer;
  onClose: () => void;
}) {
  const ws = useWorkspace();
  const [form, setForm] = useState({ orderId: "", item: "", amount: "", status: "Pending" as OrderStatus, trackingNumber: "", orderDate: "" });
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    const today = new Date(ws.now);
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    setForm(
      order
        ? {
            orderId: order.orderId,
            item: order.item,
            amount: order.amount,
            status: order.status,
            trackingNumber: order.trackingNumber ?? "",
            orderDate: order.orderDate.slice(0, 10),
          }
        : { orderId: "", item: "", amount: "", status: "Pending", trackingNumber: "", orderDate: iso }
    );
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { customerId: customer.id, ...form };
    setSaving(true);
    try {
      const res = order
        ? await ws.run(() => updateOrder(order.orderId, input), { success: "Order updated" })
        : await ws.run(() => createOrder(input), { success: "Order added" });
      if (res.ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={order ? `Edit order ${order.orderId}` : "Add order"}
      description={customer.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="order-form" loading={saving}>
            {order ? "Save changes" : "Add order"}
          </Button>
        </>
      }
    >
      <form id="order-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Order ID" required hint={order ? "Order IDs cannot be changed." : undefined}>
          <Input value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })} disabled={Boolean(order)} required maxLength={60} />
        </Field>
        <Field label="Order date" required>
          <Input type="date" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} required />
        </Field>
        <Field label="Item" required className="sm:col-span-2">
          <Input value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} required maxLength={200} />
        </Field>
        <Field label="Amount" required hint="Include currency, e.g. ₹4,999">
          <Input value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required maxLength={40} />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as OrderStatus })}>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tracking number" className="sm:col-span-2">
          <Input value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} maxLength={80} />
        </Field>
      </form>
    </Modal>
  );
}
