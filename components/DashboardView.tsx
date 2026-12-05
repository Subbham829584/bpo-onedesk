"use client";

import React, { useMemo } from "react";
import {
  AlarmClock,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Inbox,
  Mail,
  MessageSquarePlus,
  Phone,
  PhoneCall,
  Pin,
  ShieldAlert,
  Ticket as TicketIcon,
  UserPlus,
  UserX,
} from "lucide-react";
import { ROLE_LABELS, type Ticket } from "@/lib/types";
import { cn, formatDuration, formatRelative, slaInfo } from "@/lib/format";
import { Badge, Button, Card, CardHeader, EmptyState, Notice, Skeleton, StatCard, priorityTone, slaTone } from "./ui";
import { useWorkspace, type NavTab } from "./workspace-context";
import { TrendBars, useAnalytics } from "./AnalyticsView";

interface FocusItem {
  key: string;
  tone: "rose" | "amber" | "indigo";
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}

function bySlaDue(a: Ticket, b: Ticket) {
  if (!a.slaDueAt && !b.slaDueAt) return a.createdAt.localeCompare(b.createdAt);
  if (!a.slaDueAt) return 1;
  if (!b.slaDueAt) return -1;
  return a.slaDueAt.localeCompare(b.slaDueAt);
}

export function DashboardView() {
  const ws = useWorkspace();
  const { data, me, now, isTeamLead } = ws;
  const analytics = useAnalytics({ range: "today", agentId: me.id, reloadKey: data.loadedAt });
  const mine = analytics.data?.metrics.find((m) => m.agentId === me.id) ?? null;

  const derived = useMemo(() => {
    const openTickets = data.tickets.filter((t) => t.status !== "Resolved");
    const queue = openTickets.filter((t) => t.assignedTo === me.id || !t.assignedTo).sort(bySlaDue);
    const myOpen = openTickets.filter((t) => t.assignedTo === me.id);
    const breachScope = isTeamLead ? openTickets : queue;
    const breached = breachScope.filter((t) => slaInfo(t, now).state === "breached");
    const openConvs = data.conversations.filter((c) => c.status !== "resolved");
    const unread = openConvs.filter((c) => c.unread);
    const followUps = openConvs.filter(
      (c) => c.followUpDue && new Date(c.followUpDue).getTime() <= now && (c.assignedTo === me.id || !c.assignedTo)
    );
    const unassignedConvs = openConvs.filter((c) => !c.assignedTo);
    const unassignedTickets = openTickets.filter((t) => !t.assignedTo);
    const pinned = [...data.notes]
      .filter((n) => n.pinned || n.type === "process_update")
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 3);
    return { queue, myOpen, breached, unread, followUps, unassignedConvs, unassignedTickets, pinned };
  }, [data.tickets, data.conversations, data.notes, me.id, isTeamLead, now]);

  const focus = useMemo<FocusItem[]>(() => {
    const items: FocusItem[] = [];
    const next = derived.queue.find((t) => t.slaDueAt);
    if (next) {
      const sla = slaInfo(next, now);
      if (sla.state === "breached" || sla.state === "critical" || sla.state === "warning") {
        items.push({
          key: "sla",
          tone: sla.state === "warning" ? "amber" : "rose",
          icon: <ShieldAlert className="h-4 w-4" />,
          title: `#${next.ticketNumber} · ${sla.label}`,
          detail: `${next.subject} — ${next.customerName}`,
          onClick: () => ws.openTicket(next.id),
        });
      }
    }
    if (derived.breached.length > 1) {
      items.push({
        key: "breached",
        tone: "rose",
        icon: <AlertTriangle className="h-4 w-4" />,
        title: `${derived.breached.length} tickets past SLA`,
        detail: isTeamLead ? "Across the team — reassign or escalate." : "In your queue — resolve or escalate.",
        onClick: () => ws.navigate("tickets"),
      });
    }
    if (derived.followUps.length > 0) {
      items.push({
        key: "followups",
        tone: "amber",
        icon: <AlarmClock className="h-4 w-4" />,
        title: `${derived.followUps.length} follow-up${derived.followUps.length === 1 ? "" : "s"} due`,
        detail: derived.followUps
          .slice(0, 2)
          .map((c) => c.customerName)
          .join(", "),
        onClick: () => ws.openConversation(derived.followUps[0]!.id),
      });
    }
    if (derived.unassignedConvs.length > 0) {
      items.push({
        key: "unassigned-convs",
        tone: "indigo",
        icon: <Inbox className="h-4 w-4" />,
        title: `${derived.unassignedConvs.length} unassigned conversation${derived.unassignedConvs.length === 1 ? "" : "s"}`,
        detail: "Pick one up from the inbox.",
        onClick: () => ws.navigate("inbox"),
      });
    }
    if (derived.unassignedTickets.length > 0) {
      items.push({
        key: "unassigned-tickets",
        tone: "indigo",
        icon: <UserX className="h-4 w-4" />,
        title: `${derived.unassignedTickets.length} unassigned ticket${derived.unassignedTickets.length === 1 ? "" : "s"}`,
        detail: "Claim or assign them from Tickets.",
        onClick: () => ws.navigate("tickets"),
      });
    }
    return items;
  }, [derived, now, isTeamLead, ws]);

  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = me.fullName.split(/\s+/)[0] || me.fullName;

  const quickActions: Array<{ label: string; icon: React.ReactNode; onClick: () => void }> = [
    { label: "New conversation", icon: <MessageSquarePlus className="h-4 w-4" />, onClick: () => ws.openComposer() },
    { label: "New ticket", icon: <TicketIcon className="h-4 w-4" />, onClick: () => ws.navigate("tickets") },
    { label: "Log a call", icon: <Phone className="h-4 w-4" />, onClick: () => ws.navigate("calls") },
    { label: "Add customer", icon: <UserPlus className="h-4 w-4" />, onClick: () => ws.navigate("customers") },
    { label: "Knowledge base", icon: <BookOpen className="h-4 w-4" />, onClick: () => ws.navigate("notes") },
  ];

  const go = (tab: NavTab) => () => ws.navigate(tab);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900" suppressHydrationWarning>
            {greeting}, {firstName}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {ROLE_LABELS[me.role]}
            {me.department ? ` · ${me.department}` : ""}
            {me.shift ? ` · ${me.shift}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {quickActions.map((a) => (
            <Button key={a.label} variant="secondary" icon={a.icon} onClick={a.onClick}>
              {a.label}
            </Button>
          ))}
        </div>
      </div>

      {analytics.error && (
        <Notice tone="rose" title="Today's metrics couldn't be loaded">
          {analytics.error}{" "}
          <button type="button" onClick={analytics.retry} className="font-semibold underline">
            Try again
          </button>
        </Notice>
      )}

      {/* My performance today */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="My calls today"
          value={mine ? mine.calls : analytics.error ? "—" : 0}
          sub={mine && mine.calls > 0 ? `${Math.round(mine.resolvedCallPct)}% resolved` : "No calls logged yet"}
          loading={analytics.loading}
          icon={<PhoneCall className="h-3.5 w-3.5" />}
          onClick={go("calls")}
        />
        <StatCard
          label="Avg call time"
          value={mine && mine.calls > 0 ? formatDuration(mine.avgCallSec) : "—"}
          sub="Across today's calls"
          loading={analytics.loading}
          tone="sky"
          icon={<Clock className="h-3.5 w-3.5" />}
        />
        <StatCard
          label="Replies sent"
          value={mine ? mine.emailsSent : analytics.error ? "—" : 0}
          sub="Customer-facing messages"
          loading={analytics.loading}
          tone="violet"
          icon={<Mail className="h-3.5 w-3.5" />}
          onClick={go("inbox")}
        />
        <StatCard
          label="Tickets resolved"
          value={mine ? mine.ticketsResolved : analytics.error ? "—" : 0}
          sub="Resolved by you today"
          loading={analytics.loading}
          tone="emerald"
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          onClick={go("tickets")}
        />
      </div>

      {/* Live workload */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="My open tickets" value={derived.myOpen.length} tone="indigo" icon={<TicketIcon className="h-3.5 w-3.5" />} onClick={go("tickets")} />
        <StatCard
          label="Unread conversations"
          value={derived.unread.length}
          tone="sky"
          icon={<Inbox className="h-3.5 w-3.5" />}
          onClick={go("inbox")}
        />
        <StatCard
          label="Follow-ups due"
          value={derived.followUps.length}
          sub="Mine or unassigned"
          tone={derived.followUps.length > 0 ? "amber" : "slate"}
          icon={<AlarmClock className="h-3.5 w-3.5" />}
          onClick={go("inbox")}
        />
        <StatCard
          label="SLA breaches"
          value={derived.breached.length}
          sub={isTeamLead ? "Open tickets, whole team" : "In your queue"}
          tone={derived.breached.length > 0 ? "rose" : "emerald"}
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          onClick={go("tickets")}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* Work queue */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="My work queue"
            subtitle="Open tickets assigned to you or unassigned, soonest SLA first."
            icon={<TicketIcon className="h-4 w-4" />}
            actions={
              <Button variant="ghost" size="xs" onClick={go("tickets")}>
                All tickets <ChevronRight className="h-3 w-3" />
              </Button>
            }
          />
          {derived.queue.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="Your queue is clear"
              description="No open tickets are assigned to you or waiting for an owner."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {derived.queue.slice(0, 6).map((t) => {
                const sla = slaInfo(t, now);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => ws.openTicket(t.id)}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">#{t.ticketNumber}</span>
                          <span className="truncate text-sm font-semibold text-slate-800">{t.subject}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                          <span>{t.customerName}</span>
                          <span>·</span>
                          <span>{t.status}</span>
                          {!t.assignedTo && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-indigo-600">Unassigned</span>
                            </>
                          )}
                        </div>
                      </div>
                      <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                      <Badge tone={slaTone(sla.state)} className="hidden sm:inline-flex">
                        {sla.label}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {derived.queue.length > 6 && (
            <p className="border-t border-slate-100 px-5 py-2.5 text-[11px] text-slate-500">
              +{derived.queue.length - 6} more in your queue
            </p>
          )}
        </Card>

        {/* Shift focus */}
        <Card>
          <CardHeader title="Shift focus" subtitle="What needs attention right now." icon={<AlertTriangle className="h-4 w-4" />} />
          {focus.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="All clear"
              description="No SLA risks, overdue follow-ups or unassigned work."
            />
          ) : (
            <ul className="space-y-2 p-4">
              {focus.map((f) => (
                <li key={f.key}>
                  <button
                    type="button"
                    onClick={f.onClick}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition hover:shadow-sm",
                      f.tone === "rose" && "border-rose-200 bg-rose-50/60 text-rose-800",
                      f.tone === "amber" && "border-amber-200 bg-amber-50/60 text-amber-900",
                      f.tone === "indigo" && "border-indigo-200 bg-indigo-50/50 text-indigo-900"
                    )}
                  >
                    <span className="mt-0.5 shrink-0">{f.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{f.title}</span>
                      <span className="block truncate text-[11px] opacity-80">{f.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* My 7-day activity */}
        <Card className="xl:col-span-2">
          <CardHeader title="My activity — last 7 days" subtitle="From calls, replies and tickets you logged." icon={<PhoneCall className="h-4 w-4" />} />
          <div className="p-5">
            {analytics.loading ? (
              <div className="grid gap-6 sm:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-28 w-full" />
                ))}
              </div>
            ) : !analytics.data || analytics.data.trend.length === 0 ? (
              <EmptyState title="No activity yet" description="Your daily activity appears here as you work." />
            ) : (
              <div className="grid gap-6 sm:grid-cols-3">
                <TrendBars title="Calls" unit={["call", "calls"]} days={analytics.data.trend} pick={(d) => d.calls} height={90} />
                <TrendBars title="Replies" unit={["reply", "replies"]} days={analytics.data.trend} pick={(d) => d.messages} height={90} />
                <TrendBars title="Tickets resolved" unit={["ticket", "tickets"]} days={analytics.data.trend} pick={(d) => d.ticketsResolved} height={90} />
              </div>
            )}
          </div>
        </Card>

        {/* Pinned notes */}
        <Card>
          <CardHeader
            title="Pinned & process updates"
            icon={<Pin className="h-4 w-4" />}
            actions={
              <Button variant="ghost" size="xs" onClick={go("notes")}>
                All notes <ChevronRight className="h-3 w-3" />
              </Button>
            }
          />
          {derived.pinned.length === 0 ? (
            <EmptyState icon={<Pin className="h-5 w-5" />} title="Nothing pinned" description="Pin handover notes or publish process updates to see them here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {derived.pinned.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={go("notes")} className="block w-full px-5 py-3 text-left transition hover:bg-slate-50">
                    <div className="flex items-center gap-2">
                      {n.pinned && <Pin className="h-3 w-3 shrink-0 text-indigo-500" aria-label="Pinned" />}
                      <span className="truncate text-sm font-semibold text-slate-800">{n.title}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.content}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {n.type === "process_update" ? "Process update" : n.type === "handover" ? "Handover" : n.type === "customer" ? "Customer note" : "Personal"}{" "}
                      · {n.author} · {formatRelative(n.updatedAt, now)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
