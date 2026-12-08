"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Clock,
  Copy,
  Mail,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Ticket as TicketIcon,
  Users,
} from "lucide-react";
import { getAnalytics } from "@/app/actions/analytics";
import { aiShiftSummary } from "@/app/actions/ai";
import type { ActivityDay, AgentMetrics, AgentStatus, AnalyticsData } from "@/lib/types";
import type { CsvColumn } from "@/lib/csv";
import { ExportButton } from "./ExportButton";
import { ROLE_LABELS } from "@/lib/types";
import { browserTimeZone, cn, daysAgoIso, formatDuration, startOfTodayIso } from "@/lib/format";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Notice,
  PageHeader,
  SearchInput,
  Skeleton,
  SortButton,
  StatCard,
  Tabs,
} from "./ui";
import { useWorkspace } from "./workspace-context";

// ---------------------------------------------------------------- data hook (shared with DashboardView)

export type AnalyticsRange = "today" | "7d" | "30d";

const RANGE_LABEL: Record<AnalyticsRange, string> = { today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" };

/**
 * Loads analytics from the Postgres reporting RPCs. `loading` is true only when
 * the query itself changes; `reloadKey` changes (e.g. realtime refreshes)
 * refetch silently in the background so the UI doesn't flash.
 */
export function useAnalytics({
  range,
  agentId,
  reloadKey,
}: {
  range: AnalyticsRange;
  agentId: string | null;
  reloadKey: string;
}) {
  const queryKey = `${range}|${agentId ?? "team"}`;
  const [state, setState] = useState<{ queryKey: string; data: AnalyticsData | null; error: string | null } | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const since = range === "today" ? startOfTodayIso() : daysAgoIso(range === "7d" ? 7 : 30);
    const days = range === "30d" ? 30 : 7;
    const settle = (data: AnalyticsData | null, error: string | null) => {
      if (cancelled) return;
      setState((prev) => ({
        queryKey,
        // Keep the last good numbers if a background refresh fails.
        data: data ?? (prev?.queryKey === queryKey ? prev.data : null),
        error,
      }));
    };
    getAnalytics({ since, days, tz: browserTimeZone(), agentId })
      .then((res) => (res.ok ? settle(res.data, null) : settle(null, res.error)))
      .catch(() => settle(null, "Couldn't reach the server to load analytics. Check your connection and retry."));
    return () => {
      cancelled = true;
    };
  }, [queryKey, range, agentId, reloadKey, nonce]);

  const current = state?.queryKey === queryKey ? state : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: !current,
    retry: () => setNonce((n) => n + 1),
  };
}

// ---------------------------------------------------------------- chart (single-series bars, used as small multiples)

function dayLabel(day: string, opts: Intl.DateTimeFormatOptions) {
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, opts);
}

