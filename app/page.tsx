import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/guard";
import { loadWorkspace, WorkspaceLoadError } from "@/lib/data/workspace";
import { ConfigError } from "@/lib/supabase/server";
import { OneDeskApp } from "@/components/OneDeskApp";
import { SetupRequired } from "@/components/SetupRequired";
import { AuthShell } from "@/components/auth/AuthShell";
import { AwaitingApproval } from "@/components/auth/AwaitingApproval";

const MIGRATION_STEPS = [
  "Open your Supabase project → SQL Editor.",
  "Run supabase/migrations/20261205000000_production_hardening.sql.",
  "Reload this page.",
];

export default async function HomePage() {
  let session;
  try {
    session = await getSession();
  } catch (err) {
    if (err instanceof ConfigError) {
      return <SetupRequired title="Supabase is not configured" detail={err.message} />;
    }
    throw err;
  }

  if (!session) redirect("/auth/signout?reason=expired");

  if (session.profileError) {
    return (
      <SetupRequired
        title="Database migration required"
        detail={`The workspace database is not ready (${session.profileError}). Apply the latest migration to continue.`}
        steps={MIGRATION_STEPS}
      />
    );
  }

  const me = session.profile;
  if (!me) redirect("/auth/signout?reason=expired");
  if (me.approvalStatus === "rejected") redirect("/auth/signout?reason=rejected");
  if (me.approvalStatus === "pending") {
    return (
      <AuthShell>
        <AwaitingApproval name={me.fullName} email={me.email} />
      </AuthShell>
    );
  }
  if (!me.isActive) redirect("/auth/signout?reason=inactive");
  if (!me.passwordSet) redirect("/set-password");

  let data: Awaited<ReturnType<typeof loadWorkspace>>;
  try {
    data = await loadWorkspace(session.supabase, me);
  } catch (err) {
    if (err instanceof WorkspaceLoadError) {
      return <SetupRequired title="Couldn't load the workspace" detail={err.message} steps={MIGRATION_STEPS} />;
    }
    throw err;
  }
  return <OneDeskApp data={data} />;
}
