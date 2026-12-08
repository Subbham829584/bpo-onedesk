"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  History,
  Pencil,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-context";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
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
  Tabs,
  Textarea,
  usePagination,
} from "@/components/ui";
import { deleteCall, logCall, updateCall } from "@/app/actions/calls";
import { aiSummarizeCall } from "@/app/actions/ai";
import { CALL_DISPOSITIONS, type CallDisposition, type CallRecord, type Customer } from "@/lib/types";
import { agentName, cn, formatClock, formatDateTime, formatDuration } from "@/lib/format";
import type { CsvColumn } from "@/lib/csv";
import { ExportButton } from "./ExportButton";

type Direction = "inbound" | "outbound";

const DISPOSITION_TONE: Record<CallDisposition, "emerald" | "rose" | "amber" | "slate"> = {
  Resolved: "emerald",
  Escalated: "rose",
  "Follow-up": "amber",
  Missed: "slate",
};

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

interface LogPrefill {
  customerId: string;
  phone: string;
  direction: Direction;
  durationSec: number;
  disposition: CallDisposition;
  notes: string;
  aiSummary: string;
}

// ------------------------------------------------------------------ view

export function CallingView() {
  const ws = useWorkspace();
  const [logModal, setLogModal] = useState<{ open: boolean; prefill: LogPrefill | null }>({ open: false, prefill: null });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Calls</h1>
          <p className="mt-0.5 text-sm text-slate-500">Time, document and log customer calls.</p>
        </div>
        <Button
          variant="secondary"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => setLogModal({ open: true, prefill: null })}
        >
          Log a past call
        </Button>
      </div>

      <Notice tone="indigo" title="No telephony integration">
        OneDesk does not place or receive phone calls itself. Dial from your phone or softphone (the “Dial on device” link
        opens it), and use OneDesk to time the call, take notes and log the outcome.
      </Notice>

      <div className="grid gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-4">
          {ws.activeCall ? (
            <ActiveCallPanel
              key={ws.activeCall.startedAt}
              onLogFailed={(prefill) => setLogModal({ open: true, prefill })}
            />
          ) : (
            <StartCallCard />
          )}
          <CallScriptCard />
        </div>
        <CallHistory />
      </div>

      <LogCallModal
        open={logModal.open}
        prefill={logModal.prefill}
        onClose={() => setLogModal({ open: false, prefill: null })}
      />
    </div>
  );
}

// ------------------------------------------------------------------ customer picker