export function TrendBars({
  title,
  unit,
  days,
  pick,
  height = 120,
  className,
}: {
  title: string;
  /** Singular/plural noun used in hover text, e.g. ["call", "calls"]. */
  unit: [string, string];
  days: ActivityDay[];
  pick: (d: ActivityDay) => number;
  height?: number;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = days.map(pick);
  const max = Math.max(0, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const shown = hover !== null ? days[hover] : null;
  const fmt = (n: number) => `${n.toLocaleString()} ${n === 1 ? unit[0] : unit[1]}`;
  const tickIdx = days.length <= 7 ? days.map((_, i) => i) : [0, Math.floor((days.length - 1) / 2), days.length - 1];

  return (
    <figure className={cn("min-w-0", className)} aria-label={`${title}: ${fmt(total)} over ${days.length} days`}>
      <figcaption className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{title}</span>
        <span className="text-[11px] tabular-nums text-slate-500" aria-live="polite">
          {shown ? `${dayLabel(shown.day, { weekday: "short", day: "numeric", month: "short" })}: ${fmt(values[hover!]!)}` : `Total ${fmt(total)}`}
        </span>
      </figcaption>
      <div className="relative" style={{ height }}>
        {/* recessive gridlines: baseline + max */}
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-200" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-slate-300" />
        <span className="pointer-events-none absolute -top-2 right-0 bg-white pl-1 text-[10px] tabular-nums text-slate-400">
          {max}
        </span>
        <div className="absolute inset-0 flex items-end gap-[2px] pr-6" onMouseLeave={() => setHover(null)}>
          {days.map((d, i) => {
            const v = values[i]!;
            const pct = max > 0 ? (v / max) * 100 : 0;
            return (
              <div
                key={d.day}
                className="group flex h-full min-w-0 flex-1 cursor-default items-end"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                role="img"
                aria-label={`${dayLabel(d.day, { weekday: "long", day: "numeric", month: "long" })}: ${fmt(v)}`}
                title={`${dayLabel(d.day, { day: "numeric", month: "short" })}: ${fmt(v)}`}
              >
                <div
                  className={cn(
                    "mx-auto w-full max-w-[28px] rounded-t-[4px] transition-colors",
                    v === 0 ? "bg-slate-200" : hover === i ? "bg-indigo-700" : "bg-indigo-500"
                  )}
                  style={{ height: v === 0 ? 2 : `${Math.max(pct, 3)}%` }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="relative mt-1 h-3.5 pr-6 text-[10px] text-slate-400">
        <div className="flex gap-[2px]">
          {days.map((d, i) => (
            <span key={d.day} className="min-w-0 flex-1 truncate text-center">
              {tickIdx.includes(i) ? dayLabel(d.day, days.length <= 7 ? { weekday: "short" } : { day: "numeric", month: "short" }) : ""}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------- view

const STATUS_TONE: Record<AgentStatus, "emerald" | "indigo" | "amber" | "rose" | "slate"> = {
  Online: "emerald",
  "On Call": "indigo",
  Break: "amber",
  Busy: "rose",
  Offline: "slate",
};

type SortKey = "name" | "calls" | "aht" | "resolved" | "replies" | "tickets" | "qa";

export function AnalyticsView() {
  const ws = useWorkspace();
  const [range, setRange] = useState<AnalyticsRange>("today");
  const { data, error, loading, retry } = useAnalytics({ range, agentId: null, reloadKey: ws.data.loadedAt });

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("calls");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [summary, setSummary] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const kpi = useMemo(() => {
    if (!data) return null;
    const m = data.metrics;
    const calls = m.reduce((a, r) => a + r.calls, 0);
    const aht = calls > 0 ? m.reduce((a, r) => a + r.avgCallSec * r.calls, 0) / calls : 0;
    const resolvedPct = calls > 0 ? m.reduce((a, r) => a + r.resolvedCallPct * r.calls, 0) / calls : 0;
    const replies = m.reduce((a, r) => a + r.emailsSent, 0);
    const tickets = m.reduce((a, r) => a + r.ticketsResolved, 0);
    const slaPct = data.sla.resolvedTotal > 0 ? (data.sla.resolvedWithinSla / data.sla.resolvedTotal) * 100 : null;
    return { calls, aht, resolvedPct, replies, tickets, slaPct };
  }, [data]);

  const liveStatus = useMemo(() => new Map(ws.data.agents.map((a) => [a.id, a.status])), [ws.data.agents]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const filtered = data.metrics.filter(
      (r) => !q || r.fullName.toLowerCase().includes(q) || ROLE_LABELS[r.role]?.toLowerCase().includes(q)
    );
    const val = (r: (typeof filtered)[number]): number | string => {
      switch (sortKey) {
        case "name":
          return r.fullName.toLowerCase();
        case "calls":
          return r.calls;
        case "aht":
          return r.avgCallSec;
        case "resolved":
          return r.resolvedCallPct;
        case "replies":
          return r.emailsSent;
        case "tickets":
          return r.ticketsResolved;
        case "qa":
          return r.qaAvg ?? -1;
      }
    };
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, query, sortKey, sortDir]);

  const exportColumns = useMemo<CsvColumn<AgentMetrics>[]>(
    () => [
      { header: "Agent", value: (r) => r.fullName },
      { header: "Role", value: (r) => ROLE_LABELS[r.role] ?? r.role },
      { header: "Status", value: (r) => liveStatus.get(r.agentId) ?? r.status },
      { header: "Calls", value: (r) => r.calls },
      { header: "Avg handle time (seconds)", value: (r) => (r.calls > 0 ? r.avgCallSec : "") },
      { header: "Avg handle time", value: (r) => (r.calls > 0 ? formatDuration(r.avgCallSec) : "") },
      { header: "Resolved calls %", value: (r) => (r.calls > 0 ? Math.round(r.resolvedCallPct) : "") },
      { header: "Replies sent", value: (r) => r.emailsSent },
      { header: "Tickets resolved", value: (r) => r.ticketsResolved },
      { header: "QA average", value: (r) => (r.qaAvg === null ? "" : r.qaAvg) },
    ],
    [liveStatus]
  );

  const onSort = (k: SortKey) => {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "name" ? "asc" : "desc");
    }
  };

  const generateSummary = async () => {
    setSummaryLoading(true);
    const res = await ws.run(() => aiShiftSummary(startOfTodayIso()));
    setSummaryLoading(false);
    if (res.ok) setSummary(res.data);
  };

  const copySummary = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary);
      ws.toast.success("Report copied to clipboard.");
    } catch {
      ws.toast.error("Couldn't access the clipboard. Select the text and copy it manually.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Analytics"
        subtitle="Live team performance computed from logged calls, replies, tickets and QA audits."
        actions={
          <>
            <Tabs
              value={range}
              onChange={setRange}
              options={(["today", "7d", "30d"] as const).map((r) => ({ value: r, label: RANGE_LABEL[r] }))}
            />
            <Button variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={retry} disabled={loading}>
              Refresh
            </Button>
          </>
        }
      />

      {error && (
        <Notice tone="rose" title="Analytics couldn't be loaded" className="mb-4">
          {error}{" "}
          <button type="button" onClick={retry} className="font-semibold underline">
            Try again
          </button>
        </Notice>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Calls logged" value={kpi?.calls.toLocaleString() ?? "—"} loading={loading} icon={<PhoneCall className="h-3.5 w-3.5" />} />
        <StatCard
          label="Avg handle time"
          value={kpi && kpi.calls > 0 ? formatDuration(kpi.aht) : "—"}
          sub={kpi && kpi.calls === 0 ? "No calls in range" : "Weighted by calls"}
          loading={loading}
          tone="sky"
          icon={<Clock className="h-3.5 w-3.5" />}
        />
        <StatCard
          label="Calls resolved"
          value={kpi && kpi.calls > 0 ? `${Math.round(kpi.resolvedPct)}%` : "—"}
          sub="First-contact disposition"
          loading={loading}
          tone="emerald"
          icon={<Target className="h-3.5 w-3.5" />}
        />
        <StatCard label="Replies sent" value={kpi?.replies.toLocaleString() ?? "—"} loading={loading} tone="violet" icon={<Mail className="h-3.5 w-3.5" />} />
        <StatCard label="Tickets resolved" value={kpi?.tickets.toLocaleString() ?? "—"} loading={loading} tone="teal" icon={<TicketIcon className="h-3.5 w-3.5" />} />
        <StatCard
          label="SLA compliance"
          value={kpi?.slaPct != null ? `${Math.round(kpi.slaPct)}%` : "—"}
          sub={
            data
              ? `${data.sla.openBreached} of ${data.sla.openTotal} open breached`
              : undefined
          }
          loading={loading}
          tone={data && data.sla.openBreached > 0 ? "rose" : "emerald"}
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        {/* Trend */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="Activity trend"
            subtitle={
              <span suppressHydrationWarning>
                Daily totals for the team · {range === "30d" ? "last 30 days" : "last 7 days"} ({browserTimeZoneLabel()})
              </span>
            }
            icon={<BarChart3 className="h-4 w-4" />}
          />
          <div className="p-5">
            {loading ? (
              <div className="grid gap-6 md:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-36 w-full" />
                ))}
              </div>
            ) : !data || data.trend.length === 0 ? (
              <EmptyState icon={<BarChart3 className="h-5 w-5" />} title="No activity data" description="Trend data appears once calls, replies or tickets are logged." />
            ) : (
              <div className="grid gap-6 md:grid-cols-3">
                <TrendBars title="Calls logged" unit={["call", "calls"]} days={data.trend} pick={(d) => d.calls} />
                <TrendBars title="Customer replies" unit={["reply", "replies"]} days={data.trend} pick={(d) => d.messages} />
                <TrendBars title="Tickets resolved" unit={["ticket", "tickets"]} days={data.trend} pick={(d) => d.ticketsResolved} />
              </div>
            )}
          </div>
        </Card>

        {/* AI shift report */}
        <Card className="flex flex-col">
          <CardHeader
            title="My end-of-shift report"
            subtitle="AI-written handover from your real activity today."
            icon={<Sparkles className="h-4 w-4" />}
            actions={
              summary ? (
                <Button variant="ghost" size="xs" icon={<Copy className="h-3 w-3" />} onClick={copySummary}>
                  Copy
                </Button>
              ) : undefined
            }
          />
          <div className="flex flex-1 flex-col gap-3 p-5">
            {!ws.data.features.ai ? (
              <Notice tone="amber" title="AI assistant not configured">
                Set <code className="font-mono">GEMINI_API_KEY</code> on the server to enable AI shift reports.
              </Notice>
            ) : summary ? (
              <pre className="max-h-72 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">
                {summary}
              </pre>
            ) : (
              <p className="text-xs leading-relaxed text-slate-500">
                Summarises your calls, replies, resolved tickets, open queue and today&apos;s handover notes. Nothing is
                invented — if there&apos;s no activity, the report says so.
              </p>
            )}
            <Button
              variant={summary ? "secondary" : "primary"}
              icon={<Sparkles className="h-3.5 w-3.5" />}
              onClick={generateSummary}
              loading={summaryLoading}
              disabled={!ws.data.features.ai}
              className="self-start"
            >
              {summary ? "Regenerate" : "Generate report"}
            </Button>
          </div>
        </Card>
      </div>

      {/* Floor board */}
      <Card className="mt-5">
        <CardHeader
          title="Team floor board"
          subtitle={`${RANGE_LABEL[range]} · status is live`}
          icon={<Users className="h-4 w-4" />}
          actions={
            <>
              <ExportButton filename={`team-performance-${range}`} rows={rows} columns={exportColumns} />
              <SearchInput value={query} onChange={setQuery} placeholder="Search agents…" className="w-56" />
            </>
          }
        />
        {loading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !data || data.metrics.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title="No agents to report on" description="Active agents appear here once they've signed in." />
        ) : rows.length === 0 ? (
          <EmptyState title="No agents match your search" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] uppercase tracking-wide">
                <tr>
                  <th className="px-5 py-2.5" aria-sort={ariaSort("name", sortKey, sortDir)}>
                    <SortButton label="Agent" sortKey="name" current={sortKey} dir={sortDir} onSort={onSort} />
                  </th>
                  <th className="px-3 py-2.5 font-semibold text-slate-500">Status</th>
                  {(
                    [
                      ["calls", "Calls"],
                      ["aht", "AHT"],
                      ["resolved", "Resolved %"],
                      ["replies", "Replies"],
                      ["tickets", "Tickets"],
                      ["qa", "QA avg"],
                    ] as const
                  ).map(([k, label]) => (
                    <th key={k} className="px-3 py-2.5 text-right" aria-sort={ariaSort(k, sortKey, sortDir)}>
                      <SortButton label={label} sortKey={k} current={sortKey} dir={sortDir} onSort={onSort} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const status = liveStatus.get(r.agentId) ?? r.status;
                  return (
                    <tr key={r.agentId} className={cn("hover:bg-slate-50/60", r.agentId === ws.me.id && "bg-indigo-50/30")}>
                      <td className="px-5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={r.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-slate-800">
                              {r.fullName}
                              {r.agentId === ws.me.id && <span className="ml-1 font-normal text-slate-400">(you)</span>}
                            </div>
                            <div className="text-[11px] text-slate-500">{ROLE_LABELS[r.role] ?? r.role}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={STATUS_TONE[status] ?? "slate"}>{status}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.calls}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.calls > 0 ? formatDuration(r.avgCallSec) : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.calls > 0 ? `${Math.round(r.resolvedCallPct)}%` : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.emailsSent}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.ticketsResolved}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {r.qaAvg != null ? (
                          <span title={`${r.qaCount ?? 0} audit${r.qaCount === 1 ? "" : "s"}`}>{Math.round(r.qaAvg)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && !ws.isTeamLead && (
          <p className="border-t border-slate-100 px-5 py-2.5 text-[11px] text-slate-500">
            QA averages are only visible for your own audits. Team Leaders see the full team.
          </p>
        )}
      </Card>
    </div>
  );
}

function ariaSort(k: SortKey, current: SortKey, dir: "asc" | "desc"): "ascending" | "descending" | "none" {
  if (k !== current) return "none";
  return dir === "asc" ? "ascending" : "descending";
}

function browserTimeZoneLabel() {
  return browserTimeZone().replace(/_/g, " ");
}
