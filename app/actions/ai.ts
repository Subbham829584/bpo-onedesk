"use server";

import { z } from "zod";
import { must, one, parse, runAction, UserError } from "@/lib/actions";
import { enforceRateLimit, RateLimitError } from "@/lib/auth/rate-limit";
import { serverEnv } from "@/lib/env";
import { PRIORITIES, type TicketPriority } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function callGemini(prompt: string, opts: { json?: boolean; maxTokens?: number } = {}): Promise<string> {
  const { geminiApiKey, geminiModel } = serverEnv();
  if (!geminiApiKey) {
    throw new UserError("AI assistant is not configured. Add GEMINI_API_KEY to the server environment.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const send = (withThinkingConfig: boolean) =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiApiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: opts.maxTokens ?? 1024,
              ...(opts.json ? { responseMimeType: "application/json" } : {}),
              // Turns off "thinking" so short outputs aren't eaten by it. Some newer
              // models reject this field, so we retry once without it.
              ...(withThinkingConfig ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
        }
      );
    let res = await send(true);
    if (res.status === 400) res = await send(false);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[ai] Gemini error", res.status, detail.slice(0, 500));
      throw new UserError(
        res.status === 429
          ? "AI quota exceeded. Try again in a minute."
          : `AI provider returned an error (HTTP ${res.status}).`
      );
    }
    const json = (await res.json()) as any;
    const text: string | undefined = json?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text ?? "")
      .join("")
      .trim();
    if (!text) throw new UserError("The AI returned an empty response. Please try again.");
    return text;
  } catch (err) {
    if (err instanceof UserError) throw err;
    if ((err as Error)?.name === "AbortError") throw new UserError("The AI took too long to respond. Please retry.");
    console.error("[ai] request failed:", err);
    throw new UserError("Could not reach the AI provider.");
  } finally {
    clearTimeout(timer);
  }
}

async function limit(userId: string) {
  try {
    await enforceRateLimit(`ai:${userId}`, 30, 60);
  } catch (e) {
    if (e instanceof RateLimitError) throw new UserError("You're using the AI assistant too quickly. Wait a moment.");
    throw e;
  }
}

const NO_FABRICATION =
  "Only use facts given below. If information is missing, say so or leave a clear placeholder like [order number] — never invent details.";

/** Drafts a reply grounded in the actual conversation thread (internal notes excluded). */
export async function aiDraftReply(conversationId: string) {
  return runAction<string>(
    async ({ supabase, me, user }) => {
      await limit(user.id);
      const convId = parse(z.string().min(1).max(100), conversationId);
      const conv = one(
        await supabase.from("conversations").select("subject, customer_name, channel").eq("id", convId).single<any>()
        );
      const msgs = (must(
        await supabase
          .from("conversation_messages")
          .select("sender, sender_name, body, is_internal_note")
          .eq("conversation_id", convId)
          .eq("is_internal_note", false)
          .order("created_at", { ascending: false })
          .limit(20)
      ) ?? []) as any[];
      const thread = msgs
        .reverse()
        .map((m) => `${m.sender === "customer" ? "Customer" : "Agent"} (${m.sender_name}): ${m.body}`)
        .join("\n");
      return callGemini(
        `You are ${me.fullName}, a professional BPO customer support agent. Draft a concise, empathetic reply ` +
          `to ${conv.customer_name} on the ${conv.channel} thread "${conv.subject}". ${NO_FABRICATION}\n\n` +
          `Thread (oldest first):\n${thread || "(no messages yet)"}\n\nReturn only the reply body, signed as ${me.fullName}.`
      );
    },
    { refresh: false }
  );
}

export async function aiImproveText(draft: string) {
  return runAction<string>(
    async ({ user }) => {
      await limit(user.id);
      const text = parse(z.string().trim().min(1, { error: "Write something first." }).max(8000), draft);
      return callGemini(
        `Improve the grammar, clarity and professional customer-support tone of this message without changing its meaning or adding facts. Return only the improved text.\n\n${text}`
      );
    },
    { refresh: false }
  );
}

const callSummarySchema = z.object({
  customerName: z.string().trim().max(120),
  durationSec: z.number().int().min(0).max(86400),
  disposition: z.string().trim().max(40),
  notes: z.string().trim().min(3, { error: "Add call notes first — the summary is generated from them." }).max(8000),
});

export async function aiSummarizeCall(input: z.input<typeof callSummarySchema>) {
  return runAction<string>(
    async ({ user }) => {
      await limit(user.id);
      const c = parse(callSummarySchema, input);
      return callGemini(
        `Summarize this support call for the CRM in 2 short sentences. ${NO_FABRICATION}\n` +
          `Customer: ${c.customerName}\nDuration: ${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s\n` +
          `Disposition: ${c.disposition}\nAgent notes: ${c.notes}`,
        { maxTokens: 300 }
      );
    },
    { refresh: false }
  );
}

