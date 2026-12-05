import "server-only";
import { refresh } from "next/cache";
import { z } from "zod";
import { AuthError, requireAgent, type AgentContext } from "@/lib/auth/guard";
import { ConfigError } from "@/lib/supabase/server";
import { firstError } from "@/lib/validation";
import type { ActionResult, AgentRole } from "@/lib/types";

export class UserError extends Error {}

interface PgError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

function isPgError(e: unknown): e is PgError {
  return typeof e === "object" && e !== null && "message" in e && ("code" in e || "details" in e);
}

function describe(err: unknown): string {
  if (err instanceof AuthError || err instanceof UserError || err instanceof ConfigError) return err.message;
  if (err instanceof z.ZodError) return firstError(err);
  if (isPgError(err)) {
    const msg = err.message ?? "";
    if (err.code === "42501" || /row-level security|permission denied/i.test(msg)) {
      return "You don't have permission to do that.";
    }
    if (err.code === "23505") return "A record with that value already exists.";
    if (err.code === "23503") return "This record references something that no longer exists.";
    if (err.code === "23514") return "One of the values is not allowed.";
    if (err.code === "PGRST116") return "That record no longer exists or you can't access it.";
    if (err.code === "PGRST205" || err.code === "42703" || err.code === "42P01") {
      return "The workspace database schema is out of date. Run the latest Supabase migration.";
    }
    console.error("[action] database error:", err);
    return `Couldn't save changes: ${msg}`;
  }
  console.error("[action] unexpected error:", err);
  return "Something went wrong. Please try again.";
}

interface RunOptions {
  roles?: AgentRole[];
  /** Re-render the workspace after success (default true for mutations). */
  refresh?: boolean;
}

/** Wraps a Server Action: authorization, error mapping and UI refresh. */
export async function runAction<T>(
  fn: (ctx: AgentContext) => Promise<T>,
  options: RunOptions = {}
): Promise<ActionResult<T>> {
  try {
    const ctx = await requireAgent(options.roles);
    const data = await fn(ctx);
    if (options.refresh !== false) refresh();
    return { ok: true, data } as ActionResult<T>;
  } catch (err) {
    return { ok: false, error: describe(err) };
  }
}

/** Unwraps a PostgREST response, throwing its error. */
export function must<T>(res: { data: T; error: PgError | null }): T {
  if (res.error) throw res.error;
  return res.data;
}

/** Unwraps a single-row response (`.single()`), asserting the row exists. */
export function one<T>(res: { data: T | null; error: PgError | null }): NonNullable<T> {
  if (res.error) throw res.error;
  if (res.data === null || res.data === undefined) {
    throw new UserError("That record no longer exists or you can't access it.");
  }
  return res.data as NonNullable<T>;
}

/** Ensures an update/delete actually affected a row (RLS silently filters). */
export function mustAffect<T>(res: { data: T[] | null; error: PgError | null }, what = "record"): T[] {
  const rows = must(res) ?? [];
  if (rows.length === 0) {
    throw new UserError(`You can't modify this ${what}, or it no longer exists.`);
  }
  return rows;
}

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  return schema.parse(input);
}
