"use server";

import { z } from "zod";
import { must, one, mustAffect, parse, runAction } from "@/lib/actions";
import { NOTE_TYPES } from "@/lib/types";

const id = z.string().trim().min(1).max(100);
const lines = z.array(z.string().trim().min(1).max(1000)).max(50);
const tags = z.array(z.string().trim().min(1).max(40)).max(20);

// ---------------- Notes ----------------

const noteSchema = z.object({
  type: z.enum(NOTE_TYPES),
  title: z.string().trim().min(1, { error: "Title is required." }).max(200),
  content: z.string().trim().min(1, { error: "Content is required." }).max(20000),
  customerId: id.nullable().optional(),
  ticketId: id.nullable().optional(),
  pinned: z.boolean().optional(),
});

export type NoteInput = z.input<typeof noteSchema>;

export async function createNote(input: NoteInput) {
  return runAction(async ({ supabase, me }) => {
    const n = parse(noteSchema, input);
    const row = one(
      await supabase
        .from("notes")
        .insert({
          type: n.type,
          title: n.title,
          content: n.content,
          customer_id: n.customerId ?? null,
          ticket_id: n.ticketId ?? null,
          pinned: n.pinned ?? n.type === "handover",
          author: me.fullName,
          author_id: me.id,
        })
        .select("id")
        .single<{ id: string }>()
      );
    return { id: row.id };
  });
}

export async function updateNote(noteId: string, input: NoteInput) {
  return runAction(async ({ supabase }) => {
    const n = parse(noteSchema, input);
    mustAffect(
      await supabase
        .from("notes")
        .update({
          type: n.type,
          title: n.title,
          content: n.content,
          customer_id: n.customerId ?? null,
          ticket_id: n.ticketId ?? null,
          ...(n.pinned !== undefined ? { pinned: n.pinned } : {}),
        })
        .eq("id", parse(id, noteId))
        .select("id"),
      "note"
    );
  });
}

export async function setNotePinned(noteId: string, pinned: boolean) {
  return runAction(async ({ supabase }) => {
    mustAffect(
      await supabase.from("notes").update({ pinned: Boolean(pinned) }).eq("id", parse(id, noteId)).select("id"),
      "note"
    );
  });
}

export async function deleteNote(noteId: string) {
  return runAction(async ({ supabase }) => {
    mustAffect(await supabase.from("notes").delete().eq("id", parse(id, noteId)).select("id"), "note");
  });
}

// ---------------- SOPs ----------------

const sopSchema = z.object({
  title: z.string().trim().min(3, { error: "Title is required." }).max(200),
  category: z.string().trim().min(1, { error: "Category is required." }).max(80),
  summary: z.string().trim().min(1, { error: "Summary is required." }).max(4000),
  steps: lines.default([]),
  tags: tags.default([]),
});

export type SopInput = z.input<typeof sopSchema>;

export async function createSop(input: SopInput) {
  return runAction(
    async ({ supabase, me }) => {
      const s = parse(sopSchema, input);
      must(await supabase.from("sops").insert({ ...s, created_by: me.id }));
    },
    { roles: ["tl", "process"] }
  );
}

export async function updateSop(sopId: string, input: SopInput) {
  return runAction(
    async ({ supabase }) => {
      const s = parse(sopSchema, input);
      mustAffect(await supabase.from("sops").update(s).eq("id", parse(id, sopId)).select("id"), "SOP");
    },
    { roles: ["tl", "process"] }
  );
}

export async function deleteSop(sopId: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(await supabase.from("sops").delete().eq("id", parse(id, sopId)).select("id"), "SOP");
    },
    { roles: ["tl"] }
  );
}

// ---------------- Email templates ----------------

const templateSchema = z.object({
  name: z.string().trim().min(2, { error: "Template name is required." }).max(120),
  category: z.string().trim().min(1, { error: "Category is required." }).max(80),
  subject: z.string().trim().min(1, { error: "Subject is required." }).max(200),
  body: z.string().trim().min(1, { error: "Body is required." }).max(20000),
});

export type TemplateInput = z.input<typeof templateSchema>;

export async function createTemplate(input: TemplateInput) {
  return runAction(async ({ supabase, me }) => {
    const t = parse(templateSchema, input);
    must(await supabase.from("email_templates").insert({ ...t, created_by: me.id }));
  });
}

export async function updateTemplate(templateId: string, input: TemplateInput) {
  return runAction(async ({ supabase }) => {
    const t = parse(templateSchema, input);
    mustAffect(
      await supabase.from("email_templates").update(t).eq("id", parse(id, templateId)).select("id"),
      "template"
    );
  });
}

export async function deleteTemplate(templateId: string) {
  return runAction(async ({ supabase }) => {
    mustAffect(await supabase.from("email_templates").delete().eq("id", parse(id, templateId)).select("id"), "template");
  });
}

// ---------------- Error codes ----------------

const errorCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, { error: "Code is required." })
    .max(60)
    .regex(/^[A-Za-z0-9_.:-]+$/, { error: "Code may contain letters, numbers, _ . : - only." }),
  title: z.string().trim().min(2, { error: "Title is required." }).max(200),
  category: z.string().trim().min(1, { error: "Category is required." }).max(80),
  cause: z.string().trim().min(1, { error: "Cause is required." }).max(4000),
  resolutionSteps: lines.default([]),
});

export type ErrorCodeInput = z.input<typeof errorCodeSchema>;

export async function createErrorCode(input: ErrorCodeInput) {
  return runAction(
    async ({ supabase, me }) => {
      const e = parse(errorCodeSchema, input);
      must(
        await supabase.from("error_codes").insert({
          code: e.code.toUpperCase(),
          title: e.title,
          category: e.category,
          cause: e.cause,
          resolution_steps: e.resolutionSteps,
          created_by: me.id,
        })
      );
    },
    { roles: ["tl", "tech"] }
  );
}

export async function updateErrorCode(code: string, input: ErrorCodeInput) {
  return runAction(
    async ({ supabase }) => {
      const e = parse(errorCodeSchema, input);
      mustAffect(
        await supabase
          .from("error_codes")
          .update({ title: e.title, category: e.category, cause: e.cause, resolution_steps: e.resolutionSteps })
          .eq("code", parse(id, code))
          .select("code"),
        "error code"
      );
    },
    { roles: ["tl", "tech"] }
  );
}

export async function deleteErrorCode(code: string) {
  return runAction(
    async ({ supabase }) => {
      mustAffect(await supabase.from("error_codes").delete().eq("code", parse(id, code)).select("code"), "error code");
    },
    { roles: ["tl"] }
  );
}
