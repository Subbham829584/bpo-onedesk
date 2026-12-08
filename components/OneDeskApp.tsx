"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Clock,
  Command,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Phone,
  PhoneOff,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket as TicketIcon,
  UserCircle2,
  UserCog,
  Users,
  Wrench,
  X,
} from "lucide-react";
import type { AgentStatus, Customer, WorkspaceData } from "@/lib/types";
import { AGENT_STATUSES, ROLE_LABELS } from "@/lib/types";
import { cn, formatClock, formatRelative, slaInfo } from "@/lib/format";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { signOut } from "@/app/actions/auth";
import { updateMyStatus } from "@/app/actions/profile";
import { WorkspaceProvider, useWorkspace, type ActiveCall, type NavTab } from "./workspace-context";
import { Avatar, Notice } from "./ui";
import { ComposeConversationModal } from "./ComposeConversationModal";
import { DashboardView } from "./DashboardView";
import { InboxView } from "./InboxView";
import { CallingView } from "./CallingView";
import { TicketsView } from "./TicketsView";
import { CustomersView } from "./CustomersView";
import { NotesKbView } from "./NotesKbView";
import { TechToolkitView } from "./TechToolkitView";
import { QaAuditView } from "./QaAuditView";
import { AnalyticsView } from "./AnalyticsView";
import { TeamView } from "./TeamView";
import { Notifier, NotificationToggle } from "./notifications";
import { ProfileView } from "./ProfileView";

const DEFAULT_TAB: Record<string, NavTab> = { cx: "dashboard", tech: "dashboard", process: "dashboard", tl: "dashboard" };

export function OneDeskApp({ data }: { data: WorkspaceData }) {
  const router = useRouter();
  const me = data.me;
  const isTeamLead = me.role === "tl";

  const [tab, setTab] = useState<NavTab>(DEFAULT_TAB[me.role] ?? "dashboard");
  const [selectedConversationId, setConv] = useState<string | null>(null);
  const [selectedTicketId, setTicket] = useState<string | null>(null);
  const [selectedCustomerId, setCustomer] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [composer, setComposer] = useState<{ open: boolean; customerId?: string }>({ open: false });
  const [now, setNow] = useState(() => Date.now());

  // Clock for SLA countdowns.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Live multi-agent sync: any change in the workspace tables triggers a
  // (debounced) server re-render with fresh, RLS-filtered data.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => router.refresh(), 700);
  }, [router]);

  useEffect(() => {
    const sb = getBrowserSupabase();
    if (!sb) return;
    const channel = sb
      .channel("onedesk-workspace")
      .on("postgres_changes", { event: "*", schema: "public" }, scheduleRefresh)
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(channel);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [scheduleRefresh]);

  const activeCallRef = useRef<ActiveCall | null>(null);
  const startCall = useCallback((customer: Customer, direction: "inbound" | "outbound" = "outbound") => {
    const call: ActiveCall = {
      customerId: customer.id,
      customerName: customer.name,
      phone: customer.phone,
      direction,
      startedAt: Date.now(),
    };
    activeCallRef.current = call;
    setActiveCall(call);
    setTab("calls");
  }, []);

  const finishCall = useCallback(() => {
    const c = activeCallRef.current;
    const seconds = c ? Math.round((Date.now() - c.startedAt) / 1000) : 0;
    activeCallRef.current = null;
    setActiveCall(null);
    return seconds;
  }, []);

  const value = useMemo(
    () => ({
      data,
      me,
      isTeamLead,
      now,
      tab,
      navigate: setTab,
      selectedConversationId,
      selectedTicketId,
      selectedCustomerId,
      openConversation: (id: string | null) => {
        setConv(id);
        setTab("inbox");
      },
      openTicket: (id: string | null) => {
        setTicket(id);
        setTab("tickets");
      },
      openCustomer: (id: string | null) => {
        setCustomer(id);
        setTab("customers");
      },
      activeCall,
      startCall,
      finishCall,
      openComposer: (customerId?: string) => setComposer({ open: true, customerId }),
    }),
    [data, me, isTeamLead, now, tab, selectedConversationId, selectedTicketId, selectedCustomerId, activeCall, startCall, finishCall]
  );

  return (
    <WorkspaceProvider value={value}>
      <Shell />
      <ComposeConversationModal
        open={composer.open}
        initialCustomerId={composer.customerId}
        onClose={() => setComposer({ open: false })}
      />
    </WorkspaceProvider>
  );
}

