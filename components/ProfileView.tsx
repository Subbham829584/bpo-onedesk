"use client";

import React, { useState, useTransition } from "react";
import { Check, KeyRound, LogOut, RotateCcw, Save, ShieldCheck, UserCircle2, X } from "lucide-react";
import { changePassword, signOut } from "@/app/actions/auth";
import { updateMyProfile } from "@/app/actions/profile";
import { ROLE_LABELS, type AgentProfile, type AgentStatus } from "@/lib/types";
import { cn, formatDate, formatRelative } from "@/lib/format";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Textarea } from "./ui";
import { useWorkspace } from "./workspace-context";

const PASSWORD_RULES = [
  { test: (p: string) => p.length >= 8, label: "At least 8 characters" },
  { test: (p: string) => p.length <= 72, label: "At most 72 characters" },
  { test: (p: string) => /[A-Za-z]/.test(p), label: "Contains a letter" },
  { test: (p: string) => /[0-9]/.test(p), label: "Contains a number" },
];

const STATUS_TONE: Record<AgentStatus, "emerald" | "indigo" | "amber" | "rose" | "slate"> = {
  Online: "emerald",
  "On Call": "indigo",
  Break: "amber",
  Busy: "rose",
  Offline: "slate",
};

interface ProfileDraft {
  fullName: string;
  phone: string;
  location: string;
  shift: string;
  skills: string;
  bio: string;
}

function draftOf(me: AgentProfile): ProfileDraft {
  return {
    fullName: me.fullName,
    phone: me.phone ?? "",
    location: me.location ?? "",
    shift: me.shift ?? "",
    skills: me.skills ?? "",
    bio: me.bio ?? "",
  };
}

function ProfileForm({ me }: { me: AgentProfile }) {
  const ws = useWorkspace();
  const saved = draftOf(me);
  const [draft, setDraft] = useState<ProfileDraft>(saved);
  const [saving, setSaving] = useState(false);
  const dirty = (Object.keys(saved) as Array<keyof ProfileDraft>).some((k) => draft[k].trim() !== saved[k]);
  const nameError = draft.fullName.trim().length < 2 ? "Name must be at least 2 characters." : null;

  const set = (k: keyof ProfileDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameError || !dirty) return;
    setSaving(true);
    await ws.run(
      () =>
        updateMyProfile({
          fullName: draft.fullName.trim(),
          phone: draft.phone.trim(),
          location: draft.location.trim(),
          shift: draft.shift.trim(),
          skills: draft.skills.trim(),
          bio: draft.bio.trim(),
        }),
      { success: "Profile saved." }
    );
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4 p-5" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" required error={nameError}>
          <Input value={draft.fullName} maxLength={120} autoComplete="name" onChange={set("fullName")} />
        </Field>
        <Field label="Phone">
          <Input value={draft.phone} maxLength={40} type="tel" autoComplete="tel" onChange={set("phone")} />
        </Field>
        <Field label="Location">
          <Input value={draft.location} maxLength={160} onChange={set("location")} placeholder="City, site or remote" />
        </Field>
        <Field label="Shift">
          <Input value={draft.shift} maxLength={120} onChange={set("shift")} placeholder="e.g. 09:00–18:00 IST" />
        </Field>
      </div>
      <Field label="Skills" hint="Comma-separated, e.g. Billing, Hindi, Router setup">
        <Input value={draft.skills} maxLength={500} onChange={set("skills")} />
      </Field>
      <Field label="About">
        <Textarea value={draft.bio} maxLength={2000} rows={3} onChange={set("bio")} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={!dirty || saving} onClick={() => setDraft(saved)}>
          Discard
        </Button>
        <Button type="submit" icon={<Save className="h-3.5 w-3.5" />} loading={saving} disabled={!dirty || !!nameError}>
          Save profile
        </Button>
      </div>
    </form>
  );
}

