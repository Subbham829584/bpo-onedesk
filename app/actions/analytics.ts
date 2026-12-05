"use server";

import { z } from "zod";
import { must, parse, runAction } from "@/lib/actions";
import type { ActivityDay, AgentMetrics, AnalyticsData, SlaSummary } from "@/lib/types";

const schema = z.object({
  /** Start of the reporting window (ISO). The client passes local midnight etc. */
  since: z.iso.datetime({ offset: true }),
  days: z.number().int().min(1).max(90).default(7),
  tz: z.string().trim().max(64).default("UTC"),
  /** Restrict the trend to one agent (defaults to the whole team). */
  agentId: z.uuid().nullable().optional(),
});

export type AnalyticsQuery = z.input<typeof schema>;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function getAnalytics(input: AnalyticsQuery) {
  return runAction<AnalyticsData>(
    async ({ supabase }) => {
      const q = parse(schema, input);
      const [metrics, trend, sla] = await Promise.all([
        supabase.rpc("team_metrics", { p_since: q.since }),
        supabase.rpc("activity_trend", { p_days: q.days, p_tz: q.tz, p_agent: q.agentId ?? null }),
        supabase.rpc("sla_summary", { p_since: q.since }),
      ]);
      const m = (must(metrics) ?? []) as any[];
      const t = (must(trend) ?? []) as any[];
      const s = ((must(sla) ?? []) as any[])[0] ?? {};

      return {
        metrics: m.map(
          (r): AgentMetrics => ({
            agentId: r.agent_id,
            fullName: r.full_name,
            role: r.role,
            status: r.status,
            calls: r.calls,
            avgCallSec: r.avg_call_sec,
            resolvedCallPct: r.resolved_call_pct,
            emailsSent: r.emails_sent,
            ticketsResolved: r.tickets_resolved,
            qaAvg: r.qa_avg,
            qaCount: r.qa_count,
          })
        ),
        trend: t.map(
          (r): ActivityDay => ({
            day: r.day,
            calls: r.calls,
            messages: r.messages,
            ticketsCreated: r.tickets_created,
            ticketsResolved: r.tickets_resolved,
          })
        ),
        sla: {
          resolvedTotal: s.resolved_total ?? 0,
          resolvedWithinSla: s.resolved_within_sla ?? 0,
          openTotal: s.open_total ?? 0,
          openBreached: s.open_breached ?? 0,
        } satisfies SlaSummary,
      };
    },
    { refresh: false }
  );
}
