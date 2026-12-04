"use client";

import React, { useMemo, useState } from "react";
import {
  FileText,
  BookOpen,
  Pin,
  Plus,
  Search,
  Sparkles,
  Send,
  Link2,
} from "lucide-react";
import { NoteItem, WorkspaceData } from "@/lib/types";

interface NotesKbViewProps {
  data: WorkspaceData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<void>;
  onCallAi: (task: string, input: Record<string, unknown>) => Promise<string>;
}

export function NotesKbView({ data, onAction, onCallAi }: NotesKbViewProps) {
  const [noteFilter, setNoteFilter] = useState<"all" | NoteItem["type"]>("all");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [type, setType] = useState<NoteItem["type"]>("handover");
  const [ticketId, setTicketId] = useState("");
  const [kbSearch, setKbSearch] = useState("");
  const [aiQuery, setAiQuery] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [asking, setAsking] = useState(false);

  const filteredNotes = useMemo(() => {
    return data.notes.filter((n) => (noteFilter === "all" ? true : n.type === noteFilter));
  }, [data.notes, noteFilter]);

  const filteredSops = useMemo(() => {
    if (!kbSearch.trim()) return data.sops;
    const q = kbSearch.toLowerCase();
    return data.sops.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [data.sops, kbSearch]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await onAction("add_note", {
      type,
      title,
      content,
      ticketId: ticketId || undefined,
    });
    setTitle("");
    setContent("");
    setTicketId("");
  };

  const handleAskKb = async () => {
    if (!aiQuery.trim()) return;
    setAsking(true);
    const res = await onCallAi("knowledge_assistant", { query: aiQuery });
    setAiAnswer(res);
    setAsking(false);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Smart Notes & Shift Handover */}
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Smart Notes & Shift Handover</h2>
            </div>
            <div className="flex flex-wrap gap-1">
              {(["all", "handover", "customer", "personal", "process_update"] as const).map(
                (t) => (
                  <button
                    key={t}
                    onClick={() => setNoteFilter(t)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      noteFilter === t
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {t.replace("_", " ")}
                  </button>
                )
              )}
            </div>
          </div>

          <form onSubmit={handleAddNote} className="mb-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as NoteItem["type"])}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="handover">Shift Handover Note</option>
                <option value="personal">Personal Work Note</option>
                <option value="customer">Customer Note</option>
                <option value="process_update">Process Update</option>
              </select>
              <select
                value={ticketId}
                onChange={(e) => setTicketId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">Link to Ticket (optional)</option>
                {data.tickets.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.ticketNumber} · {t.customerName}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            <textarea
              required
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write handover details, process updates, or troubleshooting steps..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> Save Note
            </button>
          </form>

          <div className="space-y-3">
            {filteredNotes.map((note) => (
              <div
                key={note.id}
                className={`rounded-xl border p-3.5 ${
                  note.pinned
                    ? "border-amber-200 bg-amber-50/70"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{note.title}</span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                        {note.type.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {note.author} · {note.createdAt}
                      {note.ticketId && (
                        <span className="ml-2 inline-flex items-center gap-0.5 text-indigo-600 font-medium">
                          <Link2 className="h-3 w-3" /> Linked to Ticket
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => onAction("toggle_pin_note", { noteId: note.id })}
                    className={`rounded-lg p-1.5 ${
                      note.pinned ? "bg-amber-200 text-amber-900" : "text-slate-400 hover:bg-slate-100"
                    }`}
                    title="Pin Note"
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                  {note.content}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: SOP Knowledge Base & AI Knowledge Assistant */}
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
            <Sparkles className="h-4 w-4 text-indigo-600" /> AI Knowledge Assistant
          </div>
          <p className="mt-1 text-xs text-indigo-800/80">
            Ask any process or SOP question — powered by Gemini AI grounded in your team&apos;s SOPs.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAskKb()}
              placeholder="e.g. What is the refund approval limit for L1 CX?"
              className="flex-1 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
            <button
              onClick={handleAskKb}
              disabled={asking}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Send className="h-3.5 w-3.5" /> {asking ? "..." : "Ask"}
            </button>
          </div>
          {aiAnswer && (
            <div className="mt-3 rounded-xl border border-indigo-100 bg-white p-3.5 text-xs whitespace-pre-line leading-relaxed text-slate-700">
              {aiAnswer}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-teal-600" />
              <h2 className="text-base font-bold text-slate-900">SOP Documentation</h2>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={kbSearch}
                onChange={(e) => setKbSearch(e.target.value)}
                placeholder="Quick search SOPs..."
                className="rounded-lg border border-slate-200 bg-slate-50 py-1 pl-8 pr-3 text-xs outline-none focus:border-indigo-400"
              />
            </div>
          </div>

          <div className="space-y-3">
            {filteredSops.map((sop) => (
              <div key={sop.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{sop.title}</h3>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-700">
                    {sop.category}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{sop.summary}</p>
                <ol className="mt-2.5 list-decimal space-y-1 pl-4 text-xs text-slate-700">
                  {sop.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