function ChangePasswordCard({ email }: { email: string }) {
  const ws = useWorkspace();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rulesOk = PASSWORD_RULES.every((r) => r.test(next));
  const valid = current.length > 0 && rulesOk && next === confirm;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await changePassword(current, next, confirm);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setCurrent("");
        setNext("");
        setConfirm("");
        ws.toast.success(res.message ?? "Password updated.");
      } catch {
        setError("Network error — your password was not changed. Check your connection and retry.");
      }
    });
  };

  return (
    <Card>
      <CardHeader title="Change password" subtitle="You'll stay signed in on this device." icon={<KeyRound className="h-4 w-4" />} />
      <form onSubmit={submit} className="space-y-3 p-5" noValidate>
        {error && <Notice tone="rose">{error}</Notice>}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <Field label="Current password" required>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="New password" required>
          <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        {next && (
          <ul className="space-y-1">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(next);
              return (
                <li key={r.label} className={cn("flex items-center gap-1.5 text-xs", ok ? "text-emerald-700" : "text-slate-500")}>
                  {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />} {r.label}
                </li>
              );
            })}
          </ul>
        )}
        <Field label="Confirm new password" required error={confirm && confirm !== next ? "Passwords don't match." : null}>
          <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <Button type="submit" loading={pending} disabled={!valid} className="w-full" size="md">
          Update password
        </Button>
        <p className="text-[11px] text-slate-500">
          Forgot your current password? Sign out and choose &ldquo;Forgot password&rdquo; on the sign-in page to reset it with an
          email code.
        </p>
      </form>
    </Card>
  );
}

export function ProfileView() {
  const { me, now } = useWorkspace();

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="My profile" subtitle="Your contact details and sign-in security." />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-5 py-5">
              <Avatar name={me.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-bold text-slate-900">{me.fullName}</h2>
                <p className="truncate text-sm text-slate-500">{me.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone={me.role === "tl" ? "indigo" : "slate"}>{ROLE_LABELS[me.role]}</Badge>
                  <Badge tone={STATUS_TONE[me.status] ?? "slate"}>{me.status}</Badge>
                </div>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">Email</dt>
                <dd className="mt-0.5 truncate font-medium text-slate-800">{me.email}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Role</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{ROLE_LABELS[me.role]}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Employee ID</dt>
                <dd className="mt-0.5 font-mono font-medium text-slate-800">{me.employeeId || "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Department</dt>
                <dd className="mt-0.5 font-medium text-slate-800">{me.department || "—"}</dd>
              </div>
            </dl>
            <p className="px-5 pb-4 text-[11px] text-slate-500">
              Email, role, employee ID and department are managed by your Team Leader.
            </p>
          </Card>

          <Card>
            <CardHeader title="Personal details" subtitle="Visible to your teammates." icon={<UserCircle2 className="h-4 w-4" />} />
            <ProfileForm key={`${me.id}|${me.fullName}|${me.phone}|${me.location}|${me.shift}|${me.skills}|${me.bio}`} me={me} />
          </Card>
        </div>

        <div className="space-y-5">
          <ChangePasswordCard email={me.email} />

          <Card>
            <CardHeader title="Account" icon={<ShieldCheck className="h-4 w-4" />} />
            <dl className="space-y-2.5 px-5 py-4 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Member since</dt>
                <dd className="font-medium text-slate-800">{formatDate(me.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Current status</dt>
                <dd>
                  <Badge tone={STATUS_TONE[me.status] ?? "slate"}>{me.status}</Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Last activity</dt>
                <dd className="font-medium text-slate-800">{formatRelative(me.lastSeenAt, now)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Sign-in</dt>
                <dd className="font-medium text-slate-800">Email + password</dd>
              </div>
            </dl>
            <form action={signOut} className="border-t border-slate-100 px-5 py-3">
              <Button type="submit" variant="secondary" className="w-full" icon={<LogOut className="h-3.5 w-3.5" />}>
                Sign out
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
