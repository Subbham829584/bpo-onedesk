"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass, RefreshCw } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { Button, Notice } from "@/components/ui";

const POLL_MS = 15_000;

/**
 * Shown to people who registered but haven't been approved yet. It re-checks
 * their status every few seconds, so the workspace opens by itself as soon as a
 * Team Lead approves them.
 */
export function AwaitingApproval({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [router]);

  const check = () => {
    setChecking(true);
    router.refresh();
    setTimeout(() => setChecking(false), 1200);
  };

  return (
    <div>
      <div className="mb-5">
        <div className="mb-3 inline-flex rounded-xl bg-amber-50 p-2 text-amber-600">
          <Hourglass className="h-5 w-5" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">Waiting for approval</h2>
        <p className="mt-1 text-sm text-slate-500">
          Thanks, {name.split(" ")[0]}. Your account is created, but a team lead needs to approve it before you can use
          the workspace.
        </p>
      </div>

      <Notice tone="amber" className="mb-4">
        Registered as <span className="font-semibold">{email}</span>. Once you&apos;re approved, this page opens the
        workspace automatically. You can also close it and sign in again later.
      </Notice>

      <div className="space-y-3">
        <Button type="button" size="md" className="w-full" onClick={check} loading={checking} icon={<RefreshCw className="h-4 w-4" />}>
          Check status
        </Button>
        <form action={signOut} className="text-center">
          <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
