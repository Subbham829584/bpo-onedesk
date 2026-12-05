"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  Lock,
  Mail,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";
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
  Notice,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Spinner,
  Tabs,
  Textarea,
  usePagination,
} from "./ui";
import {
  createNote,
  createSop,
  createTemplate,
  deleteNote,
  deleteSop,
  deleteTemplate,
  setNotePinned,
  updateNote,
  updateSop,
  updateTemplate,
} from "@/app/actions/knowledge";
import { aiAskKnowledgeBase } from "@/app/actions/ai";
import { cn, formatDateTime, formatRelative, splitLines, splitTags } from "@/lib/format";
import { NOTE_TYPES, type EmailTemplate, type NoteItem, type NoteType, type SopArticle } from "@/lib/types";

type Section = "notes" | "kb" | "templates";

const NOTE_LABELS: Record<NoteType, string> = {
  handover: "Shift handover",
  customer: "Customer note",
  personal: "Private",
  process_update: "Process update",
};

const NOTE_TONES: Record<NoteType, "amber" | "sky" | "slate" | "violet"> = {
  handover: "amber",
  customer: "sky",
  personal: "slate",
  process_update: "violet",
};

async function copyText(text: string, toast: { success: (m: string) => void; error: (m: string) => void }, label = "Copied to clipboard") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error("Clipboard access was blocked by the browser.");
  }
}

export function NotesKbView() {
  const { data } = useWorkspace();
  const [section, setSection] = useState<Section>("notes");

  return (
    <div>
      <PageHeader title="Notes & Knowledge" subtitle="Shift notes, standard operating procedures and reusable email templates." />
      <Tabs<Section>
        className="mb-4"
        value={section}
        onChange={setSection}
        options={[
          { value: "notes", label: "Notes", count: data.notes.length },
          { value: "kb", label: "Knowledge base", count: data.sops.length },
          { value: "templates", label: "Email templates", count: data.emailTemplates.length },
        ]}
      />
      {section === "notes" && <NotesPanel />}
      {section === "kb" && <KnowledgePanel />}
      {section === "templates" && <TemplatesPanel />}
    </div>
  );
}

// ================================================================== Notes

