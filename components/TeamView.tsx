"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, History, Lock, Pencil, Power, Save, ShieldCheck, Trash2, UserCheck, UserPlus, Users, X } from "lucide-react";
import { getAuditLog } from "@/app/actions/audit";
import { approveAgent, deleteRegistration, inviteAgent, rejectAgent, setAgentActive, updateAgent, updateSlaPolicy } from "@/app/actions/team";
import {
  AGENT_ROLES,
  AUDIT_LABELS,
  PRIORITIES,
  ROLE_LABELS,
  type AgentProfile,
  type AgentRole,
  type AgentStatus,
  type AuditAction,
  type AuditEntry,
  type TicketPriority,
} from "@/lib/types";
import { cn, formatDate, formatRelative, humanMinutes } from "@/lib/format";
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
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  SortButton,
  StatCard,
  priorityTone,
  usePagination,
} from "./ui";
import { ExportButton } from "./ExportButton";
import { useWorkspace } from "./workspace-context";

type AccountState = "active" | "invited" | "awaiting" | "rejected" | "deactivated";

function accountState(a: AgentProfile): AccountState {
  if (a.approvalStatus === "pending") return "awaiting";
  if (a.approvalStatus === "rejected") return "rejected";
  if (!a.isActive) return "deactivated";
  return a.passwordSet ? "active" : "invited";
}

const STATE_META: Record<AccountState, { label: string; tone: "emerald" | "amber" | "slate" | "rose" }> = {
  active: { label: "Active", tone: "emerald" },
  awaiting: { label: "Awaiting approval", tone: "amber" },
  invited: { label: "Invited, not signed in", tone: "amber" },
  rejected: { label: "Rejected", tone: "rose" },
  deactivated: { label: "Deactivated", tone: "slate" },
};

// ---------------------------------------------------------------- registration requests

function RequestRow({
  agent,
  now,
  onReject,
}: {
  agent: AgentProfile;
  now: number;
  onReject: (a: AgentProfile) => void;
}) {
  const ws = useWorkspace();
  const [role, setRole] = useState<AgentRole>("cx");
  const [busy, setBusy] = useState(false);

  const approve = async () => {
    setBusy(true);
    await ws.run(() => approveAgent(agent.id, role), {
      success: `${agent.fullName} approved as ${ROLE_LABELS[role]}. They now have access.`,
    });
    setBusy(false);
  };

  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3">
      <Avatar name={agent.fullName} size="sm" />
      <div className="min-w-0 flex-1 basis-56">
        <div className="truncate text-sm font-semibold text-slate-800">{agent.fullName}</div>
        <div className="truncate text-xs text-slate-500">
          {agent.email}
          {agent.phone ? ` · ${agent.phone}` : ""}
        </div>
        <div className="text-[11px] text-slate-400" title={agent.createdAt}>
          Registered {formatRelative(agent.createdAt, now)}
        </div>
      </div>
      <Select
        value={role}
        onChange={(e) => setRole(e.target.value as AgentRole)}
        className="w-44"
        aria-label={`Role for ${agent.fullName}`}
        disabled={busy}
      >
        {AGENT_ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </Select>
      <div className="flex gap-2">
        <Button size="sm" variant="success" loading={busy} icon={<Check className="h-3.5 w-3.5" />} onClick={approve}>
          Approve
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} icon={<X className="h-3.5 w-3.5" />} onClick={() => onReject(agent)}>
          Reject
        </Button>
      </div>
    </li>
  );
}