function Shell() {
  const ws = useWorkspace();
  const { data, me, tab, navigate, isTeamLead } = ws;
  const [mobileNav, setMobileNav] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unread = data.conversations.filter((c) => c.unread && c.status !== "resolved").length;
  const myOpenTickets = data.tickets.filter((t) => t.status !== "Resolved" && t.assignedTo === me.id).length;
  const pendingApprovals = isTeamLead ? data.agents.filter((a) => a.approvalStatus === "pending").length : 0;

  const nav: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number; hidden?: boolean }> = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: "inbox", label: "Inbox", icon: <Inbox className="h-4 w-4" />, badge: unread },
    { id: "calls", label: "Calls", icon: <Phone className="h-4 w-4" /> },
    { id: "tickets", label: "Tickets & SLA", icon: <TicketIcon className="h-4 w-4" />, badge: myOpenTickets },
    { id: "customers", label: "Customers", icon: <Users className="h-4 w-4" /> },
    { id: "notes", label: "Notes & Knowledge", icon: <BookOpen className="h-4 w-4" /> },
    { id: "tech", label: "Tech Toolkit", icon: <Wrench className="h-4 w-4" /> },
    { id: "qa", label: "Quality (QA)", icon: <ShieldCheck className="h-4 w-4" /> },
    { id: "analytics", label: "Performance", icon: <BarChart3 className="h-4 w-4" /> },
    { id: "team", label: "Team & Access", icon: <UserCog className="h-4 w-4" />, badge: pendingApprovals, hidden: !isTeamLead },
  ];

  const go = (t: NavTab) => {
    navigate(t);
    setMobileNav(false);
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-300">
      <div className="flex items-center gap-2.5 border-b border-slate-800/80 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-extrabold text-white shadow-lg shadow-indigo-900/40">
          1D
        </div>
        <div>
          <div className="text-sm font-bold tracking-tight text-white">BPO OneDesk</div>
          <div className="text-[10px] text-slate-400">{ROLE_LABELS[me.role]} workspace</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="Main">
        {nav
          .filter((n) => !n.hidden)
          .map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition",
                  active ? "bg-indigo-600 text-white shadow-sm" : "text-slate-400 hover:bg-slate-900 hover:text-white"
                )}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {!!item.badge && (
                  <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", active ? "bg-white/20 text-white" : "bg-slate-800 text-indigo-300")}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
      </nav>
      <div className="space-y-2 border-t border-slate-800/80 p-3">
        <div className="rounded-lg bg-slate-900 px-3 py-2 text-[11px]">
          <div className={cn("flex items-center gap-1.5 font-semibold", data.features.ai ? "text-indigo-300" : "text-slate-500")}>
            <Sparkles className="h-3.5 w-3.5" /> {data.features.ai ? "AI assistant enabled" : "AI assistant not configured"}
          </div>
        </div>
        <button
          onClick={() => go("profile")}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition hover:bg-slate-900",
            tab === "profile" && "bg-slate-900"
          )}
        >
          <Avatar name={me.fullName} size="sm" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">{me.fullName}</div>
            <div className="truncate text-[10px] text-slate-500">{me.email}</div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      <aside className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileNav && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setMobileNav(false)} />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileNav={() => setMobileNav(true)} onOpenPalette={() => setPaletteOpen(true)} />
        <main className="flex-1 p-4 sm:p-6">
          {data.truncated.length > 0 && (
            <Notice tone="indigo" className="mb-4">
              Showing the most recent records for: {data.truncated.join(", ")}. Older records exist in the database but
              are not loaded in this view.
            </Notice>
          )}
          <ActiveView />
        </main>
      </div>

      <Notifier />
      <FloatingCallBar />
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