function NotesPanel() {
  const ws = useWorkspace();
  const { data, me, isTeamLead, now } = ws;
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | NoteType>("all");
  const [mineOnly, setMineOnly] = useState(false);
  const [editing, setEditing] = useState<NoteItem | "new" | null>(null);
  const [toDelete, setToDelete] = useState<NoteItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState<string | null>(null);

  const canManage = (n: NoteItem) => n.authorId === me.id || (isTeamLead && n.type !== "personal");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.notes
      .filter((n) => {
        if (type !== "all" && n.type !== type) return false;
        if (mineOnly && n.authorId !== me.id) return false;
        if (q && !`${n.title} ${n.content} ${n.author} ${n.customerName ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [data.notes, query, type, mineOnly, me.id]);

  const pager = usePagination(filtered, 12, `${query}|${type}|${mineOnly}`);

  async function togglePin(n: NoteItem) {
    setPinning(n.id);
    await ws.run(() => setNotePinned(n.id, !n.pinned), { success: n.pinned ? "Note unpinned" : "Note pinned" });
    setPinning(null);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deleteNote(toDelete.id), { success: "Note deleted" });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Search notes…" className="min-w-[220px] flex-1" />
          <Select aria-label="Note type" value={type} onChange={(e) => setType(e.target.value as "all" | NoteType)} className="w-auto">
            <option value="all">All types</option>
            {NOTE_TYPES.map((t) => (
              <option key={t} value={t}>
                {NOTE_LABELS[t]}
              </option>
            ))}
          </Select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} className="accent-indigo-600" />
            Written by me
          </label>
          <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
            New note
          </Button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
          <Lock className="h-3 w-3" /> Private notes are visible only to their author. Handover, customer and process notes are shared with the whole team.
        </p>
      </Card>

      {data.notes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<StickyNote className="h-6 w-6" />}
            title="No notes yet"
            description="Write a shift handover, record context about a customer or keep a private reminder."
            action={
              <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
                Write a note
              </Button>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<StickyNote className="h-6 w-6" />} title="No notes match" description="Try a different search or type filter." />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pager.pageItems.map((n) => {
              const ticket = n.ticketId ? data.tickets.find((t) => t.id === n.ticketId) : null;
              const manage = canManage(n);
              return (
                <Card key={n.id} className={cn("flex flex-col p-4", n.pinned && "border-amber-300 ring-1 ring-amber-200")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={NOTE_TONES[n.type]}>
                          {n.type === "personal" && <Lock className="h-3 w-3" />}
                          {NOTE_LABELS[n.type]}
                        </Badge>
                        {n.pinned && (
                          <Badge tone="amber">
                            <Pin className="h-3 w-3" /> Pinned
                          </Badge>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-slate-900">{n.title}</h3>
                    </div>
                    {manage && (
                      <div className="flex shrink-0 items-center">
                        <IconButton label={n.pinned ? "Unpin note" : "Pin note"} onClick={() => togglePin(n)} disabled={pinning === n.id}>
                          {pinning === n.id ? <Spinner className="h-3.5 w-3.5" /> : n.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        </IconButton>
                        <IconButton label="Edit note" onClick={() => setEditing(n)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton label="Delete note" onClick={() => setToDelete(n)} className="hover:text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-6 flex-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">{n.content}</p>
                  {(n.customerId || n.ticketId) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {n.ticketId && (
                        <button
                          type="button"
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                          onClick={() => {
                            ws.openTicket(n.ticketId);
                            ws.navigate("tickets");
                          }}
                        >
                          Ticket {ticket ? `#${ticket.ticketNumber}` : "(not loaded)"}
                        </button>
                      )}
                      {n.customerId && (
                        <button
                          type="button"
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                          onClick={() => {
                            ws.openCustomer(n.customerId);
                            ws.navigate("customers");
                          }}
                        >
                          {n.customerName ?? "Customer"}
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                    {n.author} · <span title={formatDateTime(n.createdAt)}>{formatRelative(n.createdAt, now)}</span>
                    {n.updatedAt !== n.createdAt && " · edited"}
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
        </>
      )}

      <NoteModal note={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete note?"
        message={
          <>
            <strong>{toDelete?.title}</strong> will be permanently deleted.
          </>
        }
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function NoteModal({ note, onClose }: { note: NoteItem | "new" | null; onClose: () => void }) {
  const ws = useWorkspace();
  const { data } = ws;
  const open = note !== null;
  const existing = note && note !== "new" ? note : null;

  const initial = () => ({
    type: (existing?.type ?? "handover") as NoteType,
    title: existing?.title ?? "",
    content: existing?.content ?? "",
    ticketId: existing?.ticketId ?? "",
    customerId: existing?.customerId ?? "",
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [lastNote, setLastNote] = useState(note);
  if (note !== lastNote) {
    setLastNote(note);
    setForm(initial());
  }

  const tickets = useMemo(() => [...data.tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [data.tickets]);
  const customers = useMemo(() => [...data.customers].sort((a, b) => a.name.localeCompare(b.name)), [data.customers]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const input = {
      type: form.type,
      title: form.title,
      content: form.content,
      ticketId: form.ticketId || null,
      customerId: form.customerId || null,
    };
    const res = existing
      ? await ws.run(() => updateNote(existing.id, input), { success: "Note updated" })
      : await ws.run(() => createNote(input), { success: "Note saved" });
    setSaving(false);
    if (res.ok) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existing ? "Edit note" : "New note"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="note-form" loading={saving} disabled={!form.title.trim() || !form.content.trim()}>
            {existing ? "Save changes" : "Save note"}
          </Button>
        </>
      }
    >
      <form id="note-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <Field label="Type" hint={form.type === "personal" ? "Only you can see this note." : "Visible to the whole team."}>
            <Select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as NoteType }))}>
              {NOTE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {NOTE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Title" required>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={200} required />
          </Field>
        </div>
        <Field label="Note" required>
          <Textarea rows={7} value={form.content} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} maxLength={20000} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Linked ticket" hint="Optional">
            <Select
              value={form.ticketId}
              onChange={(e) => {
                const ticketId = e.target.value;
                const t = data.tickets.find((x) => x.id === ticketId);
                setForm((f) => ({ ...f, ticketId, customerId: f.customerId || t?.customerId || "" }));
              }}
            >
              <option value="">None</option>
              {tickets.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.ticketNumber} — {t.subject.slice(0, 60)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Linked customer" hint="Optional">
            <Select value={form.customerId} onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}>
              <option value="">None</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

// ================================================================== Knowledge base (SOPs)

function KnowledgePanel() {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const canEdit = me.role === "tl" || me.role === "process";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<SopArticle | "new" | null>(null);
  const [toDelete, setToDelete] = useState<SopArticle | null>(null);
  const [deleting, setDeleting] = useState(false);

  const categories = useMemo(() => Array.from(new Set(data.sops.map((s) => s.category))).sort(), [data.sops]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.sops
      .filter((s) => {
        if (category !== "all" && s.category !== category) return false;
        if (q && !`${s.title} ${s.summary} ${s.category} ${s.tags.join(" ")} ${s.steps.join(" ")}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [data.sops, query, category]);

  const pager = usePagination(filtered, 10, `${query}|${category}`);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deleteSop(toDelete.id), { success: "SOP deleted" });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="min-w-0 space-y-4">
        <Card className="p-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search SOPs, steps, tags…" className="min-w-[220px] flex-1" />
            <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            {canEdit && (
              <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
                New SOP
              </Button>
            )}
          </div>
          {!canEdit && (
            <p className="mt-2 text-[11px] text-slate-500">SOPs are maintained by Team Leaders and Process Associates.</p>
          )}
        </Card>

        {data.sops.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title="The knowledge base is empty"
              description={canEdit ? "Document your first standard operating procedure so agents can follow it consistently." : "No SOPs have been published yet."}
              action={
                canEdit && (
                  <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
                    Write an SOP
                  </Button>
                )
              }
            />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No SOPs match" description="Try a different search or category." />
          </Card>
        ) : (
          <>
            <div className="space-y-2">
              {pager.pageItems.map((s) => {
                const isOpen = expanded === s.id;
                return (
                  <Card key={s.id} className="overflow-hidden">
                    <div className="flex items-start gap-2 px-4 py-3">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        aria-expanded={isOpen}
                        onClick={() => setExpanded(isOpen ? null : s.id)}
                      >
                        {isOpen ? (
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900">{s.title}</span>
                            <Badge tone="indigo">{s.category}</Badge>
                          </div>
                          <p className={cn("mt-0.5 text-xs text-slate-600", !isOpen && "line-clamp-1")}>{s.summary}</p>
                        </div>
                      </button>
                      {(canEdit || isTeamLead) && (
                        <div className="flex shrink-0 items-center">
                          {canEdit && (
                            <IconButton label="Edit SOP" onClick={() => setEditing(s)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </IconButton>
                          )}
                          {isTeamLead && (
                            <IconButton label="Delete SOP" onClick={() => setToDelete(s)} className="hover:text-rose-600">
                              <Trash2 className="h-3.5 w-3.5" />
                            </IconButton>
                          )}
                        </div>
                      )}
                    </div>
                    {isOpen && (
                      <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
                        {s.steps.length > 0 ? (
                          <ol className="space-y-2">
                            {s.steps.map((step, i) => (
                              <li key={i} className="flex gap-2.5 text-sm text-slate-700">
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                                  {i + 1}
                                </span>
                                <span className="leading-relaxed">{step}</span>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="text-xs text-slate-500">No steps documented.</p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1">
                            {s.tags.map((t) => (
                              <Badge key={t}>#{t}</Badge>
                            ))}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400">Updated {formatDateTime(s.updatedAt)}</span>
                            <Button
                              size="xs"
                              variant="secondary"
                              icon={<Copy className="h-3 w-3" />}
                              onClick={() =>
                                copyText(`${s.title}\n\n${s.summary}\n\n${s.steps.map((st, i) => `${i + 1}. ${st}`).join("\n")}`, ws.toast, "SOP copied")
                              }
                            >
                              Copy
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
            <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
          </>
        )}
      </div>

      <KnowledgeAssistant />

      <SopModal sop={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete SOP?"
        message={
          <>
            <strong>{toDelete?.title}</strong> will be removed from the knowledge base for everyone.
          </>
        }
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function KnowledgeAssistant() {
  const ws = useWorkspace();
  const enabled = ws.data.features.ai;
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ q: string; a: string } | null>(null);
  const [asking, setAsking] = useState(false);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setAsking(true);
    const res = await ws.run(() => aiAskKnowledgeBase(q));
    setAsking(false);
    if (res.ok) setAnswer({ q, a: res.data });
  }

  return (
    <Card className="h-fit xl:sticky xl:top-4">
      <CardHeader title="Knowledge assistant" subtitle="Answers grounded in your SOPs and error codes" icon={<Sparkles className="h-4 w-4" />} />
      <div className="space-y-3 p-4">
        {!enabled && (
          <Notice tone="amber" title="AI not configured">
            Set GEMINI_API_KEY on the server to enable the knowledge assistant.
          </Notice>
        )}
        <form onSubmit={ask} className="space-y-2">
          <label htmlFor="kb-question" className="sr-only">
            Ask a question
          </label>
          <Textarea
            id="kb-question"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={1000}
            placeholder="e.g. What's the refund procedure for a damaged item?"
            disabled={!enabled}
          />
          <div className="flex justify-end">
            <Button type="submit" icon={<Sparkles className="h-3.5 w-3.5" />} loading={asking} disabled={!enabled || !question.trim()}>
              Ask
            </Button>
          </div>
        </form>
        {answer && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
            <div className="text-[11px] font-semibold text-indigo-800">{answer.q}</div>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{answer.a}</p>
            <div className="mt-2 flex justify-end">
              <Button size="xs" variant="ghost" icon={<Copy className="h-3 w-3" />} onClick={() => copyText(answer.a, ws.toast)}>
                Copy answer
              </Button>
            </div>
          </div>
        )}
        <p className="text-[11px] text-slate-400">AI answers can be wrong — verify against the SOP before acting.</p>
      </div>
    </Card>
  );
}

function SopModal({ sop, onClose }: { sop: SopArticle | "new" | null; onClose: () => void }) {
  const ws = useWorkspace();
  const existing = sop && sop !== "new" ? sop : null;
  const initial = () => ({
    title: existing?.title ?? "",
    category: existing?.category ?? "",
    summary: existing?.summary ?? "",
    steps: existing?.steps.join("\n") ?? "",
    tags: existing?.tags.join(", ") ?? "",
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState(sop);
  if (sop !== last) {
    setLast(sop);
    setForm(initial());
  }
  const categories = useMemo(() => Array.from(new Set(ws.data.sops.map((s) => s.category))).sort(), [ws.data.sops]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const input = {
      title: form.title,
      category: form.category,
      summary: form.summary,
      steps: splitLines(form.steps),
      tags: splitTags(form.tags),
    };
    const res = existing
      ? await ws.run(() => updateSop(existing.id, input), { success: "SOP updated" })
      : await ws.run(() => createSop(input), { success: "SOP published" });
    setSaving(false);
    if (res.ok) onClose();
  }

  const valid = form.title.trim().length >= 3 && form.category.trim() && form.summary.trim();

  return (
    <Modal
      open={sop !== null}
      onClose={onClose}
      title={existing ? "Edit SOP" : "New SOP"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="sop-form" loading={saving} disabled={!valid}>
            {existing ? "Save changes" : "Publish SOP"}
          </Button>
        </>
      }
    >
      <form id="sop-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <Field label="Title" required>
            <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={200} required />
          </Field>
          <Field label="Category" required>
            <Input
              list="sop-categories"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              maxLength={80}
              required
            />
          </Field>
        </div>
        <datalist id="sop-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="Summary" required>
          <Textarea rows={3} value={form.summary} onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))} maxLength={4000} required />
        </Field>
        <Field label="Steps" hint="One step per line. Numbering is added automatically.">
          <Textarea rows={7} value={form.steps} onChange={(e) => setForm((f) => ({ ...f, steps: e.target.value }))} />
        </Field>
        <Field label="Tags" hint="Comma separated, e.g. refunds, billing">
          <Input value={form.tags} onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))} />
        </Field>
      </form>
    </Modal>
  );
}

// ================================================================== Email templates

function TemplatesPanel() {
  const ws = useWorkspace();
  const { data, me, isTeamLead } = ws;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [editing, setEditing] = useState<EmailTemplate | "new" | null>(null);
  const [toDelete, setToDelete] = useState<EmailTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = (t: EmailTemplate) => t.createdBy === me.id || isTeamLead;
  const categories = useMemo(() => Array.from(new Set(data.emailTemplates.map((t) => t.category))).sort(), [data.emailTemplates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.emailTemplates
      .filter((t) => {
        if (category !== "all" && t.category !== category) return false;
        if (q && !`${t.name} ${t.subject} ${t.body} ${t.category}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.emailTemplates, query, category]);

  const pager = usePagination(filtered, 9, `${query}|${category}`);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const res = await ws.run(() => deleteTemplate(toDelete.id), { success: "Template deleted" });
    setDeleting(false);
    if (res.ok) setToDelete(null);
  }

  return (
    <div className="space-y-4">
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Search templates…" className="min-w-[220px] flex-1" />
          <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
            New template
          </Button>
        </div>
      </Card>

      {data.emailTemplates.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Mail className="h-6 w-6" />}
            title="No email templates yet"
            description="Save replies you send often. Templates can be inserted from the inbox composer."
            action={
              <Button icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>
                Create a template
              </Button>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Mail className="h-6 w-6" />} title="No templates match" description="Try a different search or category." />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pager.pageItems.map((t) => (
              <Card key={t.id} className="flex flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Badge tone="teal">{t.category}</Badge>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">{t.name}</h3>
                    <p className="mt-0.5 truncate text-xs text-slate-500">Subject: {t.subject}</p>
                  </div>
                  {canManage(t) && (
                    <div className="flex shrink-0 items-center">
                      <IconButton label="Edit template" onClick={() => setEditing(t)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton label="Delete template" onClick={() => setToDelete(t)} className="hover:text-rose-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  )}
                </div>
                <p className="mt-2 line-clamp-5 flex-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-600">{t.body}</p>
                <div className="mt-3 flex justify-end">
                  <Button size="xs" variant="secondary" icon={<Copy className="h-3 w-3" />} onClick={() => copyText(t.body, ws.toast, "Template body copied")}>
                    Copy body
                  </Button>
                </div>
              </Card>
            ))}
          </div>
          <Pagination page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onChange={pager.setPage} />
        </>
      )}

      <TemplateModal template={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete template?"
        message={
          <>
            <strong>{toDelete?.name}</strong> will be permanently deleted.
          </>
        }
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}

function TemplateModal({ template, onClose }: { template: EmailTemplate | "new" | null; onClose: () => void }) {
  const ws = useWorkspace();
  const existing = template && template !== "new" ? template : null;
  const initial = () => ({
    name: existing?.name ?? "",
    category: existing?.category ?? "",
    subject: existing?.subject ?? "",
    body: existing?.body ?? "",
  });
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [last, setLast] = useState(template);
  if (template !== last) {
    setLast(template);
    setForm(initial());
  }
  const categories = useMemo(() => Array.from(new Set(ws.data.emailTemplates.map((t) => t.category))).sort(), [ws.data.emailTemplates]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = existing
      ? await ws.run(() => updateTemplate(existing.id, form), { success: "Template updated" })
      : await ws.run(() => createTemplate(form), { success: "Template created" });
    setSaving(false);
    if (res.ok) onClose();
  }

  const valid = form.name.trim().length >= 2 && form.category.trim() && form.subject.trim() && form.body.trim();

  return (
    <Modal
      open={template !== null}
      onClose={onClose}
      title={existing ? "Edit email template" : "New email template"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="template-form" loading={saving} disabled={!valid}>
            {existing ? "Save changes" : "Create template"}
          </Button>
        </>
      }
    >
      <form id="template-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <Field label="Template name" required>
            <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={120} required />
          </Field>
          <Field label="Category" required>
            <Input
              list="template-categories"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              maxLength={80}
              required
            />
          </Field>
        </div>
        <datalist id="template-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="Email subject" required>
          <Input value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} maxLength={200} required />
        </Field>
        <Field label="Body" required hint="Use {{name}} where the customer's name should go — it is filled in when you insert the template in the inbox.">
          <Textarea rows={9} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} maxLength={20000} required />
        </Field>
      </form>
    </Modal>
  );
}
