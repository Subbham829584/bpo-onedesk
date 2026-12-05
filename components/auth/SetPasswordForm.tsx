"use client";

import React, { useState, useTransition } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { setPassword, signOut } from "@/app/actions/auth";
import { Button, Field, Input, Notice } from "@/components/ui";
import { cn } from "@/lib/format";

const RULES = [
  { test: (p: string) => p.length >= 8, label: "At least 8 characters" },
  { test: (p: string) => /[A-Za-z]/.test(p), label: "Contains a letter" },
  { test: (p: string) => /[0-9]/.test(p), label: "Contains a number" },
];

export function SetPasswordForm({ email, mode }: { email: string; mode: "create" | "reset" }) {
  const [password, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const valid = RULES.every((r) => r.test(password)) && password === confirm;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await setPassword(password, confirm);
      if (res && !res.ok) setError(res.error);
    });
  };

  return (
    <div>
      <div className="mb-5">
        <div className="mb-3 inline-flex rounded-xl bg-emerald-50 p-2 text-emerald-600">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">
          {mode === "reset" ? "Choose a new password" : "Create your password"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Email verified for <span className="font-semibold text-slate-700">{email}</span>.{" "}
          {mode === "reset" ? "Set a new password to finish." : "You'll use this password for future sign-ins."}
        </p>
      </div>

      {error && (
        <Notice tone="rose" className="mb-4">
          {error}
        </Notice>
      )}

      <form onSubmit={submit} className="space-y-4">
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <Field label="New password">
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPw(e.target.value)} required autoFocus />
        </Field>
        <ul className="space-y-1">
          {RULES.map((r) => {
            const ok = r.test(password);
            return (
              <li key={r.label} className={cn("flex items-center gap-1.5 text-xs", ok ? "text-emerald-700" : "text-slate-500")}>
                {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />} {r.label}
              </li>
            );
          })}
        </ul>
        <Field label="Confirm password" error={confirm && confirm !== password ? "Passwords don't match." : null}>
          <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
        <Button type="submit" size="md" className="w-full" loading={pending} disabled={!valid}>
          {mode === "reset" ? "Update password & continue" : "Create password & enter workspace"}
        </Button>
      </form>
      <form action={signOut} className="mt-3 text-center">
        <button type="submit" className="text-xs font-semibold text-slate-500 hover:text-slate-800">
          Cancel and sign out
        </button>
      </form>
    </div>
  );
}