const CATEGORIES = ["Authentication", "Billing", "Network & Infrastructure", "Logistics", "Onboarding", "General"];

export async function aiClassifyTicket(subject: string, description: string) {
  return runAction<{ category: string; priority: TicketPriority }>(
    async ({ user }) => {
      await limit(user.id);
      const s = parse(z.string().trim().max(200), subject);
      const d = parse(z.string().trim().max(8000), description);
      if (!s && !d) throw new UserError("Enter a subject or description to classify.");
      const raw = await callGemini(
        `Classify this support ticket. Respond with JSON {"category": one of ${JSON.stringify(CATEGORIES)}, ` +
          `"priority": one of ${JSON.stringify(PRIORITIES)}}.\nSubject: ${s}\nDescription: ${d}`,
        { json: true, maxTokens: 100 }
      );
      try {
        const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim()) as { category?: string; priority?: string };
        const category = CATEGORIES.includes(parsed.category ?? "") ? parsed.category! : "General";
        const priority = (PRIORITIES as readonly string[]).includes(parsed.priority ?? "")
          ? (parsed.priority as TicketPriority)
          : "Medium";
        return { category, priority };
      } catch {
        throw new UserError("The AI returned an unexpected format. Please classify manually.");
      }
    },
    { refresh: false }
  );
}

/** Answers using the team's own SOPs and error-code database from Supabase. */
export async function aiAskKnowledgeBase(question: string) {
  return runAction<string>(
    async ({ supabase, user }) => {
      await limit(user.id);
      const q = parse(z.string().trim().min(3, { error: "Ask a longer question." }).max(1000), question);
      const [sops, codes] = await Promise.all([
        supabase.from("sops").select("title, category, summary, steps").limit(200),
        supabase.from("error_codes").select("code, title, cause, resolution_steps").limit(300),
      ]);
      const sopRows = (must(sops) ?? []) as any[];
      const codeRows = (must(codes) ?? []) as any[];
      if (sopRows.length === 0 && codeRows.length === 0) {
        throw new UserError("Your knowledge base is empty. Add SOPs or error codes first, then ask again.");
      }
      const context = [
        ...sopRows.map((s) => `SOP: ${s.title} [${s.category}] — ${s.summary} Steps: ${(s.steps ?? []).join(" → ")}`),
        ...codeRows.map((e) => `ERROR ${e.code}: ${e.title}. Cause: ${e.cause} Fix: ${(e.resolution_steps ?? []).join(" → ")}`),
      ]
        .join("\n")
        .slice(0, 30000);
      return callGemini(
        `You are the team's knowledge assistant. Answer the agent's question using ONLY the knowledge base below. ` +
          `If the answer is not in it, reply that no matching SOP or error code exists.\n\nKnowledge base:\n${context}\n\nQuestion: ${q}`
      );
    },
    { refresh: false }
  );
}

/** End-of-shift report built from the agent's real activity since `since`. */
export async function aiShiftSummary(since: string) {
  return runAction<string>(
    async ({ supabase, me, user }) => {
      await limit(user.id);
      const sinceIso = parse(z.iso.datetime({ offset: true }), since);
      const [metrics, open, handovers] = await Promise.all([
        supabase.rpc("team_metrics", { p_since: sinceIso }),
        supabase
          .from("tickets")
          .select("ticket_number, subject, priority, status, customer_name, sla_due_at")
          .eq("assigned_to", me.id)
          .neq("status", "Resolved")
          .order("sla_due_at", { ascending: true })
          .limit(15),
        supabase
          .from("notes")
          .select("title, content")
          .eq("author_id", me.id)
          .eq("type", "handover")
          .gte("created_at", sinceIso)
          .limit(10),
      ]);
      const mine = ((must(metrics) ?? []) as any[]).find((r) => r.agent_id === me.id);
      const openRows = (must(open) ?? []) as any[];
      const notes = (must(handovers) ?? []) as any[];
      const facts =
        `Agent: ${me.fullName}\nPeriod start: ${sinceIso}\n` +
        `Calls logged: ${mine?.calls ?? 0} (avg ${mine?.avg_call_sec ?? 0}s, ${mine?.resolved_call_pct ?? 0}% resolved)\n` +
        `Customer replies sent: ${mine?.emails_sent ?? 0}\nTickets resolved: ${mine?.tickets_resolved ?? 0}\n` +
        `Open tickets assigned (${openRows.length}): ${
          openRows.map((t) => `#${t.ticket_number} ${t.subject} (${t.priority}, ${t.status}, ${t.customer_name})`).join("; ") || "none"
        }\nHandover notes: ${notes.map((n) => `${n.title}: ${n.content}`).join(" | ") || "none"}`;
      return callGemini(
        `Write a crisp end-of-shift handover report (bullet points) from these facts. ${NO_FABRICATION}\n\n${facts}`,
        { maxTokens: 700 }
      );
    },
    { refresh: false }
  );
}
