import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, publicEnv, serverEnv } from "@/lib/env";
import { ConfigError } from "./server";

let cached: SupabaseClient | null = null;

/**
 * Service-role client. Bypasses RLS — use only for operations that must run
 * with elevated privileges (auth administration, rate limiting, profile flags)
 * and only after the caller has been authorized in application code.
 */
export function createAdminClient(): SupabaseClient {
  if (cached) return cached;
  const { serviceRoleKey } = serverEnv();
  if (!isSupabaseConfigured() || !serviceRoleKey) {
    throw new ConfigError(
      "Server is missing SUPABASE_SERVICE_ROLE_KEY. Add it to the environment to enable sign-in."
    );
  }
  cached = createClient(publicEnv.supabaseUrl!, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
