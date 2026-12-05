import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export class RateLimitError extends Error {}

/** Best-effort client IP from proxy headers. */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Consumes one hit from a fixed-window limiter stored in Postgres (works
 * across serverless instances). Fails closed: if the limiter is unavailable
 * the request is rejected rather than allowed through unthrottled.
 */
export async function enforceRateLimit(key: string, limit: number, windowSeconds: number) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("[rate-limit] limiter unavailable:", error.message);
    throw new RateLimitError(
      "Sign-in is temporarily unavailable: the security database is not set up. Ask an administrator to run the Supabase migrations."
    );
  }
  if (data !== true) {
    throw new RateLimitError("Too many attempts. Please wait a few minutes and try again.");
  }
}