const STATUS_TONE: Record<AgentStatus, "emerald" | "indigo" | "amber" | "rose" | "slate"> = {
  Online: "emerald",
  "On Call": "indigo",
  Break: "amber",
  Busy: "rose",
  Offline: "slate",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------- invite

function InviteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<AgentRole>("cx");
  const [department, setDepartment] = useState("");
  const [shift, setShift] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const errors = {
    email: !EMAIL_RE.test(email.trim()) ? "Enter a valid work email." : null,
    fullName: fullName.trim().length < 2 ? "Full name is required." : null,
  };

  const reset = () => {
    setEmail("");
    setFullName("");
    setRole("cx");
    setDepartment("");
    setShift("");
    setSubmitted(false);
  };

  const close = () => {
    if (saving) return;
    reset();
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.email || errors.fullName) return;
    setSaving(true);
    const name = fullName.trim();
    const res = await ws.run(() =>
      inviteAgent({
        email: email.trim(),
        fullName: name,
        role,
        department: department.trim() || undefined,
        shift: shift.trim() || undefined,
      })
    );
    setSaving(false);
    if (!res.ok) return;
    ws.toast.success(
      `${name} added. They can now sign in at /login with this email — a verification code will be emailed.` +
        (res.data.emailed
          ? " A welcome email was also sent."
          : ws.data.features.outboundEmail
            ? " The welcome email couldn't be sent, so let them know directly."
            : " No welcome email was sent (outbound SMTP isn't configured), so let them know directly.")
    );
    reset();
    onClose();
  };

  const show = (err: string | null) => (submitted ? err : null);

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add an agent"
      description="Optional shortcut: pre-approves a work email. They activate it from the sign-in page with an emailed code (needs email delivery set up). Most people can simply register themselves and wait for your approval."
    >
      <form id="invite-agent" onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Work email" required error={show(errors.email)}>
          <Input type="email" autoComplete="off" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
        </Field>
        <Field label="Full name" required error={show(errors.fullName)}>
          <Input value={fullName} maxLength={120} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Role" required hint={role === "tl" ? "Team Leaders can manage agents, QA audits and SLA policies." : undefined}>
          <Select value={role} onChange={(e) => setRole(e.target.value as AgentRole)}>
            {AGENT_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Department">
            <Input value={department} maxLength={120} onChange={(e) => setDepartment(e.target.value)} />
          </Field>
          <Field label="Shift">
            <Input value={shift} maxLength={120} onChange={(e) => setShift(e.target.value)} placeholder="e.g. 09:00–18:00 IST" />
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} icon={<UserPlus className="h-3.5 w-3.5" />}>
            Add agent
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- edit

function EditAgentForm({ agent, onDone }: { agent: AgentProfile; onDone: () => void }) {
  const ws = useWorkspace();
  const isSelf = agent.id === ws.me.id;
  const [fullName, setFullName] = useState(agent.fullName);
  const [role, setRole] = useState<AgentRole>(agent.role);
  const [department, setDepartment] = useState(agent.department ?? "");
  const [employeeId, setEmployeeId] = useState(agent.employeeId ?? "");
  const [shift, setShift] = useState(agent.shift ?? "");
  const [saving, setSaving] = useState(false);
  const nameError = fullName.trim().length < 2 ? "Full name is required." : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameError) return;
    setSaving(true);
    const res = await ws.run(
      () =>
        updateAgent(agent.id, {
          fullName: fullName.trim(),
          role,
          department: department.trim(),
          employeeId: employeeId.trim(),
          shift: shift.trim(),
        }),
      { success: "Agent updated." }
    );
    setSaving(false);
    if (res.ok) onDone();
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Field label="Email" hint="Agents sign in with this email. It can't be changed here.">
        <Input value={agent.email} disabled />
      </Field>
      <Field label="Full name" required error={nameError}>
        <Input value={fullName} maxLength={120} onChange={(e) => setFullName(e.target.value)} />
      </Field>
      <Field label="Role" hint={isSelf ? "You can't change your own role. Ask another Team Leader." : undefined}>
        <Select value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as AgentRole)}>
          {AGENT_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Employee ID">
          <Input value={employeeId} maxLength={40} onChange={(e) => setEmployeeId(e.target.value)} />
        </Field>
        <Field label="Department">
          <Input value={department} maxLength={120} onChange={(e) => setDepartment(e.target.value)} />
        </Field>
        <Field label="Shift">
          <Input value={shift} maxLength={120} onChange={(e) => setShift(e.target.value)} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!!nameError}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- SLA policy

