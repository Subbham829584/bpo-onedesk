"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import type { ActionResult, AgentProfile, Customer, WorkspaceData } from "@/lib/types";
import { cn } from "@/lib/format";

export type NavTab =
  | "dashboard"
  | "inbox"
  | "calls"
  | "tickets"
  | "customers"
  | "notes"
  | "tech"
  | "qa"
  | "analytics"
  | "team"
  | "profile";

export interface ActiveCall {
  customerId: string;
  customerName: string;
  phone: string;
  direction: "inbound" | "outbound";
  startedAt: number;
}

interface ToastItem {
  id: number;
  tone: "success" | "error" | "info";
  message: string;
}

export interface WorkspaceContextValue {
  data: WorkspaceData;
  me: AgentProfile;
  isTeamLead: boolean;
  /** Wall clock, ticking every 30s — use for SLA countdowns / relative times. */
  now: number;

  tab: NavTab;
  navigate: (tab: NavTab) => void;

  selectedConversationId: string | null;
  selectedTicketId: string | null;
  selectedCustomerId: string | null;
  openConversation: (id: string | null) => void;
  openTicket: (id: string | null) => void;
  openCustomer: (id: string | null) => void;

  activeCall: ActiveCall | null;
  /** Starts the call timer for a customer and switches to the Calls view. */
  startCall: (customer: Customer, direction?: "inbound" | "outbound") => void;
  /** Clears the active call and returns its duration in seconds. */
  finishCall: () => number;

  /** Opens the global "new conversation" composer, optionally preselecting a customer. */
  openComposer: (customerId?: string) => void;

  toast: {
    success: (m: string) => void;
    error: (m: string) => void;
    info: (m: string) => void;
  };

  /**
   * Runs a server action: shows an error toast on failure and an optional
   * success toast. Always resolves (never throws).
   */
  run: <T>(action: () => Promise<ActionResult<T>>, opts?: { success?: string }) => Promise<ActionResult<T>>;
}

const Ctx = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return v;
}

export function WorkspaceProvider({
  value,
  children,
}: {
  value: Omit<WorkspaceContextValue, "toast" | "run">;
  children: React.ReactNode;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback((tone: ToastItem["tone"], message: string) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);

  const toast = useMemo(
    () => ({
      success: (m: string) => push("success", m),
      error: (m: string) => push("error", m),
      info: (m: string) => push("info", m),
    }),
    [push]
  );

  const run = useCallback(
    async <T,>(action: () => Promise<ActionResult<T>>, opts?: { success?: string }) => {
      try {
        const res = await action();
        if (!res.ok) toast.error(res.error);
        else if (opts?.success) toast.success(opts.success);
        return res;
      } catch (err) {
        console.error(err);
        const message = "Network error — your change may not have been saved. Check your connection and retry.";
        toast.error(message);
        return { ok: false, error: message } as ActionResult<T>;
      }
    },
    [toast]
  );

  const full = useMemo(() => ({ ...value, toast, run }), [value, toast, run]);

  return (
    <Ctx.Provider value={full}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto flex items-start gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-white shadow-lg",
              t.tone === "success" && "bg-slate-900",
              t.tone === "error" && "bg-rose-600",
              t.tone === "info" && "bg-indigo-600"
            )}
            role={t.tone === "error" ? "alert" : "status"}
          >
            {t.tone === "success" && <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-emerald-400" />}
            {t.tone === "error" && <XCircle className="mt-px h-4 w-4 shrink-0" />}
            {t.tone === "info" && <Info className="mt-px h-4 w-4 shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
