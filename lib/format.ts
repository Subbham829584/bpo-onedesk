// Presentation helpers shared by client views. Pure functions (no React).
import type { AgentProfile, Ticket } from "@/lib/types";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

const rtf = typeof Intl !== "undefined" ? new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }) : null;

/** "5 min ago", "in 2 hours", "yesterday". */
export function formatRelative(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diffSec = Math.round((t - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return "just now";
  if (!rtf) return new Date(iso).toLocaleString();
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), "day");
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** 125 -> "2m 05s"; 3725 -> "1h 02m". */
export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

/** 125 -> "02:05" clock style for live timers. */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type SlaState = "resolved" | "breached" | "critical" | "warning" | "ok" | "none";

/** Live SLA state for a ticket relative to `now`. */
export function slaInfo(ticket: Pick<Ticket, "status" | "slaDueAt" | "resolvedAt">, now: number = Date.now()) {
  if (ticket.status === "Resolved") {
    const met = ticket.slaDueAt && ticket.resolvedAt ? new Date(ticket.resolvedAt) <= new Date(ticket.slaDueAt) : null;
    return { state: "resolved" as SlaState, minutesLeft: null, label: met === false ? "Resolved (SLA missed)" : "Resolved", met };
  }
  if (!ticket.slaDueAt) return { state: "none" as SlaState, minutesLeft: null, label: "No SLA", met: null };
  const minutesLeft = Math.round((new Date(ticket.slaDueAt).getTime() - now) / 60000);
  if (minutesLeft < 0) {
    return { state: "breached" as SlaState, minutesLeft, label: `Breached ${humanMinutes(-minutesLeft)} ago`, met: false };
  }
  const state: SlaState = minutesLeft <= 15 ? "critical" : minutesLeft <= 60 ? "warning" : "ok";
  return { state, minutesLeft, label: `${humanMinutes(minutesLeft)} left`, met: null };
}

export function humanMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ${min % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function agentName(agents: AgentProfile[], id: string | null | undefined, fallback = "Unassigned"): string {
  if (!id) return fallback;
  return agents.find((a) => a.id === id)?.fullName ?? "Former agent";
}

/** Local midnight as ISO string (for "today" analytics windows). */
export function startOfTodayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function daysAgoIso(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString();
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Converts an ISO timestamp to the value format of <input type="datetime-local">. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Converts a datetime-local input value back to ISO (UTC). */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function splitLines(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
}

export function splitTags(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
}