function CustomerPicker({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (customer: Customer | null) => void;
  id?: string;
}) {
  const { data } = useWorkspace();
  const [q, setQ] = useState("");
  const options = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = query
      ? data.customers.filter((c) => `${c.name} ${c.company} ${c.phone} ${c.email}`.toLowerCase().includes(query))
      : data.customers;
    const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200);
    const current = data.customers.find((c) => c.id === value);
    if (current && !sorted.some((c) => c.id === current.id)) sorted.unshift(current);
    return sorted;
  }, [data.customers, q, value]);

  return (
    <div className="space-y-2">
      <SearchInput value={q} onChange={setQ} placeholder="Filter customers by name, company, phone…" />
      <Select
        id={id}
        aria-label="Customer"
        value={value}
        onChange={(e) => onChange(data.customers.find((c) => c.id === e.target.value) ?? null)}
      >
        <option value="">{options.length ? "Select a customer…" : "No customers match"}</option>
        {options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} — {c.company}
            {c.phone ? ` (${c.phone})` : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}

// ------------------------------------------------------------------ start call

function StartCallCard() {
  const ws = useWorkspace();
  const [customerId, setCustomerId] = useState("");
  const [phone, setPhone] = useState("");
  const [direction, setDirection] = useState<Direction>("outbound");
  const customer = ws.data.customers.find((c) => c.id === customerId) ?? null;
  const phoneOk = phone.trim().length >= 3;

  if (ws.data.customers.length === 0) {
    return (
      <Card>
        <CardHeader title="Start a call" icon={<PhoneCall className="h-4 w-4" />} />
        <EmptyState
          title="No customers yet"
          description="Add a customer in the Customers module before logging calls."
          action={
            <Button size="sm" onClick={() => ws.navigate("customers")}>
              Go to customers
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Start a call" subtitle="Starts the call timer and opens a notes sheet." icon={<PhoneCall className="h-4 w-4" />} />
      <div className="space-y-3 p-5">
        <div className="space-y-1">
          <span className="block text-xs font-semibold text-slate-700">Customer</span>
          <CustomerPicker
            value={customerId}
            onChange={(c) => {
              setCustomerId(c?.id ?? "");
              setPhone(c?.phone ?? "");
            }}
          />
        </div>
        <Field label="Phone number" required hint={customer && !customer.phone ? "No phone on file — enter the number you are dialling." : undefined}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xxxxxxx" inputMode="tel" maxLength={40} />
        </Field>
        <div>
          <span className="mb-1 block text-xs font-semibold text-slate-700">Direction</span>
          <Tabs
            value={direction}
            onChange={setDirection}
            options={[
              { value: "outbound", label: <><PhoneOutgoing className="h-3 w-3" /> Outbound</> },
              { value: "inbound", label: <><PhoneIncoming className="h-3 w-3" /> Inbound</> },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="success"
            icon={<Phone className="h-3.5 w-3.5" />}
            disabled={!customer || !phoneOk}
            onClick={() => customer && ws.startCall({ ...customer, phone: phone.trim() }, direction)}
          >
            Start call timer
          </Button>
          {phoneOk && direction === "outbound" && (
            <a
              href={telHref(phone)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <PhoneOutgoing className="h-3.5 w-3.5" /> Dial on device
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ active call

function ActiveCallPanel({ onLogFailed }: { onLogFailed: (prefill: LogPrefill) => void }) {
  const ws = useWorkspace();
  const call = ws.activeCall!;
  const customer = ws.data.customers.find((c) => c.id === call.customerId) ?? null;
  const storageKey = `onedesk.call.${call.startedAt}`;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((nowMs - call.startedAt) / 1000));

  // Notes survive switching tabs mid-call (this panel unmounts when you leave Calls).
  const [draft, setDraft] = useState<{ notes: string; disposition: CallDisposition; aiSummary: string }>(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw);
    } catch {
      /* ignore corrupt storage */
    }
    return { notes: "", disposition: "Resolved", aiSummary: "" };
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      /* storage full / disabled — notes still live in memory */
    }
  }, [draft, storageKey]);

  const [busy, setBusy] = useState<"ai" | "end" | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  async function summarize() {
    setBusy("ai");
    try {
      const res = await ws.run(() =>
        aiSummarizeCall({
          customerName: call.customerName,
          durationSec: elapsed,
          disposition: draft.disposition,
          notes: draft.notes,
        })
      );
      if (res.ok) setDraft((d) => ({ ...d, aiSummary: res.data }));
    } finally {
      setBusy(null);
    }
  }

  async function endAndLog() {
    setBusy("end");
    const snapshot = { ...draft };
    const durationSec = ws.finishCall();
    const prefill: LogPrefill = {
      customerId: call.customerId,
      phone: call.phone,
      direction: call.direction,
      durationSec,
      disposition: snapshot.disposition,
      notes: snapshot.notes,
      aiSummary: snapshot.aiSummary,
    };
    const res = await ws.run(() => logCall(prefill), {
      success: `Call with ${call.customerName} logged (${formatDuration(durationSec)})`,
    });
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    // On failure keep nothing behind: reopen the details in the manual log form so they can be retried.
    if (!res.ok) onLogFailed(prefill);
  }

  const aiReason = !ws.data.features.ai
    ? "AI is not configured on the server (GEMINI_API_KEY missing)."
    : draft.notes.trim().length < 3
      ? "Write call notes first — the summary is generated from them."
      : undefined;

  return (
    <Card className="overflow-hidden ring-2 ring-emerald-500/30">
      <div className="bg-gradient-to-br from-emerald-600 to-teal-600 p-5 text-white">
        <div className="flex items-center justify-between">
          <Badge tone="emerald" className="bg-white/15 text-white ring-white/30">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            {call.direction === "outbound" ? "Outbound" : "Inbound"} call in progress
          </Badge>
          <span className="font-mono text-2xl font-bold tabular-nums" aria-live="off">
            {formatClock(elapsed)}
          </span>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Avatar name={call.customerName} className="from-white/30 to-white/10" />
          <div className="min-w-0">
            <button
              type="button"
              className="truncate text-left text-base font-bold hover:underline"
              onClick={() => ws.openCustomer(call.customerId)}
            >
              {call.customerName}
            </button>
            <p className="text-xs text-emerald-50">
              {call.phone || "No phone"}
              {customer ? ` · ${customer.company} · ${customer.tier}` : ""}
            </p>
          </div>
          {call.phone && call.direction === "outbound" && (
            <a
              href={telHref(call.phone)}
              className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold hover:bg-white/25"
            >
              <PhoneOutgoing className="h-3.5 w-3.5" /> Dial on device
            </a>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        <Field label="Call notes">
          <Textarea
            rows={5}
            value={draft.notes}
            onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
            placeholder="Reason for call, verification done, steps taken, outcome…"
            maxLength={10000}
          />
        </Field>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Disposition</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Disposition">
            {CALL_DISPOSITIONS.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={draft.disposition === d}
                onClick={() => setDraft((x) => ({ ...x, disposition: d }))}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-xs font-semibold transition",
                  draft.disposition === d
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">AI summary (optional)</span>
            <span title={aiReason} className="inline-flex">
              <Button
                size="xs"
                variant="subtle"
                icon={<Sparkles className="h-3.5 w-3.5" />}
                disabled={Boolean(aiReason) || busy !== null}
                loading={busy === "ai"}
                onClick={summarize}
              >
                Summarize notes
              </Button>
            </span>
          </div>
          {draft.aiSummary && (
            <Textarea
              aria-label="AI summary"
              rows={3}
              value={draft.aiSummary}
              onChange={(e) => setDraft((d) => ({ ...d, aiSummary: e.target.value }))}
              maxLength={4000}
            />
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Button
            variant="danger"
            className="flex-1"
            icon={<PhoneOff className="h-3.5 w-3.5" />}
            loading={busy === "end"}
            disabled={busy !== null}
            onClick={endAndLog}
          >
            End call & log
          </Button>
          <Button variant="ghost" icon={<X className="h-3.5 w-3.5" />} disabled={busy !== null} onClick={() => setConfirmDiscard(true)}>
            Discard
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard this call?"
        message="The timer stops and nothing is logged. Your notes for this call will be lost."
        confirmLabel="Discard call"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          try {
            window.sessionStorage.removeItem(storageKey);
          } catch {
            /* ignore */
          }
          ws.finishCall();
          ws.toast.info("Call discarded — nothing was logged.");
        }}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ call script

function CallScriptCard() {
  const { me } = useWorkspace();
  const first = me.fullName.split(/\s+/)[0] || me.fullName;
  const steps = [
    { title: "Greet", text: `“Thank you for calling, this is ${first}. How may I help you today?”` },
    { title: "Verify", text: "Confirm the customer’s full name plus their registered email or phone before discussing the account." },
    { title: "Resolve", text: "Restate the issue, check open tickets and orders in the customer profile, then follow the matching SOP." },
    { title: "Close", text: "Summarise what was done, confirm next steps, ask if there is anything else, then log the disposition." },
  ];
  return (
    <Card>
      <CardHeader title="Standard call flow" icon={<ClipboardList className="h-4 w-4" />} />
      <ol className="space-y-3 p-5">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-700">
              {i + 1}
            </span>
            <div>
              <p className="text-xs font-bold text-slate-900">{s.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ------------------------------------------------------------------ history

function CallHistory() {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<"all" | Direction>("all");
  const [disposition, setDisposition] = useState<"all" | CallDisposition>("all");
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [sort, setSort] = useState<"newest" | "oldest" | "longest">("newest");
  const [editing, setEditing] = useState<CallRecord | null>(null);
  const [deleting, setDeleting] = useState<CallRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.calls.filter((c) => {
      if (direction !== "all" && c.direction !== direction) return false;
      if (disposition !== "all" && c.disposition !== disposition) return false;
      if (scope === "mine" && c.agentId !== me.id) return false;
      if (q && !`${c.customerName} ${c.phone} ${c.notes} ${c.aiSummary}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) =>
      sort === "longest"
        ? b.durationSec - a.durationSec
        : sort === "oldest"
          ? a.createdAt.localeCompare(b.createdAt)
          : b.createdAt.localeCompare(a.createdAt)
    );
  }, [data.calls, search, direction, disposition, scope, sort, me.id]);

  const pager = usePagination(filtered, 15, `${search}|${direction}|${disposition}|${scope}|${sort}`);

  const exportColumns = useMemo<CsvColumn<CallRecord>[]>(
    () => [
      { header: "Date/time", value: (c) => c.createdAt },
      { header: "Customer", value: (c) => c.customerName },
      { header: "Phone", value: (c) => c.phone },
      { header: "Direction", value: (c) => c.direction },
      { header: "Duration (seconds)", value: (c) => c.durationSec },
      { header: "Duration", value: (c) => formatDuration(c.durationSec) },
      { header: "Disposition", value: (c) => c.disposition },
      { header: "Agent", value: (c) => agentName(data.agents, c.agentId, "Unknown agent") },
      { header: "Notes", value: (c) => c.notes },
      { header: "AI summary", value: (c) => c.aiSummary },
    ],
    [data.agents]
  );

  const today = useMemo(() => {
    const midnight = new Date(ws.now);
    midnight.setHours(0, 0, 0, 0);
    const mine = data.calls.filter((c) => c.agentId === me.id && new Date(c.createdAt) >= midnight);
    const total = mine.reduce((s, c) => s + c.durationSec, 0);
    return { count: mine.length, avg: mine.length ? total / mine.length : 0 };
  }, [data.calls, me.id, ws.now]);

  return (
    <Card className="flex min-w-0 flex-col">
      <CardHeader
        title="Call history"
        subtitle={`You today: ${today.count} call${today.count === 1 ? "" : "s"}${today.count ? ` · avg ${formatDuration(today.avg)}` : ""}`}
        icon={<History className="h-4 w-4" />}
        actions={
          <>
            <ExportButton filename="calls" rows={filtered} columns={exportColumns} />
            <Tabs
              value={scope}
              onChange={setScope}
              options={[
                { value: "all", label: "All" },
                { value: "mine", label: "Mine" },
              ]}
            />
          </>
        }
      />
      <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 xl:grid-cols-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer, phone, notes…" className="sm:col-span-2 xl:col-span-1" />
        <Select aria-label="Direction" value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
          <option value="all">All directions</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
        </Select>
        <Select aria-label="Disposition" value={disposition} onChange={(e) => setDisposition(e.target.value as typeof disposition)}>
          <option value="all">All dispositions</option>
          {CALL_DISPOSITIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>
        <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="longest">Longest first</option>
        </Select>
      </div>

      {pager.pageItems.length === 0 ? (
        <EmptyState
          icon={<Phone className="h-5 w-5" />}
          title={data.calls.length === 0 ? "No calls logged yet" : "No calls match these filters"}
          description={data.calls.length === 0 ? "Start a call timer or log a past call to build the history." : "Try clearing the search or filters."}
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {pager.pageItems.map((c) => {
            const canEdit = isTeamLead || c.agentId === me.id;
            const DirIcon = c.direction === "inbound" ? PhoneIncoming : PhoneOutgoing;
            return (
              <li key={c.id} className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <div
                    className={cn(
                      "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                      c.direction === "inbound" ? "bg-sky-50 text-sky-600" : "bg-violet-50 text-violet-600"
                    )}
                    title={c.direction === "inbound" ? "Inbound" : "Outbound"}
                  >
                    <DirIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <button
                        type="button"
                        onClick={() => ws.openCustomer(c.customerId)}
                        className="truncate text-sm font-semibold text-slate-900 hover:text-indigo-700 hover:underline"
                      >
                        {c.customerName}
                      </button>
                      <Badge tone={DISPOSITION_TONE[c.disposition]}>{c.disposition}</Badge>
                      <span className="text-[11px] tabular-nums text-slate-500">{formatDuration(c.durationSec)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {c.phone} · {formatDateTime(c.createdAt)} · {agentName(data.agents, c.agentId, "Unknown agent")}
                    </p>
                    {c.notes && <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{c.notes}</p>}
                    {c.aiSummary && (
                      <p className="mt-1.5 flex gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs leading-relaxed text-indigo-950">
                        <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-indigo-500" />
                        <span>{c.aiSummary}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center">
                    {canEdit && (
                      <IconButton label="Edit call" onClick={() => setEditing(c)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                    )}
                    {isTeamLead && (
                      <IconButton label="Delete call" className="hover:text-rose-600" onClick={() => setDeleting(c)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-auto border-t border-slate-100 px-4 py-2">
        <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
      </div>

      <EditCallModal call={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete call record?"
        message={deleting ? `The call with ${deleting.customerName} on ${formatDateTime(deleting.createdAt)} will be permanently removed.` : ""}
        loading={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteBusy(true);
          try {
            const res = await ws.run(() => deleteCall(deleting.id), { success: "Call deleted" });
            if (res.ok) setDeleting(null);
          } finally {
            setDeleteBusy(false);
          }
        }}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ edit call

function EditCallModal({ call, onClose }: { call: CallRecord | null; onClose: () => void }) {
  const ws = useWorkspace();
  const [form, setForm] = useState({ disposition: "Resolved" as CallDisposition, notes: "", aiSummary: "" });
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "ai" | null>(null);
  if (call && call.id !== loadedId) {
    setLoadedId(call.id);
    setForm({ disposition: call.disposition, notes: call.notes, aiSummary: call.aiSummary });
  } else if (!call && loadedId) {
    setLoadedId(null);
  }

  // If the record disappears (deleted elsewhere) while editing, close.
  const stillExists = call ? ws.data.calls.some((c) => c.id === call.id) : false;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!call) return;
    setBusy("save");
    try {
      const res = await ws.run(() => updateCall(call.id, form), { success: "Call updated" });
      if (res.ok) onClose();
    } finally {
      setBusy(null);
    }
  }

  async function summarize() {
    if (!call) return;
    setBusy("ai");
    try {
      const res = await ws.run(() =>
        aiSummarizeCall({ customerName: call.customerName, durationSec: call.durationSec, disposition: form.disposition, notes: form.notes })
      );
      if (res.ok) setForm((f) => ({ ...f, aiSummary: res.data }));
    } finally {
      setBusy(null);
    }
  }

  const aiReason = !ws.data.features.ai
    ? "AI is not configured on the server."
    : form.notes.trim().length < 3
      ? "Add notes first."
      : undefined;

  return (
    <Modal
      open={Boolean(call) && stillExists}
      onClose={onClose}
      title="Edit call"
      description={call ? `${call.customerName} · ${formatDateTime(call.createdAt)} · ${formatDuration(call.durationSec)}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          <Button type="submit" form="edit-call-form" loading={busy === "save"} disabled={busy !== null}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="edit-call-form" className="space-y-3" onSubmit={save}>
        <Field label="Disposition">
          <Select value={form.disposition} onChange={(e) => setForm({ ...form, disposition: e.target.value as CallDisposition })}>
            {CALL_DISPOSITIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notes">
          <Textarea rows={5} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={10000} />
        </Field>
        <Field label="AI summary">
          <Textarea rows={3} value={form.aiSummary} onChange={(e) => setForm({ ...form, aiSummary: e.target.value })} maxLength={4000} />
        </Field>
        <span title={aiReason} className="inline-flex">
          <Button
            size="xs"
            variant="subtle"
            icon={<Sparkles className="h-3.5 w-3.5" />}
            disabled={Boolean(aiReason) || busy !== null}
            loading={busy === "ai"}
            onClick={summarize}
          >
            Regenerate summary from notes
          </Button>
        </span>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ log a past call

function LogCallModal({ open, prefill, onClose }: { open: boolean; prefill: LogPrefill | null; onClose: () => void }) {
  const ws = useWorkspace();
  const empty = { customerId: "", phone: "", direction: "outbound" as Direction, minutes: "", seconds: "", disposition: "Resolved" as CallDisposition, notes: "", aiSummary: "" };
  const [form, setForm] = useState(empty);
  const [wasOpen, setWasOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (open && !wasOpen) {
    setWasOpen(true);
    setError(null);
    setForm(
      prefill
        ? {
            customerId: prefill.customerId,
            phone: prefill.phone,
            direction: prefill.direction,
            minutes: String(Math.floor(prefill.durationSec / 60)),
            seconds: String(prefill.durationSec % 60),
            disposition: prefill.disposition,
            notes: prefill.notes,
            aiSummary: prefill.aiSummary,
          }
        : empty
    );
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const mins = Number(form.minutes || 0);
    const secs = Number(form.seconds || 0);
    if (!form.customerId) return setError("Select a customer.");
    if (form.phone.trim().length < 3) return setError("Enter the phone number.");
    if (!Number.isInteger(mins) || !Number.isInteger(secs) || mins < 0 || secs < 0 || secs > 59) {
      return setError("Duration must be whole minutes and 0–59 seconds.");
    }
    setError(null);
    setSaving(true);
    try {
      const res = await ws.run(
        () =>
          logCall({
            customerId: form.customerId,
            phone: form.phone.trim(),
            direction: form.direction,
            durationSec: mins * 60 + secs,
            disposition: form.disposition,
            notes: form.notes,
            aiSummary: form.aiSummary,
          }),
        { success: "Call logged" }
      );
      if (res.ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={prefill ? "Retry logging this call" : "Log a past call"}
      description={prefill ? "The call ended but could not be saved. Review and try again." : "Record a call that happened outside the call timer."}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="log-call-form" loading={saving}>
            Log call
          </Button>
        </>
      }
    >
      <form id="log-call-form" className="space-y-3" onSubmit={submit}>
        {error && <Notice tone="rose">{error}</Notice>}
        <div className="space-y-1">
          <span className="block text-xs font-semibold text-slate-700">
            Customer<span className="ml-0.5 text-rose-600">*</span>
          </span>
          <CustomerPicker
            value={form.customerId}
            onChange={(c) => setForm((f) => ({ ...f, customerId: c?.id ?? "", phone: c?.phone || f.phone }))}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone number" required>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" maxLength={40} />
          </Field>
          <Field label="Direction">
            <Select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as Direction })}>
              <option value="outbound">Outbound</option>
              <option value="inbound">Inbound</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Minutes">
              <Input type="number" min={0} max={1440} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} />
            </Field>
            <Field label="Seconds">
              <Input type="number" min={0} max={59} value={form.seconds} onChange={(e) => setForm({ ...form, seconds: e.target.value })} />
            </Field>
          </div>
          <Field label="Disposition">
            <Select value={form.disposition} onChange={(e) => setForm({ ...form, disposition: e.target.value as CallDisposition })}>
              {CALL_DISPOSITIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Notes">
          <Textarea rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={10000} />
        </Field>
        {form.aiSummary && (
          <Field label="AI summary">
            <Textarea rows={2} value={form.aiSummary} onChange={(e) => setForm({ ...form, aiSummary: e.target.value })} maxLength={4000} />
          </Field>
        )}
      </form>
    </Modal>
  );
}
