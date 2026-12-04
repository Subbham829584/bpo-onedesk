import { NextRequest, NextResponse } from "next/server";
import { readWorkspaceData } from "@/lib/store";

type AiTask =
  | "reply_assistant"
  | "grammar_check"
  | "call_summary"
  | "ticket_classifier"
  | "knowledge_assistant"
  | "shift_summary";

async function callGemini(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 450,
          },
        }),
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const { task, input } = (await req.json()) as {
      task: AiTask;
      input: Record<string, unknown>;
    };
    const data = readWorkspaceData();

    let prompt = "";
    let fallback = "";

    switch (task) {
      case "reply_assistant": {
        const customerName = String(input.customerName || "Customer");
        const subject = String(input.subject || "Support Request");
        const thread = String(input.thread || "");
        prompt = `You are an expert BPO Customer Experience & Technical Support agent. Draft a concise, empathetic, professional reply to ${customerName} regarding "${subject}".\n\nRecent conversation:\n${thread}\n\nWrite only the reply body ready to send.`;
        fallback = `Hi ${customerName},\n\nThank you for reaching out to us regarding "${subject}". I have reviewed your account details and am actively working on resolving this for you right away.\n\nCould you please confirm if you are available for a quick verification or update? I will keep you posted with the next steps shortly.\n\nWarm regards,\nAnanya · BPO OneDesk Support`;
        break;
      }

      case "grammar_check": {
        const draft = String(input.draft || "");
        prompt = `Improve the grammar, clarity, and professional BPO tone of the following customer support message without changing its meaning. Return only the improved text:\n\n${draft}`;
        fallback = draft
          ? draft
              .replace(/\bi\b/g, "I")
              .replace(/\bpls\b/gi, "please")
              .replace(/\bu\b/gi, "you")
              .trim()
          : "Hello! Thank you for contacting BPO OneDesk Support. Please let us know how we can assist you today.";
        break;
      }

      case "call_summary": {
        const customerName = String(input.customerName || "Customer");
        const durationSec = Number(input.durationSec || 0);
        const disposition = String(input.disposition || "Resolved");
        const notes = String(input.notes || "");
        prompt = `Summarize this BPO support call into 2 crisp CRM bullet sentences.\nCustomer: ${customerName}\nDuration: ${durationSec}s\nDisposition: ${disposition}\nAgent Notes: ${notes}`;
        fallback = `${disposition} call with ${customerName} (${Math.floor(durationSec / 60)}m ${durationSec % 60}s). ${notes ? `Key notes: ${notes}` : "Customer query addressed and logged in Customer 360°."}`;
        break;
      }

      case "ticket_classifier": {
        const subject = String(input.subject || "");
        const description = String(input.description || "");
        const combined = `${subject} ${description}`.toLowerCase();
        prompt = `Classify this support ticket into JSON with keys "category" (one of: Authentication, Billing, Network & Infrastructure, Logistics, Onboarding, General) and "priority" (one of: Low, Medium, High, Critical).\nSubject: ${subject}\nDescription: ${description}\nReturn ONLY valid JSON.`;

        let category = "General";
        let priority = "Medium";
        if (combined.includes("login") || combined.includes("password") || combined.includes("sso") || combined.includes("auth")) {
          category = "Authentication";
          priority = "High";
        } else if (combined.includes("vpn") || combined.includes("outage") || combined.includes("down") || combined.includes("critical")) {
          category = "Network & Infrastructure";
          priority = "Critical";
        } else if (combined.includes("refund") || combined.includes("bill") || combined.includes("charge") || combined.includes("invoice")) {
          category = "Billing";
          priority = "Medium";
        } else if (combined.includes("ship") || combined.includes("delivery") || combined.includes("track")) {
          category = "Logistics";
          priority = "Medium";
        }
        fallback = JSON.stringify({ category, priority });
        break;
      }

      case "knowledge_assistant": {
        const query = String(input.query || "");
        const sopContext = data.sops
          .map((s) => `${s.title} (${s.category}): ${s.summary} Steps: ${s.steps.join(" -> ")}`)
          .join("\n");
        const errContext = data.errorCodes
          .map((e) => `${e.code} (${e.title}): ${e.cause} Fix: ${e.resolutionSteps.join(" -> ")}`)
          .join("\n");
        prompt = `You are the BPO OneDesk AI Knowledge Assistant. Answer the agent's question concisely using the SOPs and Error Codes below.\n\nSOPs:\n${sopContext}\n\nError Codes:\n${errContext}\n\nAgent Question: ${query}`;

        const q = query.toLowerCase();
        const matchedErr = data.errorCodes.find(
          (e) => q.includes(e.code.toLowerCase()) || q.includes(e.category.toLowerCase())
        );
        const matchedSop = data.sops.find(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.tags.some((t) => q.includes(t.toLowerCase())) ||
            q.includes(s.category.toLowerCase())
        );
        if (matchedErr) {
          fallback = `**${matchedErr.code} — ${matchedErr.title}**\nCause: ${matchedErr.cause}\n\nRecommended Steps:\n${matchedErr.resolutionSteps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
        } else if (matchedSop) {
          fallback = `**${matchedSop.title}**\n${matchedSop.summary}\n\nSteps:\n${matchedSop.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
        } else {
          fallback = `Here is what I found in our Knowledge Base:\n• Verify customer identity via SOP-101 before account changes.\n• For duplicate charges under ₹20,000, follow SOP-204.\n• For VPN/network issues, check Error Codes (VPN_TLS_102 / NET_TIMEOUT_504) in the Tech Toolkit.`;
        }
        break;
      }

      case "shift_summary": {
        const me = data.teamAgents[0];
        const openTkts = data.tickets.filter((t) => t.status !== "Resolved").length;
        const resolvedTkts = data.tickets.filter((t) => t.status === "Resolved").length;
        prompt = `Generate a crisp end-of-shift BPO handover summary for agent ${me.name}:\n- Calls handled: ${me.callsHandled}\n- Emails handled: ${me.emailsHandled}\n- Tickets resolved: ${resolvedTkts}, Open/Pending: ${openTkts}\n- AHT: ${me.ahtSec}s, FCR: ${me.fcrPercent}%, CSAT: ${me.csat}/5\n- Recent tickets: ${data.tickets.slice(0, 4).map((t) => `#${t.ticketNumber} (${t.status} - ${t.subject})`).join("; ")}`;
        fallback = `Shift Handover Summary — ${me.name}\n• Volume: ${me.callsHandled} Calls | ${me.emailsHandled} Emails | ${resolvedTkts} Tickets Resolved (${openTkts} Open/Pending)\n• Quality KPIs: AHT ${Math.floor(me.ahtSec / 60)}m ${me.ahtSec % 60}s | FCR ${me.fcrPercent}% | CSAT ${me.csat}/5.0\n• Priority Carryover: ${data.tickets
          .filter((t) => t.status !== "Resolved")
          .map((t) => `#${t.ticketNumber} ${t.customerName} (${t.priority})`)
          .join(", ")}`;
        break;
      }

      default:
        return NextResponse.json({ error: "Unsupported AI task" }, { status: 400 });
    }

    const aiResult = await callGemini(prompt);
    return NextResponse.json({
      result: aiResult || fallback,
      provider: aiResult ? "gemini-2.5-flash" : "smart-fallback",
    });
  } catch (err) {
    console.error("AI API error:", err);
    return NextResponse.json({ error: "AI assistant error" }, { status: 500 });
  }
}