function ActiveView() {
  const { tab, isTeamLead } = useWorkspace();
  switch (tab) {
    case "dashboard":
      return <DashboardView />;
    case "inbox":
      return <InboxView />;
    case "calls":
      return <CallingView />;
    case "tickets":
      return <TicketsView />;
    case "customers":
      return <CustomersView />;
    case "notes":
      return <NotesKbView />;
    case "tech":
      return <TechToolkitView />;
    case "qa":
      return <QaAuditView />;
    case "analytics":
      return <AnalyticsView />;
    case "team":
      return isTeamLead ? <TeamView /> : <DashboardView />;
    case "profile":
      return <ProfileView />;
  }
}

function useSessionTimer(paused: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused]);
  return seconds;
}

function Header({ onOpenMobileNav, onOpenPalette }: { onOpenMobileNav: () => void; onOpenPalette: () => void }) {
  const ws = useWorkspace();
  const { data, me, run, now } = ws;
  const [status, setStatus] = useState<AgentStatus>(me.status === "Offline" ? "Online" : me.status);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();
  const sessionSeconds = useSessionTimer(status === "Break");

  // Mark the agent online when the desk opens.
  const markedOnline = useRef(false);
  useEffect(() => {
    if (markedOnline.current) return;
    markedOnline.current = true;
    if (me.status === "Offline") void updateMyStatus("Online");
  }, [me.status]);

  const changeStatus = async (s: AgentStatus) => {
    const prev = status;
    setStatus(s);
    const res = await run(() => updateMyStatus(s));
    if (!res.ok) setStatus(prev);
  };

  const alerts = useMemo(() => {
    const list: Array<{ id: string; title: string; sub: string; onClick: () => void; tone: "rose" | "amber" }> = [];
    if (ws.isTeamLead) {
      const pending = data.agents.filter((a) => a.approvalStatus === "pending");
      if (pending.length > 0) {
        list.push({
          id: "approvals",
          title: `${pending.length} registration${pending.length === 1 ? "" : "s"} awaiting approval`,
          sub: pending
            .slice(0, 3)
            .map((a) => a.fullName)
            .join(", "),
          tone: "amber",
          onClick: () => ws.navigate("team"),
        });
      }
    }
    for (const t of data.tickets) {
      if (t.status === "Resolved") continue;
      const sla = slaInfo(t, now);
      if (sla.state === "breached" || sla.state === "critical") {
        list.push({
          id: `t-${t.id}`,
          title: `#${t.ticketNumber} — SLA ${sla.label.toLowerCase()}`,
          sub: `${t.customerName} · ${t.subject}`,
          tone: sla.state === "breached" ? "rose" : "amber",
          onClick: () => ws.openTicket(t.id),
        });
      }
    }
    for (const c of data.conversations) {
      if (c.status === "resolved") continue;
      if (c.followUpDue && new Date(c.followUpDue).getTime() <= now && (c.assignedTo === me.id || !c.assignedTo)) {
        list.push({
          id: `f-${c.id}`,
          title: `Follow-up due: ${c.customerName}`,
          sub: `${c.subject} · ${formatRelative(c.followUpDue, now)}`,
          tone: "amber",
          onClick: () => ws.openConversation(c.id),
        });
      } else if (!c.assignedTo) {
        list.push({
          id: `u-${c.id}`,
          title: `Unassigned ${c.channel}: ${c.customerName}`,
          sub: c.subject,
          tone: "amber",
          onClick: () => ws.openConversation(c.id),
        });
      }
    }
    return list;
  }, [data.tickets, data.conversations, data.agents, now, me.id, ws]);

  const statusTone =
    status === "Online"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : status === "On Call" || status === "Busy"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-slate-200 bg-slate-100 text-slate-700";

  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-6">
      <button onClick={onOpenMobileNav} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden" aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </button>

      <GlobalSearch />

      <div className="ml-auto flex items-center gap-2">
        <button
          onClick={onOpenPalette}
          className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 lg:inline-flex"
          title="Command palette (Ctrl+K)"
        >
          <Command className="h-3.5 w-3.5" />
          <kbd className="rounded border border-slate-200 bg-white px-1.5 font-mono text-[10px] text-slate-400">Ctrl K</kbd>
        </button>

        <div
          className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs font-semibold text-slate-700 sm:inline-flex"
          title="Time since you opened the desk (paused on break)"
        >
          <Clock className="h-3.5 w-3.5 text-indigo-600" />
          {status === "Break" ? "BREAK" : formatClock(sessionSeconds)}
        </div>

        <NotificationToggle />

        <div className="relative">
          <button
            onClick={() => setAlertsOpen((v) => !v)}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label={`Alerts (${alerts.length})`}
          >
            <Bell className="h-4 w-4" />
            {alerts.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {alerts.length > 99 ? "99+" : alerts.length}
              </span>
            )}
          </button>
          {alertsOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setAlertsOpen(false)} />
              <div className="absolute right-0 top-11 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-900">
                  <span>SLA & queue alerts</span>
                  <span className="text-slate-500">{alerts.length} active</span>
                </div>
                <div className="max-h-80 space-y-1.5 overflow-y-auto">
                  {alerts.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">No SLA risks, overdue follow-ups or unassigned threads.</div>
                  ) : (
                    alerts.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => {
                          a.onClick();
                          setAlertsOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-xl border p-2.5 text-left text-xs",
                          a.tone === "rose" ? "border-rose-100 bg-rose-50/60 hover:bg-rose-50" : "border-amber-100 bg-amber-50/60 hover:bg-amber-50"
                        )}
                      >
                        <AlertTriangle className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", a.tone === "rose" ? "text-rose-600" : "text-amber-600")} />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">{a.title}</div>
                          <div className="truncate text-[11px] text-slate-600">{a.sub}</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <select
          value={status}
          onChange={(e) => changeStatus(e.target.value as AgentStatus)}
          className={cn("h-9 rounded-lg border px-2.5 text-xs font-bold outline-none", statusTone)}
          aria-label="Your availability"
        >
          {AGENT_STATUSES.filter((s) => s !== "Offline").map((s) => (
            <option key={s} value={s}>
              ● {s}
            </option>
          ))}
        </select>

        <button
          onClick={() => ws.navigate("profile")}
          className="hidden h-9 items-center gap-2 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 lg:flex"
        >
          <UserCircle2 className="h-4 w-4 text-indigo-600" />
          {me.fullName}
        </button>

        <button
          onClick={() => startSignOut(() => signOut())}
          disabled={signingOut}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

