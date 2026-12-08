"use client";

import React, { useMemo, useState } from "react";
import { ClipboardCheck, Network, Pencil, Plus, Star, Trash2, TrendingUp } from "lucide-react";
import { createQaAudit, deleteQaAudit, updateQaAudit, type QaAuditInput } from "@/app/actions/qa";
import { AGENT_ROLES, QA_REFERENCE_TYPES, ROLE_LABELS, type QaAudit, type QaReferenceType } from "@/lib/types";
import { agentName, cn, formatDate, formatDateTime } from "@/lib/format";
import type { CsvColumn } from "@/lib/csv";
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
  IconButton,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  Textarea,
  usePagination,
} from "./ui";
import { useWorkspace } from "./workspace-context";

const SCORE_FIELDS = [
  { key: "greetingScore", label: "Greeting & opening", max: 20 },
  { key: "kycScore", label: "Verification (KYC)", max: 20 },
  { key: "sopScore", label: "SOP adherence", max: 25 },
  { key: "communicationScore", label: "Communication", max: 20 },
  { key: "dispositionScore", label: "Disposition & closing", max: 15 },
] as const;

type ScoreKey = (typeof SCORE_FIELDS)[number]["key"];

type Band = "all" | "excellent" | "good" | "coaching";
const BANDS: Array<{ value: Band; label: string }> = [
  { value: "all", label: "All scores" },
  { value: "excellent", label: "Excellent (90+)" },
  { value: "good", label: "Good (75–89)" },
  { value: "coaching", label: "Needs coaching (<75)" },
];

function inBand(score: number, band: Band) {
  if (band === "excellent") return score >= 90;
  if (band === "good") return score >= 75 && score < 90;
  if (band === "coaching") return score < 75;
  return true;
}

function scoreTone(score: number): "emerald" | "sky" | "amber" | "rose" {
  return score >= 90 ? "emerald" : score >= 75 ? "sky" : score >= 60 ? "amber" : "rose";
}

interface Draft {
  agentId: string;
  referenceType: QaReferenceType;
  referenceId: string;
  scores: Record<ScoreKey, string>;
  feedback: string;
}

function emptyDraft(): Draft {
  return {
    agentId: "",
    referenceType: "Ticket",
    referenceId: "",
    scores: { greetingScore: "", kycScore: "", sopScore: "", communicationScore: "", dispositionScore: "" },
    feedback: "",
  };
}

function draftFrom(a: QaAudit): Draft {
  return {
    agentId: a.agentId,
    referenceType: a.referenceType,
    referenceId: a.referenceId,
    scores: {
      greetingScore: String(a.greetingScore),
      kycScore: String(a.kycScore),
      sopScore: String(a.sopScore),
      communicationScore: String(a.communicationScore),
      dispositionScore: String(a.dispositionScore),
    },
    feedback: a.feedback,
  };
}

function scoreError(raw: string, max: number): string | null {
  if (raw.trim() === "") return "Required";
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > max) return `0–${max}`;
  return null;
}

// ---------------------------------------------------------------- scorecard form

