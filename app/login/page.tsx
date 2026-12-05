import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginFlow } from "@/components/auth/LoginFlow";
import { Notice } from "@/components/ui";
import { isSupabaseConfigured, serverEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in · BPO OneDesk" };

const REASONS: Record<string, string> = {
  inactive: "Your account is not active. Contact your team lead.",
  rejected: "Your registration was not approved. Contact your team lead if you think this is a mistake.",
  expired: "Your session expired. Please sign in again.",
  signed_out: "You have been signed out.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const reason = typeof params.reason === "string" ? REASONS[params.reason] ?? null : null;
  const configured = isSupabaseConfigured() && Boolean(serverEnv().serviceRoleKey);

  return (
    <AuthShell>
      {configured ? (
        <LoginFlow notice={reason} />
      ) : (
        <div className="space-y-3">
          <h2 className="text-xl font-extrabold text-slate-900">Sign-in is not configured</h2>
          <Notice tone="rose">
            The server is missing Supabase credentials. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
            SUPABASE_SERVICE_ROLE_KEY, then restart the app.
          </Notice>
        </div>
      )}
    </AuthShell>
  );
}