function SlaRow({ priority, minutes }: { priority: TicketPriority; minutes: number | null }) {
  const ws = useWorkspace();
  const [value, setValue] = useState(minutes != null ? String(minutes) : "");
  const [saving, setSaving] = useState(false);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 5 && n <= 60 * 24 * 30;
  const dirty = minutes == null || n !== minutes;

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    await ws.run(() => updateSlaPolicy(priority, n), { success: `${priority} SLA set to ${humanMinutes(n)}.` });
    setSaving(false);
  };

  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3">
      <Badge tone={priorityTone(priority)} className="w-20 justify-center">
        {priority}
      </Badge>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={5}
          max={60 * 24 * 30}
          step={5}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
          className="w-24 tabular-nums"
          aria-label={`${priority} resolution target in minutes`}
          disabled={minutes == null}
        />
        <span className="text-xs text-slate-500">min</span>
      </div>
      <span className={cn("text-xs tabular-nums", valid ? "text-slate-500" : "text-rose-600")}>
        {minutes == null ? "Policy row missing — apply the latest migration." : valid ? `= ${humanMinutes(n)}` : "5 min – 30 days"}
      </span>
      <Button
        size="xs"
        variant={dirty && valid ? "primary" : "secondary"}
        className="ml-auto"
        icon={<Save className="h-3 w-3" />}
        disabled={!dirty || !valid || minutes == null}
        loading={saving}
        onClick={save}
      >
        Save
      </Button>
    </li>
  );
}

// ---------------------------------------------------------------- audit log

function roleName(v: unknown): string {
  return typeof v === "string" && v in ROLE_LABELS ? ROLE_LABELS[v as AgentRole] : String(v ?? "?");
}

function auditDetail(e: AuditEntry): string {
  const d = e.details;
  switch (e.action) {
    case "account.approved":
      return `as ${roleName(d.role)}${d.email ? ` · ${String(d.email)}` : ""}`;
    case "account.role_changed":
      return `${roleName(d.from)} → ${roleName(d.to)}`;
    case "account.invited":
      return `${roleName(d.role)}${d.email ? ` · ${String(d.email)}` : ""}`;
    case "sla.updated":
      return `${String(d.minutes ?? "?")} min`;
    case "ticket.deleted":
      return [d.subject, d.customer].filter(Boolean).map(String).join(" · ");
    default:
      return d.email ? String(d.email) : "";
  }
}

function auditTone(action: string): "emerald" | "rose" | "amber" | "slate" | "indigo" {
  if (action === "account.approved" || action === "account.activated") return "emerald";
  if (action.endsWith("deleted") || action === "account.rejected" || action === "account.deactivated") return "rose";
  if (action === "account.registered" || action === "account.invited") return "amber";
  if (action === "account.role_changed" || action === "sla.updated") return "indigo";
  return "slate";
}

