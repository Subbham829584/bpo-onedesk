import "server-only";
import { cache } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { mapProfile, type ProfileRow } from "@/lib/data/mappers";
import type { AgentProfile, AgentRole } from "@/lib/types";

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code: "unauthenticated" | "inactive" | "password_required" | "forbidden" | "setup"
  ) {
    super(message);
  }
}

export interface SessionContext {
  supabase: SupabaseClient;
  user: User;
  profile: AgentProfile | null;
  /** Raw DB error when the profile could not be read (e.g. migration missing). */
  profileError: string | null;
}

/**
 * Validates the session with Supabase Auth (not just the cookie) and loads the
 * caller's profile. Memoised per request.
 */
export const getSession = cache(async (): Promise<SessionContext | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const { data: row, error: profileErr } = await supabase
    .from("agent_profiles")
    .select("*")
    .eq("id", data.user.id)
    .maybeSingle<ProfileRow>();

  return {
    supabase,
    user: data.user,
    profile: row ? mapProfile(row) : null,
    profileError: profileErr ? profileErr.message : null,
  };
});

export interface AgentContext {
  supabase: SupabaseClient;
  user: User;
  me: AgentProfile;
}

/**
 * For Server Actions / Route Handlers: requires a fully onboarded, active
 * agent (optionally with one of the given roles). Throws AuthError otherwise.
 */
export async function requireAgent(roles?: AgentRole[]): Promise<AgentContext> {
  const session = await getSession();
  if (!session) throw new AuthError("Your session has expired. Please sign in again.", "unauthenticated");
  if (session.profileError) {
    throw new AuthError(
      "Workspace database is not set up yet (run the Supabase migrations).",
      "setup"
    );
  }
  const me = session.profile;
  if (!me || !me.isActive) {
    throw new AuthError("Your account is not active. Contact your team lead.", "inactive");
  }
  if (!me.passwordSet) {
    throw new AuthError("Create your password to finish setting up your account.", "password_required");
  }
  if (roles && !roles.includes(me.role)) {
    throw new AuthError("You don't have permission to do that.", "forbidden");
  }
  return { supabase: session.supabase, user: session.user, me };
}