function GlobalSearch() {
  const ws = useWorkspace();
  const { data } = ws;
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (term.length < 2) return [];
    const out: Array<{ key: string; label: string; meta: string; run: () => void }> = [];
    for (const c of data.customers) {
      if ([c.name, c.email, c.phone, c.company].some((v) => v?.toLowerCase().includes(term))) {
        out.push({ key: `c${c.id}`, label: c.name, meta: `Customer · ${c.company}`, run: () => ws.openCustomer(c.id) });
      }
    }
    for (const t of data.tickets) {
      if (t.ticketNumber.includes(term.replace("#", "")) || t.subject.toLowerCase().includes(term)) {
        out.push({ key: `t${t.id}`, label: `#${t.ticketNumber} ${t.subject}`, meta: `Ticket · ${t.status}`, run: () => ws.openTicket(t.id) });
      }
    }
    for (const c of data.conversations) {
      if (c.subject.toLowerCase().includes(term) || c.customerName.toLowerCase().includes(term)) {
        out.push({ key: `v${c.id}`, label: c.subject, meta: `Conversation · ${c.customerName}`, run: () => ws.openConversation(c.id) });
      }
    }
    for (const e of data.errorCodes) {
      if (e.code.toLowerCase().includes(term) || e.title.toLowerCase().includes(term)) {
        out.push({ key: `e${e.code}`, label: e.code, meta: `Error code · ${e.title}`, run: () => ws.navigate("tech") });
      }
    }
    return out.slice(0, 8);
  }, [q, data, ws]);

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder="Search customers, #tickets, conversations, error codes…"
        aria-label="Global search"
        className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none transition focus:border-indigo-400 focus:bg-white"
      />
      {focused && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
          {results.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-400">No matches for “{q}”.</div>
          ) : (
            results.map((r) => (
              <button
                key={r.key}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  r.run();
                  setQ("");
                }}
                className="block w-full rounded-lg px-3 py-2 text-left hover:bg-indigo-50"
              >
                <div className="truncate text-xs font-semibold text-slate-800">{r.label}</div>
                <div className="truncate text-[11px] text-slate-500">{r.meta}</div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const ws = useWorkspace();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);

  const items = useMemo(() => {
    const base: Array<{ label: string; run: () => void }> = [
      { label: "Go to Dashboard", run: () => ws.navigate("dashboard") },
      { label: "Go to Inbox", run: () => ws.navigate("inbox") },
      { label: "Go to Calls", run: () => ws.navigate("calls") },
      { label: "Go to Tickets & SLA", run: () => ws.navigate("tickets") },
      { label: "Go to Customers", run: () => ws.navigate("customers") },
      { label: "Go to Notes & Knowledge", run: () => ws.navigate("notes") },
      { label: "Go to Tech Toolkit", run: () => ws.navigate("tech") },
      { label: "Go to Quality (QA)", run: () => ws.navigate("qa") },
      { label: "Go to Performance", run: () => ws.navigate("analytics") },
      { label: "Go to My Profile", run: () => ws.navigate("profile") },
      { label: "New conversation / email", run: () => ws.openComposer() },
      ...(ws.isTeamLead ? [{ label: "Go to Team & Access", run: () => ws.navigate("team") }] : []),
      ...ws.data.customers.map((c) => ({ label: `Customer: ${c.name} (${c.company})`, run: () => ws.openCustomer(c.id) })),
      ...ws.data.tickets.map((t) => ({ label: `Ticket #${t.ticketNumber}: ${t.subject}`, run: () => ws.openTicket(t.id) })),
    ];
    const term = q.toLowerCase();
    return base.filter((i) => i.label.toLowerCase().includes(term)).slice(0, 12);
  }, [q, ws]);

  const choose = (i: number) => {
    const item = items[i];
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-24" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl" role="dialog" aria-label="Command palette">
        <div className="flex items-center gap-2 border-b border-slate-100 px-2 pb-2">
          <Search className="h-4 w-4 text-indigo-600" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") setIndex((i) => Math.min(i + 1, items.length - 1));
              if (e.key === "ArrowUp") setIndex((i) => Math.max(i - 1, 0));
              if (e.key === "Enter") choose(index);
            }}
            placeholder="Jump to a page, customer or ticket…"
            className="h-9 flex-1 text-sm outline-none"
          />
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1 max-h-80 overflow-y-auto">
          {items.length === 0 && <div className="px-3 py-4 text-xs text-slate-400">No results.</div>}
          {items.map((item, i) => (
            <button
              key={item.label + i}
              onMouseEnter={() => setIndex(i)}
              onClick={() => choose(i)}
              className={cn("block w-full rounded-lg px-3 py-2 text-left text-sm", i === index ? "bg-indigo-50 text-indigo-700" : "text-slate-700")}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function FloatingCallBar() {
  const { activeCall, tab, navigate } = useWorkspace();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!activeCall) return;
    const tick = () => setNowMs(Date.now());
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [activeCall]);
  if (!activeCall || tab === "calls") return null;
  const seconds = Math.max(0, Math.round((nowMs - activeCall.startedAt) / 1000));
  return (
    <div className="fixed bottom-5 right-5 z-40 w-72 rounded-2xl border border-indigo-500/40 bg-slate-950 p-4 text-white shadow-2xl">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Call in progress
        </span>
        <span className="font-mono font-bold">{formatClock(seconds)}</span>
      </div>
      <div className="mt-2 text-sm font-bold">{activeCall.customerName}</div>
      <div className="text-[11px] text-slate-400">{activeCall.phone}</div>
      <button
        onClick={() => navigate("calls")}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 py-2 text-xs font-semibold hover:bg-rose-700"
      >
        <PhoneOff className="h-3.5 w-3.5" /> Wrap up & log call
      </button>
    </div>
  );
}