function AuditLogCard() {
  const { now } = useWorkspace();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((before: string | null, res: Awaited<ReturnType<typeof getAuditLog>>) => {
    if (!res.ok) {
      setError(res.error);
    } else {
      setError(null);
      setEntries((prev) => (before ? [...prev, ...res.data.entries] : res.data.entries));
      setHasMore(res.data.hasMore);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getAuditLog({ before: null }).then((res) => {
      if (!cancelled) apply(null, res);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const reload = async () => {
    setLoading(true);
    apply(null, await getAuditLog({ before: null }));
  };

  const more = async () => {
    setLoading(true);
    const before = entries[entries.length - 1]?.createdAt ?? null;
    apply(before, await getAuditLog({ before }));
  };

  return (
    <Card className="mt-5">
      <CardHeader
        title="Audit log"
        subtitle="Who approved, rejected, changed or deleted what — newest first. Only Team Leaders can see this, and entries can't be edited."
        icon={<History className="h-4 w-4" />}
        actions={
          <>
            <ExportButton
              filename="audit-log"
              rows={entries}
              columns={[
                { header: "When", value: (e) => e.createdAt },
                { header: "Who", value: (e) => e.actorName },
                { header: "Action", value: (e) => AUDIT_LABELS[e.action as AuditAction] ?? e.action },
                { header: "Target", value: (e) => e.targetLabel ?? "" },
                { header: "Details", value: (e) => auditDetail(e) },
              ]}
            />
            <Button size="sm" variant="secondary" onClick={reload} loading={loading && entries.length > 0}>
              Refresh
            </Button>
          </>
        }
      />
      {error ? (
        <div className="p-5">
          <Notice tone="rose">{error}</Notice>
        </div>
      ) : loading && entries.length === 0 ? (
        <div className="px-5 py-6 text-xs text-slate-500">Loading…</div>
      ) : entries.length === 0 ? (
        <EmptyState icon={<History className="h-5 w-5" />} title="No activity recorded yet" description="Approvals, role changes, deactivations, SLA edits and deletions will appear here." />
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {entries.map((e) => {
              const detail = auditDetail(e);
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-xs">
                  <Badge tone={auditTone(e.action)} className="w-44 justify-center">
                    {AUDIT_LABELS[e.action as AuditAction] ?? e.action}
                  </Badge>
                  <span className="min-w-0 flex-1 basis-60 text-slate-700">
                    <span className="font-semibold text-slate-900">{e.actorName}</span>
                    {e.targetLabel ? (
                      <>
                        {" "}
                        → <span className="font-semibold">{e.targetLabel}</span>
                      </>
                    ) : null}
                    {detail ? <span className="text-slate-500"> · {detail}</span> : null}
                  </span>
                  <span className="shrink-0 text-slate-400" title={e.createdAt}>
                    {formatRelative(e.createdAt, now)}
                  </span>
                </li>
              );
            })}
          </ul>
          {hasMore && (
            <div className="border-t border-slate-100 px-5 py-3 text-center">
              <Button size="sm" variant="secondary" onClick={more} loading={loading}>
                Load older entries
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- view

type SortKey = "name" | "role" | "lastSeen";

export function TeamView() {
  const ws = useWorkspace();
  const { data, me, isTeamLead, now } = ws;

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | AgentRole>("all");
  const [stateFilter, setStateFilter] = useState<"all" | AccountState>("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<AgentProfile | null>(null);
  const [toggling, setToggling] = useState<AgentProfile | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [rejecting, setRejecting] = useState<AgentProfile | null>(null);
  const [deleting, setDeleting] = useState<AgentProfile | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  const counts = useMemo(() => {
    const c = { active: 0, invited: 0, awaiting: 0, rejected: 0, deactivated: 0, online: 0 };
    for (const a of data.agents) {
      c[accountState(a)]++;
      if (a.isActive && a.status !== "Offline") c.online++;
    }
    return c;
  }, [data.agents]);

  const requests = useMemo(
    () => data.agents.filter((a) => a.approvalStatus === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [data.agents]
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.agents.filter(
      (a) =>
        (roleFilter === "all" || a.role === roleFilter) &&
        (stateFilter === "all" || accountState(a) === stateFilter) &&
        (!q ||
          a.fullName.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          (a.employeeId ?? "").toLowerCase().includes(q) ||
          (a.department ?? "").toLowerCase().includes(q))
    );
    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "role") return dir * ROLE_LABELS[a.role].localeCompare(ROLE_LABELS[b.role]) || a.fullName.localeCompare(b.fullName);
      if (sortKey === "lastSeen") return dir * (a.lastSeenAt ?? "").localeCompare(b.lastSeenAt ?? "");
      return dir * a.fullName.localeCompare(b.fullName);
    });
  }, [data.agents, query, roleFilter, stateFilter, sortKey, sortDir]);

  const pager = usePagination(rows, 15, `${query}|${roleFilter}|${stateFilter}|${sortKey}|${sortDir}`);

  const policies = useMemo(() => new Map(data.slaPolicies.map((p) => [p.priority, p.resolutionMinutes])), [data.slaPolicies]);

  if (!isTeamLead) {
    return (
      <Card className="mx-auto max-w-lg">
        <EmptyState icon={<Lock className="h-5 w-5" />} title="Team Leaders only" description="Ask a Team Leader to add agents or change roles." />
      </Card>
    );
  }

  const onSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "lastSeen" ? "desc" : "asc");
    }
  };

  const confirmToggle = async () => {
    if (!toggling) return;
    setToggleBusy(true);
    const activate = !toggling.isActive;
    const res = await ws.run(() => setAgentActive(toggling.id, activate), {
      success: activate ? `${toggling.fullName} reactivated.` : `${toggling.fullName} deactivated and signed out.`,
    });
    setToggleBusy(false);
    if (res.ok) setToggling(null);
  };

  const confirmReject = async () => {
    if (!rejecting) return;
    setReviewBusy(true);
    const res = await ws.run(() => rejectAgent(rejecting.id), { success: `${rejecting.fullName}'s registration was rejected.` });
    setReviewBusy(false);
    if (res.ok) setRejecting(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setReviewBusy(true);
    const res = await ws.run(() => deleteRegistration(deleting.id), { success: "Registration deleted." });
    setReviewBusy(false);
    if (res.ok) setDeleting(null);
  };

  const approveRejected = async (a: AgentProfile) => {
    await ws.run(() => approveAgent(a.id, "cx"), { success: `${a.fullName} approved as ${ROLE_LABELS.cx}. Change the role from Edit if needed.` });
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Team"
        subtitle="Manage who can access BPO OneDesk, their roles and the ticket SLA policy."
        actions={
          <Button icon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setInviteOpen(true)}>
            Add agent
          </Button>
        }
      />

      {requests.length > 0 && (
        <Card className="mb-5 border-amber-200 ring-1 ring-amber-100">
          <CardHeader
            title={`Registration requests (${requests.length})`}
            subtitle="These people created an account and are waiting for you. They can't see any workspace data until you approve them and choose a role."
            icon={<UserCheck className="h-4 w-4" />}
          />
          <ul className="divide-y divide-slate-100">
            {requests.map((a) => (
              <RequestRow key={a.id} agent={a} now={now} onReject={setRejecting} />
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Active" value={counts.active} tone="emerald" icon={<ShieldCheck className="h-3.5 w-3.5" />} onClick={() => setStateFilter("active")} />
        <StatCard label="Awaiting approval" value={counts.awaiting} tone="amber" icon={<UserCheck className="h-3.5 w-3.5" />} onClick={() => setStateFilter("awaiting")} />
        <StatCard label="Invited" value={counts.invited} sub="Not signed in yet" tone="amber" icon={<Clock className="h-3.5 w-3.5" />} onClick={() => setStateFilter("invited")} />
        <StatCard label="Deactivated" value={counts.deactivated} tone="slate" icon={<Power className="h-3.5 w-3.5" />} onClick={() => setStateFilter("deactivated")} />
        <StatCard label="Online now" value={counts.online} sub="Not Offline" tone="indigo" icon={<Users className="h-3.5 w-3.5" />} />
      </div>

      <Card className="mt-5">
        <CardHeader
          title="Agents"
          subtitle={`${rows.length} of ${data.agents.length}`}
          icon={<Users className="h-4 w-4" />}
          actions={
            <>
              <ExportButton
                filename="agents"
                rows={rows}
                columns={[
                  { header: "Name", value: (a) => a.fullName },
                  { header: "Email", value: (a) => a.email },
                  { header: "Role", value: (a) => ROLE_LABELS[a.role] },
                  { header: "Account state", value: (a) => STATE_META[accountState(a)].label },
                  { header: "Department", value: (a) => a.department },
                  { header: "Employee ID", value: (a) => a.employeeId },
                  { header: "Shift", value: (a) => a.shift },
                  { header: "Phone", value: (a) => a.phone },
                  { header: "Registered", value: (a) => a.createdAt },
                  { header: "Last seen", value: (a) => a.lastSeenAt },
                ]}
              />
              <SearchInput value={query} onChange={setQuery} placeholder="Search name, email, ID…" className="w-56" />
              <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | AgentRole)} className="w-40" aria-label="Filter by role">
                <option value="all">All roles</option>
                {AGENT_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
              <Select value={stateFilter} onChange={(e) => setStateFilter(e.target.value as "all" | AccountState)} className="w-44" aria-label="Filter by account state">
                <option value="all">All accounts</option>
                {(Object.keys(STATE_META) as AccountState[]).map((s) => (
                  <option key={s} value={s}>
                    {STATE_META[s].label}
                  </option>
                ))}
              </Select>
            </>
          }
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title={data.agents.length === 0 ? "No agents yet" : "No agents match these filters"}
            description={data.agents.length === 0 ? "Add an agent, or approve people who register on the sign-in page." : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] uppercase tracking-wide">
                <tr>
                  <th className="px-5 py-2.5">
                    <SortButton label="Agent" sortKey="name" current={sortKey} dir={sortDir} onSort={onSort} />
                  </th>
                  <th className="px-3 py-2.5">
                    <SortButton label="Role" sortKey="role" current={sortKey} dir={sortDir} onSort={onSort} />
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-slate-500">Department</th>
                  <th className="px-3 py-2.5 font-semibold text-slate-500">Employee ID</th>
                  <th className="px-3 py-2.5 font-semibold text-slate-500">Status</th>
                  <th className="px-3 py-2.5">
                    <SortButton label="Last seen" sortKey="lastSeen" current={sortKey} dir={sortDir} onSort={onSort} />
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-slate-500">Account</th>
                  <th className="px-5 py-2.5 text-right font-semibold text-slate-500">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pager.pageItems.map((a) => {
                  const st = accountState(a);
                  const isSelf = a.id === me.id;
                  return (
                    <tr key={a.id} className={cn("hover:bg-slate-50/60", !a.isActive && "opacity-60")}>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={a.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-800">
                              {a.fullName}
                              {isSelf && <span className="ml-1 font-normal text-slate-400">(you)</span>}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">{a.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={a.role === "tl" ? "indigo" : "slate"}>{ROLE_LABELS[a.role]}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{a.department || "—"}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">{a.employeeId || "—"}</td>
                      <td className="px-3 py-2.5">
                        {a.isActive ? <Badge tone={STATUS_TONE[a.status] ?? "slate"}>{a.status}</Badge> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600" title={a.lastSeenAt ?? undefined}>
                        {a.lastSeenAt ? formatRelative(a.lastSeenAt, now) : st === "invited" || st === "awaiting" ? "Never signed in" : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={STATE_META[st].tone}>{STATE_META[st].label}</Badge>
                        <div className="mt-0.5 text-[10px] text-slate-400">Since {formatDate(a.createdAt)}</div>
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="flex justify-end gap-1">
                          <IconButton label={`Edit ${a.fullName}`} onClick={() => setEditing(a)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </IconButton>
                          {st === "rejected" && (
                            <IconButton label={`Approve ${a.fullName}`} onClick={() => approveRejected(a)} className="hover:text-emerald-600">
                              <Check className="h-3.5 w-3.5" />
                            </IconButton>
                          )}
                          {(st === "rejected" || st === "awaiting") && !isSelf && (
                            <IconButton label={`Delete registration of ${a.fullName}`} onClick={() => setDeleting(a)} className="hover:text-rose-600">
                              <Trash2 className="h-3.5 w-3.5" />
                            </IconButton>
                          )}
                          {!isSelf && st !== "rejected" && st !== "awaiting" && (
                            <IconButton
                              label={a.isActive ? `Deactivate ${a.fullName}` : `Reactivate ${a.fullName}`}
                              onClick={() => setToggling(a)}
                              className={a.isActive ? "hover:text-rose-600" : "hover:text-emerald-600"}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </IconButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={pager.page}
          pageCount={pager.pageCount}
          total={pager.total}
          pageSize={pager.pageSize}
          onChange={pager.setPage}
          className="border-t border-slate-100 px-5 py-2.5"
        />
      </Card>

      <Card className="mt-5 max-w-3xl">
        <CardHeader
          title="SLA policy"
          subtitle="Resolution target per priority. Applies when a ticket is created or its priority changes — existing due times aren't recalculated."
          icon={<Clock className="h-4 w-4" />}
        />
        <ul className="divide-y divide-slate-100">
          {PRIORITIES.slice()
            .reverse()
            .map((p) => {
              const minutes = policies.get(p) ?? null;
              return <SlaRow key={`${p}-${minutes ?? "none"}`} priority={p} minutes={minutes} />;
            })}
        </ul>
      </Card>

      <AuditLogCard />

      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} />

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit agent" description={editing?.email}>
        {editing && <EditAgentForm key={editing.id} agent={editing} onDone={() => setEditing(null)} />}
      </Modal>

      <ConfirmDialog
        open={!!rejecting}
        title={`Reject ${rejecting?.fullName ?? ""}?`}
        message="They won't be able to use the workspace. You can approve the request later from the Agents list, or delete it to let them register again."
        confirmLabel="Reject"
        tone="danger"
        loading={reviewBusy}
        onConfirm={confirmReject}
        onCancel={() => setRejecting(null)}
      />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete registration of ${deleting?.fullName ?? ""}?`}
        message="This permanently removes the account so the email can be used to register again. It can't be undone."
        confirmLabel="Delete"
        tone="danger"
        loading={reviewBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={!!toggling}
        title={toggling?.isActive ? `Deactivate ${toggling.fullName}?` : `Reactivate ${toggling?.fullName ?? ""}?`}
        message={
          toggling?.isActive
            ? "They'll be signed out and blocked from signing in or accessing any workspace data. Their history (tickets, calls, audits) is kept."
            : "They'll be able to sign in again with their existing password (or verify by email if they never set one)."
        }
        confirmLabel={toggling?.isActive ? "Deactivate" : "Reactivate"}
        tone={toggling?.isActive ? "danger" : "primary"}
        loading={toggleBusy}
        onConfirm={confirmToggle}
        onCancel={() => setToggling(null)}
      />
    </div>
  );
}