function AuditForm({
  initial,
  lockAgent,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Draft;
  lockAgent?: boolean;
  submitLabel: string;
  onSubmit: (input: QaAuditInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const { data, me } = useWorkspace();
  const [draft, setDraft] = useState<Draft>(initial);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const agents = useMemo(
    () => data.agents.filter((a) => a.isActive && a.id !== me.id).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [data.agents, me.id]
  );

  const suggestions = useMemo(() => {
    const forAgent = draft.agentId || null;
    if (draft.referenceType === "Ticket") {
      return data.tickets
        .filter((t) => !forAgent || t.assignedTo === forAgent || t.resolvedBy === forAgent)
        .slice(0, 50)
        .map((t) => ({ value: `#${t.ticketNumber}`, label: `${t.subject} — ${t.customerName}` }));
    }
    if (draft.referenceType === "Call") {
      return data.calls
        .filter((c) => !forAgent || c.agentId === forAgent)
        .slice(0, 50)
        .map((c) => ({ value: c.id, label: `${c.customerName} · ${c.direction} · ${formatDateTime(c.createdAt)}` }));
    }
    return data.conversations
      .filter((c) => c.channel === "email" && (!forAgent || c.assignedTo === forAgent))
      .slice(0, 50)
      .map((c) => ({ value: c.id, label: `${c.subject} — ${c.customerName}` }));
  }, [data.tickets, data.calls, data.conversations, draft.agentId, draft.referenceType]);

  const total = SCORE_FIELDS.reduce((sum, f) => {
    const n = Number(draft.scores[f.key]);
    return sum + (Number.isFinite(n) && n >= 0 ? Math.min(n, f.max) : 0);
  }, 0);

  const errors = {
    agentId: !draft.agentId ? "Select the agent being audited." : null,
    referenceId: !draft.referenceId.trim() ? "Reference is required." : null,
    feedback: draft.feedback.trim().length < 3 ? "Add coaching feedback." : null,
    scores: Object.fromEntries(SCORE_FIELDS.map((f) => [f.key, scoreError(draft.scores[f.key], f.max)])) as Record<
      ScoreKey,
      string | null
    >,
  };
  const valid = !errors.agentId && !errors.referenceId && !errors.feedback && SCORE_FIELDS.every((f) => !errors.scores[f.key]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    setSaving(true);
    const ok = await onSubmit({
      agentId: draft.agentId,
      referenceType: draft.referenceType,
      referenceId: draft.referenceId.trim(),
      greetingScore: Number(draft.scores.greetingScore),
      kycScore: Number(draft.scores.kycScore),
      sopScore: Number(draft.scores.sopScore),
      communicationScore: Number(draft.scores.communicationScore),
      dispositionScore: Number(draft.scores.dispositionScore),
      feedback: draft.feedback.trim(),
    });
    setSaving(false);
    if (ok && !lockAgent) {
      setDraft(emptyDraft());
      setSubmitted(false);
    }
  };

  const show = (err: string | null) => (submitted ? err : null);
  const listId = `qa-ref-${lockAgent ? "edit" : "new"}`;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Agent" required error={show(errors.agentId)} hint={lockAgent ? "The audited agent can't be changed." : undefined}>
          <Select
            value={draft.agentId}
            disabled={lockAgent}
            onChange={(e) => setDraft((d) => ({ ...d, agentId: e.target.value }))}
          >
            <option value="">Select agent…</option>
            {lockAgent && draft.agentId && !agents.some((a) => a.id === draft.agentId) && (
              <option value={draft.agentId}>{agentName(data.agents, draft.agentId)}</option>
            )}
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.fullName} — {ROLE_LABELS[a.role]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Interaction type" required>
          <Select
            value={draft.referenceType}
            onChange={(e) => setDraft((d) => ({ ...d, referenceType: e.target.value as QaReferenceType }))}
          >
            {QA_REFERENCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field
        label="Reference"
        required
        error={show(errors.referenceId)}
        hint={
          suggestions.length > 0
            ? `Pick from ${suggestions.length} recent ${draft.referenceType.toLowerCase()}${suggestions.length === 1 ? "" : "s"} or type an ID.`
            : "Ticket number, call ID or email thread ID."
        }
      >
        <Input
          list={listId}
          value={draft.referenceId}
          maxLength={120}
          placeholder={draft.referenceType === "Ticket" ? "#1024" : "Reference ID"}
          onChange={(e) => setDraft((d) => ({ ...d, referenceId: e.target.value }))}
        />
      </Field>
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </datalist>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">Scorecard</span>
          <Badge tone={scoreTone(total)}>Total {total} / 100</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-5">
          {SCORE_FIELDS.map((f) => (
            <Field key={f.key} label={`${f.label} (/${f.max})`} error={show(errors.scores[f.key])}>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={f.max}
                step={1}
                value={draft.scores[f.key]}
                onChange={(e) => setDraft((d) => ({ ...d, scores: { ...d.scores, [f.key]: e.target.value } }))}
              />
            </Field>
          ))}
        </div>
      </div>

      <Field label="Coaching feedback" required error={show(errors.feedback)}>
        <Textarea
          rows={3}
          maxLength={4000}
          value={draft.feedback}
          placeholder="What went well, what to improve, and the agreed next step."
          onChange={(e) => setDraft((d) => ({ ...d, feedback: e.target.value }))}
        />
      </Field>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={saving} icon={<ClipboardCheck className="h-3.5 w-3.5" />}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- audit list

function AuditList({ audits, showAgent, canManage }: { audits: QaAudit[]; showAgent: boolean; canManage: boolean }) {
  const ws = useWorkspace();
  const [agentFilter, setAgentFilter] = useState("all");
  const [band, setBand] = useState<Band>("all");
  const [editing, setEditing] = useState<QaAudit | null>(null);
  const [deleting, setDeleting] = useState<QaAudit | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const auditedAgents = useMemo(() => {
    const ids = Array.from(new Set(audits.map((a) => a.agentId)));
    return ids.map((id) => ({ id, name: agentName(ws.data.agents, id) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [audits, ws.data.agents]);

  const filtered = useMemo(
    () =>
      audits
        .filter((a) => (agentFilter === "all" || a.agentId === agentFilter) && inBand(a.totalScore, band))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [audits, agentFilter, band]
  );
  const pager = usePagination(filtered, 10, `${agentFilter}|${band}`);

  const exportColumns = useMemo<CsvColumn<QaAudit>[]>(
    () => [
      { header: "Date", value: (a) => a.createdAt },
      { header: "Agent", value: (a) => agentName(ws.data.agents, a.agentId) },
      { header: "Auditor", value: (a) => (a.auditorId ? agentName(ws.data.agents, a.auditorId) : "") },
      { header: "Reference type", value: (a) => a.referenceType },
      { header: "Reference id", value: (a) => a.referenceId },
      { header: "Greeting", value: (a) => a.greetingScore },
      { header: "KYC", value: (a) => a.kycScore },
      { header: "SOP", value: (a) => a.sopScore },
      { header: "Communication", value: (a) => a.communicationScore },
      { header: "Disposition", value: (a) => a.dispositionScore },
      { header: "Total", value: (a) => a.totalScore },
      { header: "Feedback", value: (a) => a.feedback },
    ],
    [ws.data.agents]
  );

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    const res = await ws.run(() => deleteQaAudit(deleting.id), { success: "Audit deleted." });
    setDeleteBusy(false);
    if (res.ok) setDeleting(null);
  };

  return (
    <Card>
      <CardHeader
        title={showAgent ? "Audit history" : "My audits"}
        subtitle={`${filtered.length} audit${filtered.length === 1 ? "" : "s"}`}
        icon={<ClipboardCheck className="h-4 w-4" />}
        actions={
          <>
            <ExportButton filename="qa-audits" rows={filtered} columns={exportColumns} />
            {showAgent && (
              <Select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="w-44" aria-label="Filter by agent">
                <option value="all">All agents</option>
                {auditedAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            )}
            <Select value={band} onChange={(e) => setBand(e.target.value as Band)} className="w-48" aria-label="Filter by score">
              {BANDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </Select>
          </>
        }
      />
      {audits.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No audits yet"
          description={canManage ? "Score an interaction with the scorecard above to start tracking quality." : "Your Team Leader hasn't audited any of your interactions yet."}
        />
      ) : filtered.length === 0 ? (
        <EmptyState title="No audits match these filters" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {pager.pageItems.map((a) => (
            <li key={a.id} className="px-5 py-3.5">
              <div className="flex flex-wrap items-start gap-3">
                <Badge tone={scoreTone(a.totalScore)} className="mt-0.5 text-xs">
                  {a.totalScore}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    {showAgent && <span className="font-semibold text-slate-800">{agentName(ws.data.agents, a.agentId)}</span>}
                    <span className="text-xs text-slate-500">
                      {a.referenceType} <span className="font-mono">{a.referenceId}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {SCORE_FIELDS.map((f) => (
                      <span key={f.key} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {f.label.split(" ")[0]} {a[f.key]}/{f.max}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{a.feedback}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Audited by {agentName(ws.data.agents, a.auditorId, "—")} · {formatDateTime(a.createdAt)}
                  </p>
                </div>
                {canManage && (
                  <div className="flex gap-1">
                    <IconButton label="Edit audit" onClick={() => setEditing(a)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton label="Delete audit" onClick={() => setDeleting(a)} className="hover:text-rose-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={pager.page}
        pageCount={pager.pageCount}
        total={pager.total}
        pageSize={pager.pageSize}
        onChange={pager.setPage}
        className="border-t border-slate-100 px-5 py-2.5"
      />

      {canManage && (
        <>
          <Modal
            open={!!editing}
            onClose={() => setEditing(null)}
            title="Edit audit"
            description={editing ? `${agentName(ws.data.agents, editing.agentId)} · ${formatDate(editing.createdAt)}` : undefined}
            size="lg"
          >
            {editing && (
              <AuditForm
                key={editing.id}
                initial={draftFrom(editing)}
                lockAgent
                submitLabel="Save changes"
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  const res = await ws.run(() => updateQaAudit(editing.id, input), { success: "Audit updated." });
                  if (res.ok) setEditing(null);
                  return res.ok;
                }}
              />
            )}
          </Modal>
          <ConfirmDialog
            open={!!deleting}
            title="Delete this audit?"
            message={
              deleting
                ? `The ${deleting.totalScore}/100 audit for ${agentName(ws.data.agents, deleting.agentId)} will be permanently removed and no longer count toward their QA average.`
                : ""
            }
            loading={deleteBusy}
            onConfirm={confirmDelete}
            onCancel={() => setDeleting(null)}
          />
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- team structure

function TeamStructure() {
  const { data } = useWorkspace();
  const active = data.agents.filter((a) => a.isActive);
  const groups = [...AGENT_ROLES]
    .sort((a, b) => (a === "tl" ? -1 : b === "tl" ? 1 : 0))
    .map((role) => ({ role, members: active.filter((a) => a.role === role) }))
    .filter((g) => g.members.length > 0);

  return (
    <Card>
      <CardHeader title="Team structure" subtitle={`${active.length} active agent${active.length === 1 ? "" : "s"}`} icon={<Network className="h-4 w-4" />} />
      {groups.length === 0 ? (
        <EmptyState title="No active agents" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {groups.map((g) => (
            <li key={g.role} className="px-5 py-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">{ROLE_LABELS[g.role]}</span>
                <Badge tone={g.role === "tl" ? "indigo" : "slate"}>{g.members.length}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {g.members.slice(0, 8).map((m) => (
                  <span key={m.id} title={m.fullName} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-2 text-[11px] text-slate-600 ring-1 ring-slate-200">
                    <Avatar name={m.fullName} size="sm" className="h-5 w-5 text-[8px]" />
                    {m.fullName.split(/\s+/)[0]}
                  </span>
                ))}
                {g.members.length > 8 && <span className="text-[11px] text-slate-500">+{g.members.length - 8} more</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- view

export function QaAuditView() {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const [formOpen, setFormOpen] = useState(true);

  const myAudits = useMemo(
    () => data.qaAudits.filter((a) => a.agentId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.qaAudits, me.id]
  );

  const teamStats = useMemo(() => {
    const list = data.qaAudits;
    const avg = list.length ? list.reduce((s, a) => s + a.totalScore, 0) / list.length : null;
    const coaching = list.filter((a) => a.totalScore < 75).length;
    const agents = new Set(list.map((a) => a.agentId)).size;
    return { count: list.length, avg, coaching, agents };
  }, [data.qaAudits]);

  if (!isTeamLead) {
    const avg = myAudits.length ? myAudits.reduce((s, a) => s + a.totalScore, 0) / myAudits.length : null;
    const best = myAudits.length ? Math.max(...myAudits.map((a) => a.totalScore)) : null;
    const recent = [...myAudits.slice(0, 10)].reverse();
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="My quality scores" subtitle="Audits of your calls, tickets and emails by your Team Leader." />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Audits" value={myAudits.length} icon={<ClipboardCheck className="h-3.5 w-3.5" />} />
          <StatCard label="Average score" value={avg != null ? Math.round(avg) : "—"} tone={avg != null ? scoreTone(avg) : "slate"} icon={<Star className="h-3.5 w-3.5" />} />
          <StatCard label="Latest" value={myAudits[0]?.totalScore ?? "—"} sub={myAudits[0] ? formatDate(myAudits[0].createdAt) : undefined} tone="sky" icon={<TrendingUp className="h-3.5 w-3.5" />} />
          <StatCard label="Best" value={best ?? "—"} tone="emerald" icon={<Star className="h-3.5 w-3.5" />} />
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {recent.length > 1 && (
              <Card>
                <CardHeader title="Score trend" subtitle={`Last ${recent.length} audits, oldest to newest`} icon={<TrendingUp className="h-4 w-4" />} />
                <div className="flex h-36 items-end gap-[2px] px-5 pb-4 pt-6">
                  {recent.map((a) => (
                    <div key={a.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${formatDate(a.createdAt)}: ${a.totalScore}/100`}>
                      <span className="text-[10px] tabular-nums text-slate-500">{a.totalScore}</span>
                      <div
                        className={cn("w-full max-w-[28px] rounded-t-[4px]", a.totalScore >= 75 ? "bg-indigo-500" : "bg-amber-500")}
                        style={{ height: `${Math.max(a.totalScore, 3)}%` }}
                        role="img"
                        aria-label={`${formatDate(a.createdAt)}: ${a.totalScore} out of 100`}
                      />
                    </div>
                  ))}
                </div>
              </Card>
            )}
            <AuditList audits={myAudits} showAgent={false} canManage={false} />
          </div>
          <TeamStructure />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="QA audits"
        subtitle="Score interactions against the five-part quality scorecard and coach your team."
        actions={
          !formOpen ? (
            <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setFormOpen(true)}>
              New audit
            </Button>
          ) : undefined
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Audits" value={teamStats.count} icon={<ClipboardCheck className="h-3.5 w-3.5" />} />
        <StatCard
          label="Team average"
          value={teamStats.avg != null ? Math.round(teamStats.avg) : "—"}
          tone={teamStats.avg != null ? scoreTone(teamStats.avg) : "slate"}
          icon={<Star className="h-3.5 w-3.5" />}
        />
        <StatCard label="Agents audited" value={teamStats.agents} tone="sky" icon={<Network className="h-3.5 w-3.5" />} />
        <StatCard label="Needs coaching" value={teamStats.coaching} sub="Audits under 75" tone={teamStats.coaching > 0 ? "amber" : "emerald"} icon={<TrendingUp className="h-3.5 w-3.5" />} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {formOpen && (
            <Card>
              <CardHeader
                title="New audit"
                subtitle="Scores: greeting 20 · KYC 20 · SOP 25 · communication 20 · disposition 15."
                icon={<ClipboardCheck className="h-4 w-4" />}
                actions={
                  <Button variant="ghost" size="xs" onClick={() => setFormOpen(false)}>
                    Hide
                  </Button>
                }
              />
              <div className="p-5">
                {data.agents.some((a) => a.isActive && a.id !== me.id) ? (
                  <AuditForm
                    initial={emptyDraft()}
                    submitLabel="Submit audit"
                    onSubmit={async (input) => (await ws.run(() => createQaAudit(input), { success: "Audit saved." })).ok}
                  />
                ) : (
                  <EmptyState title="No agents to audit" description="Invite agents from the Team page first." action={<Button variant="secondary" onClick={() => ws.navigate("team")}>Go to Team</Button>} />
                )}
              </div>
            </Card>
          )}
          <AuditList audits={data.qaAudits} showAgent canManage />
        </div>
        <TeamStructure />
      </div>
    </div>
  );
}
