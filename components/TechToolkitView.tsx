"use client";

import React, { useMemo, useState } from "react";
import { CheckSquare, Copy, KeyRound, MonitorSmartphone, Pencil, Plus, RotateCcw, Square, Trash2, Wrench, Bug } from "lucide-react";
import { useWorkspace } from "./workspace-context";
import {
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
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Textarea,
  usePagination,
} from "./ui";
import {
  createErrorCode,
  deleteErrorCode,
  updateErrorCode,
} from "@/app/actions/knowledge";
import {
  createPasswordReset,
  createRemoteSession,
  deletePasswordReset,
  deleteRemoteSession,
  updatePasswordReset,
  updateRemoteSession,
} from "@/app/actions/support";
import { cn, formatDateTime, formatRelative, splitLines } from "@/lib/format";
import {
  REMOTE_STATUSES,
  REMOTE_TOOLS,
  RESET_STATUSES,
  type ErrorCode,
  type PasswordResetRequest,
  type RemoteSession,
  type RemoteStatus,
  type RemoteTool,
  type ResetStatus,
} from "@/lib/types";

// Generic L1/L2 procedure. This is a static working aid (not data), so it is
// intentionally defined in code and tracked only in local component state.
const CHECKLIST: { level: "L1" | "L2"; text: string }[] = [
  { level: "L1", text: "Verify the customer's identity per KYC policy before discussing the account" },
  { level: "L1", text: "Confirm the affected product, environment and when the issue started" },
  { level: "L1", text: "Record the exact error message / code and a timestamp" },
  { level: "L1", text: "Reproduce the issue or capture a screenshot from the customer" },
  { level: "L1", text: "Check the error code database and known SOPs for a documented fix" },
  { level: "L1", text: "Try the basics: restart app/device, clear cache, check connectivity" },
  { level: "L2", text: "Collect diagnostic logs and attach them to the ticket" },
  { level: "L2", text: "Open a remote session if hands-on troubleshooting is required" },
  { level: "L2", text: "Document root cause and resolution steps on the ticket" },
  { level: "L2", text: "Escalate with full context if unresolved within the SLA window" },
];

const VERIFICATION_METHODS = [
  "Registered email OTP",
  "Registered phone OTP",
  "Security questions",
  "Last 4 digits of payment method + billing address",
  "Order ID + date of birth",
  "Government ID (video verification)",
];

const remoteTone = (s: RemoteStatus) => (s === "Active" ? "emerald" : s === "Requested" ? "amber" : "slate");
const resetTone = (s: ResetStatus) => (s === "Completed" ? "emerald" : s === "Reset Sent" ? "sky" : "amber");

async function copyText(text: string, toast: { success: (m: string) => void; error: (m: string) => void }, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error("Clipboard access was blocked by the browser.");
  }
}

export function TechToolkitView() {
  return (
    <div>
      <PageHeader title="Tech Toolkit" subtitle="Troubleshooting procedure, error code reference, remote sessions and KYC reset log." />
      <div className="grid gap-4 xl:grid-cols-3">
        <TroubleshootingChecklist />
        <div className="min-w-0 xl:col-span-2">
          <ErrorCodeDatabase />
        </div>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <RemoteSessions />
        <PasswordResetLog />
      </div>
    </div>
  );
}

// ================================================================== Checklist

