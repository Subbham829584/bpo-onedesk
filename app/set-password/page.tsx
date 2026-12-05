import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { getSession } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Set password · BPO OneDesk" };

export default async function SetPasswordPage({ searchParams }: PageProps<"/set-password">) {
  const params = await searchParams;
  const session = await getSession();
  if (!session) redirect("/auth/signout?reason=expired");
  const profile = session.profile;
  if (!profile || !profile.isActive) redirect("/auth/signout?reason=inactive");

  const isReset = params.reason === "reset";
  // Agents who already have a password only land here from the reset flow.
  if (profile.passwordSet && !isReset) redirect("/");

  return (
    <AuthShell>
      <SetPasswordForm email={profile.email} mode={isReset ? "reset" : "create"} />
    </AuthShell>
  );
}
