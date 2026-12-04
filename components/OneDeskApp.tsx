"use client";

import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Inbox,
  Phone,
  Ticket as TicketIcon,
  Users,
  BookOpen,
  Wrench,
  BarChart3,
  Search,
  Sparkles,
  RotateCcw,
  PhoneOff,
  Mic,
  MicOff,
  Pause,
  Play,
  X,
  LogOut,
} from "lucide-react";
import {
  AgentRole,
  AgentStatus,
  CallDisposition,
  Conversation,
  Customer,
  WorkspaceData,
} from "@/lib/types";
import { getBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { AuthScreen, AuthUser } from "./AuthScreen";
import { DashboardView, NavTab } from "./DashboardView";
import { InboxView } from "./InboxView";
import { CallingView } from "./CallingView";
import { TicketsView } from "./TicketsView";
import { CustomersView } from "./CustomersView";
import { NotesKbView } from "./NotesKbView";
import { TechToolkitView } from "./TechToolkitView";
import { AnalyticsView } from "./AnalyticsView";

interface OneDeskAppProps {
  initialData: WorkspaceData;
}

export function OneDeskApp({ initialData }: OneDeskAppProps) {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [data, setData] = useState<WorkspaceData>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [role, setRole] = useState<AgentRole>("cx");
  const [agentStatus, setAgentStatus] = useState<AgentStatus>("Online");
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialData.conversations[0]?.id || null
  );
  const [globalSearch, setGlobalSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Floating Active Call state
  const [activeCall, setActiveCall] = useState<{
    customer: Customer;
    seconds: number;
    muted: boolean;
    onHold: boolean;
  } | null>(null);

  // Quick Compose Email Modal
  const [showCompose, setShowCompose] = useState(false);
  const [composeCustId, setComposeCustId] = useState(initialData.customers[0]?.id || "");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");

  useEffect(() => {
    const checkSession = async () => {
      const sb = getBrowserSupabase();
      if (sb) {
        const { data: sess } = await sb.auth.getSession();
        if (sess.session?.user) {
          const meta = sess.session.user.user_metadata as
            | { full_name?: string; role?: AgentRole }
            | undefined;
          const u: AuthUser = {
            email: sess.session.user.email || "",
            fullName: meta?.full_name || sess.session.user.email?.split("@")[0] || "Agent",
            role: meta?.role || "cx",
            mode: "supabase",
          };
          setAuthUser(u);
          setRole(u.role);
          setAuthChecked(true);
          return;
        }
      }
      const saved = sessionStorage.getItem("bpo_onedesk_auth");
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as AuthUser;
          setAuthUser(parsed);
          setRole(parsed.role);
        } catch {
          // ignore
        }
      }
      setAuthChecked(true);
    };
    checkSession();
  }, []);

  useEffect(() => {
    fetch("/api/workspace")
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh) => {
        if (fresh) setData(fresh);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeCall || activeCall.onHold) return;
    const interval = setInterval(() => {
      setActiveCall((prev) => (prev ? { ...prev, seconds: prev.seconds + 1 } : null));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeCall]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleAction = async (action: string, payload: Record<string, unknown>) => {
    const res = await fetch("/api/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    if (res.ok) {
      const updated = (await res.json()) as WorkspaceData;
      setData(updated);
      showToast("Saved to BPO OneDesk");
    }
  };

  const handleCallAi = async (
    task: string,
    input: Record<string, unknown>
  ): Promise<string> => {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task, input }),
    });
    if (!res.ok) return "AI assistant is temporarily unavailable.";
    const json = (await res.json()) as { result: string };
    return json.result;
  };

  const handleStartCall = (customer: Customer) => {
    setActiveCall({ customer, seconds: 0, muted: false, onHold: false });
    setAgentStatus("On Call");
    showToast(`Calling ${customer.name}...`);
  };

  const handleEndCallWithDisposition = async (
    disposition: CallDisposition,
    notes: string,
    aiSummary: string
  ) => {
    const target = activeCall?.customer || data.customers[0];
    await handleAction("log_call", {
      customerId: target.id,
      customerName: target.name,
      phone: target.phone,
      direction: "outbound",
      durationSec: activeCall?.seconds || 120,
      disposition,
      notes,
      aiSummary,
    });
    setActiveCall(null);
    setAgentStatus("Online");
  };

  const handleCreateTicketFromConv = async (conv: Conversation) => {
    await handleAction("create_ticket", {
      customerId: conv.customerId,
      subject: conv.subject,
      description: conv.messages[0]?.body || conv.subject,
      category: conv.category,
      priority: conv.priority,
    });
    setActiveTab("tickets");
  };

  const unreadInboxCount = data.conversations.filter((c) => c.unread).length;
  const openTicketCount = data.tickets.filter((t) => t.status !== "Resolved").length;

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: "inbox", label: "Omnichannel Inbox", icon: <Inbox className="h-4 w-4" />, badge: unreadInboxCount },
    { id: "calls", label: "Calls & Dialer", icon: <Phone className="h-4 w-4" /> },
    { id: "tickets", label: "Tickets & SLA", icon: <TicketIcon className="h-4 w-4" />, badge: openTicketCount },
    { id: "customers", label: "Customer 360°", icon: <Users className="h-4 w-4" /> },
    { id: "notes", label: "Notes & SOPs", icon: <BookOpen className="h-4 w-4" /> },
    { id: "tech", label: "Tech Toolkit", icon: <Wrench className="h-4 w-4" /> },
    { id: "analytics", label: "Performance & AI", icon: <BarChart3 className="h-4 w-4" /> },
  ];

  // Global search quick results
  const searchMatches = globalSearch.trim()
    ? [
        ...data.customers
          .filter((c) => c.name.toLowerCase().includes(globalSearch.toLowerCase()))
          .map((c) => ({ label: `Customer: ${c.name} (${c.company})`, tab: "customers" as NavTab })),
        ...data.tickets
          .filter(
            (t) =>
              t.ticketNumber.includes(globalSearch) ||
              t.subject.toLowerCase().includes(globalSearch.toLowerCase())
          )
          .map((t) => ({ label: `Ticket #${t.ticketNumber}: ${t.subject}`, tab: "tickets" as NavTab })),
        ...data.errorCodes
          .filter((e) => e.code.toLowerCase().includes(globalSearch.toLowerCase()))
          .map((e) => ({ label: `Error: ${e.code} — ${e.title}`, tab: "tech" as NavTab })),
      ].slice(0, 5)
    : [];

  const handleAuthenticated = (user: AuthUser) => {
    setAuthUser(user);
    setRole(user.role);
    if (user.role === "tech") setActiveTab("tech");
    else if (user.role === "process") setActiveTab("notes");
    else if (user.role === "tl") setActiveTab("analytics");
    else setActiveTab("dashboard");
    sessionStorage.setItem("bpo_onedesk_auth", JSON.stringify(user));
  };

  const handleSignOut = async () => {
    const sb = getBrowserSupabase();
    if (sb) await sb.auth.signOut();
    sessionStorage.removeItem("bpo_onedesk_auth");
    setAuthUser(null);
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs font-semibold text-indigo-200">
        Loading BPO OneDesk...
      </div>
    );
  }

  if (!authUser) {
    return (
      <AuthScreen
        supabaseReady={isSupabaseConfigured()}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {/* Left Navigation Rail */}
      <aside className="hidden w-60 shrink-0 flex-col bg-slate-950 text-slate-300 md:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold shadow-md">
            1D
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">BPO OneDesk</div>
            <div className="text-[10px] text-indigo-300">All-in-One Workspace</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-slate-800 text-indigo-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3 space-y-2">
          <div className="rounded-xl bg-slate-900 p-3 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" /> Gemini AI Active
            </div>
            <div className="mt-1 text-slate-400">
              Reply, Grammar, Call Summary, Ticket Classifier & SOP Copilot
            </div>
          </div>
          <button
            onClick={() => handleAction("reset_demo_data", {})}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 py-2 text-[11px] font-medium text-slate-400 hover:bg-slate-900 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" /> Reset Sample Data
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Command Header */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-[220px]">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Quick search customers, #tickets, error codes..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-400 focus:bg-white"
              />
              {searchMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-10 z-30 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  {searchMatches.map((m, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setActiveTab(m.tab);
                        setGlobalSearch("");
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-indigo-50"
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Role Workspace Switcher */}
            <select
              value={role}
              onChange={(e) => {
                const r = e.target.value as AgentRole;
                setRole(r);
                if (r === "tech") setActiveTab("tech");
                else if (r === "process") setActiveTab("notes");
                else if (r === "tl") setActiveTab("analytics");
                else setActiveTab("dashboard");
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none"
            >
              <option value="cx">Workspace: CX Agent</option>
              <option value="tech">Workspace: Tech Support</option>
              <option value="process">Workspace: Process Associate</option>
              <option value="tl">Workspace: Team Leader</option>
            </select>

            {/* Agent Status Pill */}
            <select
              value={agentStatus}
              onChange={(e) => setAgentStatus(e.target.value as AgentStatus)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold outline-none ${
                agentStatus === "Online"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : agentStatus === "On Call"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              <option value="Online">● Agent Online</option>
              <option value="On Call">● On Call</option>
              <option value="Break">● On Break</option>
              <option value="Busy">● Busy / Wrap-up</option>
            </select>

            <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs sm:flex">
              <span className="font-semibold text-slate-800">{authUser.fullName}</span>
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                {authUser.mode}
              </span>
            </div>

            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeTab === item.id
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Active View Canvas */}
        <main className="flex-1 p-4 sm:p-6">
          {activeTab === "dashboard" && (
            <DashboardView
              data={data}
              role={role}
              onNavigate={setActiveTab}
              onStartCall={(c) => {
                handleStartCall(c);
                setActiveTab("calls");
              }}
              onOpenTicket={() => setActiveTab("tickets")}
              onQuickCompose={() => setShowCompose(true)}
              onQuickTicket={() => setActiveTab("tickets")}
            />
          )}

          {activeTab === "inbox" && (
            <InboxView
              data={data}
              selectedConvId={selectedConvId}
              onSelectConv={setSelectedConvId}
              onAction={handleAction}
              onCallAi={handleCallAi}
              onStartCall={handleStartCall}
              onCreateTicketFromConv={handleCreateTicketFromConv}
            />
          )}

          {activeTab === "calls" && (
            <CallingView
              data={data}
              activeCall={activeCall}
              onStartCall={handleStartCall}
              onEndCallWithDisposition={handleEndCallWithDisposition}
              onToggleMute={() =>
                setActiveCall((p) => (p ? { ...p, muted: !p.muted } : null))
              }
              onToggleHold={() =>
                setActiveCall((p) => (p ? { ...p, onHold: !p.onHold } : null))
              }
              onCallAi={handleCallAi}
            />
          )}

          {activeTab === "tickets" && (
            <TicketsView data={data} onAction={handleAction} onCallAi={handleCallAi} />
          )}

          {activeTab === "customers" && (
            <CustomersView
              data={data}
              onAction={handleAction}
              onStartCall={(c) => {
                handleStartCall(c);
                setActiveTab("calls");
              }}
            />
          )}

          {activeTab === "notes" && (
            <NotesKbView data={data} onAction={handleAction} onCallAi={handleCallAi} />
          )}

          {activeTab === "tech" && <TechToolkitView data={data} onAction={handleAction} />}

          {activeTab === "analytics" && (
            <AnalyticsView data={data} onCallAi={handleCallAi} />
          )}
        </main>
      </div>

      {/* Floating Active Call Overlay (UJET-style) */}
      {activeCall && activeTab !== "calls" && (
        <div className="fixed bottom-5 right-5 z-40 w-72 rounded-2xl bg-slate-950 p-4 text-white shadow-2xl border border-indigo-500/40">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              {activeCall.onHold ? "ON HOLD" : "ACTIVE CALL"}
            </span>
            <span className="font-mono font-bold">
              {String(Math.floor(activeCall.seconds / 60)).padStart(2, "0")}:
              {String(activeCall.seconds % 60).padStart(2, "0")}
            </span>
          </div>
          <div className="mt-2 text-sm font-bold">{activeCall.customer.name}</div>
          <div className="text-[11px] text-slate-400">{activeCall.customer.phone}</div>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() =>
                setActiveCall((p) => (p ? { ...p, muted: !p.muted } : null))
              }
              className={`rounded-lg p-2 ${
                activeCall.muted ? "bg-amber-500 text-slate-950" : "bg-slate-800 hover:bg-slate-700"
              }`}
              title="Mute"
            >
              {activeCall.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              onClick={() =>
                setActiveCall((p) => (p ? { ...p, onHold: !p.onHold } : null))
              }
              className={`rounded-lg p-2 ${
                activeCall.onHold ? "bg-amber-500 text-slate-950" : "bg-slate-800 hover:bg-slate-700"
              }`}
              title="Hold"
            >
              {activeCall.onHold ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setActiveTab("calls")}
              className="flex-1 rounded-lg bg-indigo-600 py-2 text-xs font-semibold hover:bg-indigo-700"
            >
              Open Dialer
            </button>
            <button
              onClick={() => handleEndCallWithDisposition("Resolved", "Ended from quick bar", "")}
              className="rounded-lg bg-rose-600 p-2 hover:bg-rose-700"
              title="End Call"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Compose Email Modal */}
      {showCompose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Compose New Email</h3>
              <button onClick={() => setShowCompose(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <select
              value={composeCustId}
              onChange={(e) => setComposeCustId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  To: {c.name} ({c.email})
                </option>
              ))}
            </select>
            <input
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              placeholder="Email Subject..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            />
            <textarea
              rows={4}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your email message..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCompose(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!composeSubject.trim()) return;
                  await handleAction("create_conversation", {
                    customerId: composeCustId,
                    channel: "email",
                    subject: composeSubject,
                    body: composeBody,
                  });
                  setComposeSubject("");
                  setComposeBody("");
                  setShowCompose(false);
                  setActiveTab("inbox");
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Send Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