function TroubleshootingChecklist() {
  const [done, setDone] = useState<Set<number>>(() => new Set());
  const toggle = (i: number) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const pct = Math.round((done.size / CHECKLIST.length) * 100);

  return (
    <Card className="h-fit">
      <CardHeader
        title="L1 / L2 troubleshooting checklist"
        subtitle={`${done.size} of ${CHECKLIST.length} steps done`}
        icon={<Wrench className="h-4 w-4" />}
        actions={
          <Button size="xs" variant="ghost" icon={<RotateCcw className="h-3 w-3" />} onClick={() => setDone(new Set())} disabled={done.size === 0}>
            Reset
          </Button>
        }
      />
      <div className="px-5 pt-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="space-y-1 p-3">
        {CHECKLIST.map((item, i) => {
          const checked = done.has(i);
          return (
            <li key={i}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggle(i)}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-slate-50",
                  checked ? "text-slate-400 line-through" : "text-slate-700"
                )}
              >
                {checked ? (
                  <CheckSquare className="mt-px h-4 w-4 shrink-0 text-indigo-600" />
                ) : (
                  <Square className="mt-px h-4 w-4 shrink-0 text-slate-300" />
                )}
                <span className="flex-1 leading-relaxed">{item.text}</span>
                <Badge tone={item.level === "L1" ? "sky" : "violet"} className="no-underline">
                  {item.level}
                </Badge>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ================================================================== Error codes

function ErrorCodeDatabase() {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const canEdit = me.role === "tl" || me.role === "tech";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState<ErrorCode | "new" | null>(null);
  const [toDelete, setToDelete] = useState<ErrorCode | null>(null);
  const [deleting, setDeleting] = useState(false);

  const categories = useMemo(() => Array.from(new Set(data.errorCodes.map((e) => e.category))).sort(), [data.errorCodes]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.errorCodes
      .filter((e) => {
        if (category !== "all" && e.category !== category) return false;
        if (q && !`${e.code} ${e.title} ${e.category} ${e.cause}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [data.errorCodes, query, category]);
  const pager = usePagination(filtered, 6, `${query}|${category}`);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deleteErrorCode(toDelete.code), { success: `${toDelete.code} deleted` });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  return (
    <Card>
      <CardHeader
        title="Error code database"
        subtitle={`${data.errorCodes.length} documented codes`}
        icon={<Bug className="h-4 w-4" />}
        actions={
          canEdit && (
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
              Add code
            </Button>
          )
        }
      />
      <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
        <SearchInput value={query} onChange={setQuery} placeholder="Search code, title, category…" className="min-w-[200px] flex-1" />
        <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>
      <div className="p-4">
        {data.errorCodes.length === 0 ? (
          <EmptyState
            icon={<Bug className="h-6 w-6" />}
            title="No error codes documented"
            description={canEdit ? "Add the error codes your team sees most, with the cause and fix." : "Tech Support and Team Leaders can add error codes here."}
            action={
              canEdit && (
                <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
                  Add the first code
                </Button>
              )
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Bug className="h-6 w-6" />} title="No codes match" description="Try a different search or category." />
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {pager.pageItems.map((e) => (
                <div key={e.code} className="flex flex-col rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{e.code}</span>
                        <Badge tone="indigo">{e.category}</Badge>
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-slate-900">{e.title}</h3>
                    </div>
                    <div className="flex shrink-0 items-center">
                      {canEdit && (
                        <IconButton label={`Edit ${e.code}`} onClick={() => setEditing(e)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </IconButton>
                      )}
                      {isTeamLead && (
                        <IconButton label={`Delete ${e.code}`} onClick={() => setToDelete(e)} className="hover:text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">Cause: </span>
                    {e.cause}
                  </p>
                  {e.resolutionSteps.length > 0 && (
                    <ol className="mt-2 flex-1 list-decimal space-y-0.5 pl-5 text-xs text-slate-700">
                      {e.resolutionSteps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  )}
                  <div className="mt-3 flex justify-end">
                    <Button
                      size="xs"
                      variant="secondary"
                      icon={<Copy className="h-3 w-3" />}
                      onClick={() =>
                        copyText(
                          `${e.code} — ${e.title}\nCause: ${e.cause}\nFix:\n${e.resolutionSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
                          ws.toast,
                          `Fix for ${e.code} copied`
                        )
                      }
                    >
                      Copy fix
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <Pagination className="mt-3" page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
          </>
        )}
      </div>

      <ErrorCodeModal errorCode={editing} onClose={() => setEditing(null)} categories={categories} />
      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.code ?? "error code"}?`}
        message="This removes the error code and its documented fix for everyone."
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  );
}

function ErrorCodeModal({
  errorCode,
  onClose,
  categories,
}: {
  errorCode: ErrorCode | "new" | null;
  onClose: () => void;
  categories: string[];
}) {
  const ws = useWorkspace();
  const existing = errorCode && errorCode !== "new" ? errorCode : null;
  const initial = () => ({
    code: existing?.code ?? "",
    title: existing?.title ?? "",
    category: existing?.category ?? "",
    cause: existing?.cause ?? "",
    steps: existing?.resolutionSteps.join("\n") ?? "",
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState(errorCode);
  if (errorCode !== last) {
    setLast(errorCode);
    setForm(initial());
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const input = {
      code: form.code,
      title: form.title,
      category: form.category,
      cause: form.cause,
      resolutionSteps: splitLines(form.steps),
    };
    const res = existing
      ? await ws.run(() => updateErrorCode(existing.code, input), { success: `${existing.code} updated` })
      : await ws.run(() => createErrorCode(input), { success: `${form.code.trim().toUpperCase()} added` });
    setSaving(false);
    if (res.ok) onClose();
  }

  const valid = form.code.trim().length >= 2 && form.title.trim().length >= 2 && form.category.trim() && form.cause.trim();

  return (
    <Modal
      open={errorCode !== null}
      onClose={onClose}
      title={existing ? `Edit ${existing.code}` : "Add error code"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="error-code-form" loading={saving} disabled={!valid}>
            {existing ? "Save changes" : "Add code"}
          </Button>
        </>
      }
    >
      <form id="error-code-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <Field label="Code" required hint={existing ? "Codes can't be renamed." : "Letters, numbers, _ . : -"}>
            <Input
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              maxLength={60}
              disabled={!!existing}
              className="font-mono"
              pattern="[A-Za-z0-9_.:\-]+"
              required
            />
          </Field>
          <Field label="Title" required>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={200} required />
          </Field>
        </div>
        <Field label="Category" required>
          <Input
            list="error-code-categories"
            value={form.category}
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            maxLength={80}
            required
          />
        </Field>
        <datalist id="error-code-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="Cause" required>
          <Textarea rows={3} value={form.cause} onChange={(e) => setForm((f) => ({ ...f, cause: e.target.value }))} maxLength={4000} required />
        </Field>
        <Field label="Resolution steps" hint="One step per line.">
          <Textarea rows={6} value={form.steps} onChange={(e) => setForm((f) => ({ ...f, steps: e.target.value }))} />
        </Field>
      </form>
    </Modal>
  );
}

// ================================================================== Remote sessions

function RemoteSessions() {
  const ws = useWorkspace();
  const { data, me, isTeamLead, now } = ws;
  const customers = useMemo(() => [...data.customers].sort((a, b) => a.name.localeCompare(b.name)), [data.customers]);
  const blank = { customerId: "", tool: REMOTE_TOOLS[0] as RemoteTool, sessionCode: "", issue: "", status: "Requested" as RemoteStatus };
  const [form, setForm] = useState(blank);
  const [creating, setCreating] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | RemoteStatus>("all");
  const [query, setQuery] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<RemoteSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = (s: RemoteSession) => s.agentId === me.id || isTeamLead;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.remoteSessions
      .filter((s) => {
        if (statusFilter !== "all" && s.status !== statusFilter) return false;
        if (q && !`${s.customerName} ${s.sessionCode} ${s.issue} ${s.tool}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.remoteSessions, statusFilter, query]);
  const pager = usePagination(filtered, 6, `${statusFilter}|${query}`);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    const res = await ws.run(() => createRemoteSession(form), { success: "Remote session logged" });
    setCreating(false);
    if (res.ok) setForm(blank);
  }

  async function setStatus(s: RemoteSession, status: RemoteStatus) {
    setUpdating(s.id);
    await ws.run(() => updateRemoteSession(s.id, { status }), { success: `Session marked ${status.toLowerCase()}` });
    setUpdating(null);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deleteRemoteSession(toDelete.id), { success: "Session removed" });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  const valid = form.customerId && form.sessionCode.trim().length >= 3 && form.issue.trim().length >= 3;

  return (
    <Card>
      <CardHeader
        title="Remote support sessions"
        subtitle="Log AnyDesk / TeamViewer / Quick Assist sessions against the customer"
        icon={<MonitorSmartphone className="h-4 w-4" />}
      />
      {customers.length === 0 ? (
        <p className="border-b border-slate-100 px-5 py-3 text-xs text-slate-500">Add a customer in the Customers tab before logging a remote session.</p>
      ) : (
        <form onSubmit={create} className="space-y-3 border-b border-slate-100 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer" required>
              <Select value={form.customerId} onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))} required>
                <option value="">Select a customer…</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tool">
                <Select value={form.tool} onChange={(e) => setForm((f) => ({ ...f, tool: e.target.value as RemoteTool }))}>
                  {REMOTE_TOOLS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Status">
                <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as RemoteStatus }))}>
                  {REMOTE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <Field label="Session ID / code" required>
              <Input
                value={form.sessionCode}
                onChange={(e) => setForm((f) => ({ ...f, sessionCode: e.target.value }))}
                maxLength={60}
                className="font-mono"
                required
              />
            </Field>
            <Field label="Issue" required>
              <Input value={form.issue} onChange={(e) => setForm((f) => ({ ...f, issue: e.target.value }))} maxLength={2000} required />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" icon={<Plus className="h-3.5 w-3.5" />} loading={creating} disabled={!valid}>
              Log session
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2 px-5 pt-3">
        <SearchInput value={query} onChange={setQuery} placeholder="Search sessions…" className="min-w-[180px] flex-1" />
        <Select aria-label="Session status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | RemoteStatus)} className="w-auto">
          <option value="all">All statuses</option>
          {REMOTE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>
      <div className="p-4">
        {data.remoteSessions.length === 0 ? (
          <EmptyState icon={<MonitorSmartphone className="h-6 w-6" />} title="No remote sessions logged" />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<MonitorSmartphone className="h-6 w-6" />} title="No sessions match" />
        ) : (
          <>
            <ul className="space-y-2">
              {pager.pageItems.map((s) => {
                const manage = canManage(s);
                return (
                  <li key={s.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900">{s.customerName}</span>
                          <Badge tone="indigo">{s.tool}</Badge>
                          <span className="font-mono text-[11px] text-slate-500">{s.sessionCode}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{s.issue}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {s.agentId ? (data.agents.find((a) => a.id === s.agentId)?.fullName ?? s.agentName) : s.agentName} ·{" "}
                          <span title={formatDateTime(s.createdAt)}>{formatRelative(s.createdAt, now)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {manage ? (
                          <Select
                            aria-label={`Status for session ${s.sessionCode}`}
                            value={s.status}
                            disabled={updating === s.id}
                            onChange={(e) => setStatus(s, e.target.value as RemoteStatus)}
                            className="h-8 w-auto text-xs"
                          >
                            {REMOTE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Badge tone={remoteTone(s.status)}>{s.status}</Badge>
                        )}
                        {manage && (
                          <IconButton label="Delete session" onClick={() => setToDelete(s)} className="hover:text-rose-600">
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination className="mt-3" page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
          </>
        )}
      </div>
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete remote session record?"
        message={`The log entry for ${toDelete?.customerName ?? "this customer"} (${toDelete?.sessionCode ?? ""}) will be removed.`}
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  );
}

// ================================================================== Password-reset KYC log

function PasswordResetLog() {
  const ws = useWorkspace();
  const { data, me, isTeamLead, now } = ws;
  const customers = useMemo(() => [...data.customers].sort((a, b) => a.name.localeCompare(b.name)), [data.customers]);
  const blank = { customerId: "", verifiedBy: VERIFICATION_METHODS[0]!, status: "Pending Verification" as ResetStatus };
  const [form, setForm] = useState(blank);
  const [creating, setCreating] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | ResetStatus>("all");
  const [query, setQuery] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<PasswordResetRequest | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canEdit = (r: PasswordResetRequest) => r.requestedBy === me.id || isTeamLead;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.passwordResets
      .filter((r) => {
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (q && !`${r.customerName} ${r.email} ${r.verifiedBy}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.passwordResets, statusFilter, query]);
  const pager = usePagination(filtered, 6, `${statusFilter}|${query}`);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    const res = await ws.run(() => createPasswordReset(form), { success: "Reset request logged" });
    setCreating(false);
    if (res.ok) setForm(blank);
  }

  async function setStatus(r: PasswordResetRequest, status: ResetStatus) {
    setUpdating(r.id);
    await ws.run(() => updatePasswordReset(r.id, status), { success: `Marked ${status.toLowerCase()}` });
    setUpdating(null);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deletePasswordReset(toDelete.id), { success: "Log entry deleted" });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  const valid = form.customerId && form.verifiedBy.trim().length >= 3;

  return (
    <Card>
      <CardHeader
        title="Customer password-reset log"
        subtitle="Audit trail of KYC checks for resets performed in the customer's own system — OneDesk does not reset external passwords"
        icon={<KeyRound className="h-4 w-4" />}
      />
      {customers.length === 0 ? (
        <p className="border-b border-slate-100 px-5 py-3 text-xs text-slate-500">Add a customer in the Customers tab before logging a reset request.</p>
      ) : (
        <form onSubmit={create} className="space-y-3 border-b border-slate-100 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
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
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ResetStatus }))}>
                {RESET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Verification method" required hint="How was the customer's identity verified? Pick one or type your own.">
            <Input
              list="verification-methods"
              value={form.verifiedBy}
              onChange={(e) => setForm((f) => ({ ...f, verifiedBy: e.target.value }))}
              maxLength={200}
              required
            />
          </Field>
          <datalist id="verification-methods">
            {VERIFICATION_METHODS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <div className="flex justify-end">
            <Button type="submit" icon={<Plus className="h-3.5 w-3.5" />} loading={creating} disabled={!valid}>
              Log request
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2 px-5 pt-3">
        <SearchInput value={query} onChange={setQuery} placeholder="Search by customer or email…" className="min-w-[180px] flex-1" />
        <Select aria-label="Reset status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | ResetStatus)} className="w-auto">
          <option value="all">All statuses</option>
          {RESET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>
      <div className="p-4">
        {data.passwordResets.length === 0 ? (
          <EmptyState icon={<KeyRound className="h-6 w-6" />} title="No reset requests logged" />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<KeyRound className="h-6 w-6" />} title="No requests match" />
        ) : (
          <>
            <ul className="space-y-2">
              {pager.pageItems.map((r) => (
                <li key={r.id} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">{r.customerName}</div>
                      <div className="text-xs text-slate-500">{r.email}</div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Verified via <span className="font-medium text-slate-700">{r.verifiedBy}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {r.requestedBy ? (data.agents.find((a) => a.id === r.requestedBy)?.fullName ?? "Former agent") : "Unknown agent"} ·{" "}
                        <span title={formatDateTime(r.createdAt)}>{formatRelative(r.createdAt, now)}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {canEdit(r) ? (
                        <Select
                          aria-label={`Status for ${r.customerName}`}
                          value={r.status}
                          disabled={updating === r.id}
                          onChange={(e) => setStatus(r, e.target.value as ResetStatus)}
                          className="h-8 w-auto text-xs"
                        >
                          {RESET_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Badge tone={resetTone(r.status)}>{r.status}</Badge>
                      )}
                      {isTeamLead && (
                        <IconButton label="Delete log entry" onClick={() => setToDelete(r)} className="hover:text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <Pagination className="mt-3" page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
          </>
        )}
      </div>
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete reset log entry?"
        message="Removing KYC audit entries should be rare. This cannot be undone."
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  );
}
