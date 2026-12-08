"use server";

import { z } from "zod";
import { must, parse, runAction } from "@/lib/actions";
import { mapAuditEntry } from "@/lib/data/mappers";
import type { AuditEntry } from "@/lib/types";

const PAGE = 30;

/** Team Leads only (also enforced by Row Level Security on audit_log). */
export async function getAuditLog(input: { before?: string | null } = {}) {
  return runAction<{ entries: AuditEntry[]; hasMore: boolean }>(
    async ({ supabase }) => {
      const before = parse(z.iso.datetime({ offset: true }).nullable().optional(), input.before ?? null);
      let q = supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(PAGE + 1);
      if (before) q = q.lt("created_at", before);
      const rows = must(await q) ?? [];
      return { entries: rows.slice(0, PAGE).map(mapAuditEntry), hasMore: rows.length > PAGE };
    },
    { roles: ["tl"], refresh: false }
  );
}
