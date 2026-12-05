"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, KeyRound, Lock, Mail, MailCheck, UserPlus } from "lucide-react";
import {
  registerAccount,
  requestPasswordReset,
  resendOtp,
  signInWithPassword,
  startLogin,
  verifyOtp,
  type AuthResult,
  type OtpPurpose,
} from "@/app/actions/auth";
import { Button, Field, Input, Notice } from "@/components/ui";

type Step = "signin" | "register" | "email" | "password" | "otp" | "forgot";

const PASSWORD_HINT = "At least 8 characters, with a letter and a number.";

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft] as const;
}

export function LoginFlow({ notice }: { notice?: string | null }) {
  const [step, setStep] = useState<Step>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [purpose, setPurpose] = useState<OtpPurpose>("first_login");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(notice ?? null);
  const [pending, startTransition] = useTransition();
  const [cooldown, setCooldown] = useCountdown();
  const focusRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => focusRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [step]);

  const handle = (res: AuthResult | undefined, onOk?: (r: Extract<AuthResult, { ok: true }>) => void) => {
    // A successful verify/sign-in redirects; `res` may then be undefined.
    if (!res) return;
    if (!res.ok) {
      setError(res.error);
      if (res.retryAfter) setCooldown(res.retryAfter);
      return;
    }
    setError(null);
    if (res.message) setInfo(res.message);
    if (res.retryAfter) setCooldown(res.retryAfter);
    onOk?.(res);
  };

  const goToOtp = (p: OtpPurpose) => {
    setPurpose(p);
    setCode("");
    setStep("otp");
  };

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    startTransition(async () => {
      handle(await startLogin(email), (r) => {
        if (r.step === "password") setStep("password");
        else if (r.step === "otp") goToOtp("first_login");
      });
    });
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      handle(await signInWithPassword(email, password));
    });
  };

  const submitRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    startTransition(async () => {
      handle(await registerAccount({ fullName, email, phone, password, confirm }), () => {
        // Account created but auto sign-in didn't complete: ask them to sign in.
        setConfirm("");
        setStep("signin");
      });
    });
  };

  const switchTo = (next: Step) => {
    setError(null);
    setInfo(null);
    setPassword("");
    setConfirm("");
    setCode("");
    setStep(next);
  };

  const submitOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      handle(await verifyOtp(email, code));
    });
  };

  const submitForgot = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    startTransition(async () => {
      handle(await requestPasswordReset(email), () => goToOtp("reset"));
    });
  };

  const resend = () => {
    setError(null);
    startTransition(async () => {
      handle(await resendOtp(email, purpose), (r) => {
        if (r.step === "password") setStep("password");
      });
    });
  };

  const back = () => {
    setError(null);
    setInfo(null);
    setPassword("");
    setCode("");
    setStep("email");
  };

  const header = {
    signin: { title: "Sign in to BPO OneDesk", sub: "Use the email and password you registered with." },
    register: {
      title: "Create your account",
      sub: "Register with your work email. A team lead approves new accounts before you can use the workspace.",
    },
    email: { title: "Activate your invited account", sub: "Enter the work email your team lead added. We'll email you a verification code." },
    password: { title: "Welcome back", sub: "Enter your password to continue." },
    otp: {
      title: purpose === "reset" ? "Reset your password" : "Verify your email",
      sub:
        purpose === "reset"
          ? "Enter the code we emailed you. You'll then choose a new password."
          : "First time here? Enter the code we emailed you, then create your password.",
    },
    forgot: { title: "Forgot your password?", sub: "We'll email you a verification code to reset it." },
  }[step];

  return (
    <div>
      <div className="mb-5">
        <div className="mb-3 inline-flex rounded-xl bg-indigo-50 p-2 text-indigo-600">
          {step === "otp" ? (
            <MailCheck className="h-5 w-5" />
          ) : step === "password" || step === "signin" ? (
            <Lock className="h-5 w-5" />
          ) : step === "register" ? (
            <UserPlus className="h-5 w-5" />
          ) : (
            <KeyRound className="h-5 w-5" />
          )}
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">{header.title}</h2>
        <p className="mt-1 text-sm text-slate-500">{header.sub}</p>
      </div>

      {error && (
        <Notice tone="rose" className="mb-4">
          {error}
        </Notice>
      )}
      {!error && info && (
        <Notice tone="indigo" className="mb-4">
          {info}
        </Notice>
      )}

      {step !== "email" && step !== "forgot" && step !== "signin" && step !== "register" && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2 text-slate-700">
            <Mail className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">{email}</span>
          </span>
          <button type="button" onClick={back} className="text-xs font-semibold text-indigo-600 hover:underline">
            Change
          </button>
        </div>
      )}

      {step === "signin" && (
        <form onSubmit={submitPassword} className="space-y-4">
          <Field label="Work email">
            <Input
              ref={focusRef}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="md" className="w-full" loading={pending} icon={<ArrowRight className="h-4 w-4" />}>
            Sign in
          </Button>
          <div className="flex items-center justify-between text-xs font-semibold">
            <button type="button" onClick={() => switchTo("forgot")} className="text-indigo-600 hover:underline">
              Forgot password?
            </button>
            <button type="button" onClick={() => switchTo("register")} className="text-indigo-600 hover:underline">
              New here? Create an account
            </button>
          </div>
          <button
            type="button"
            onClick={() => switchTo("email")}
            className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Invited by your team lead? Activate your account
          </button>
        </form>
      )}

      {step === "register" && (
        <form onSubmit={submitRegister} className="space-y-3.5">
          <Field label="Full name" required>
            <Input
              ref={focusRef}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={120}
              required
            />
          </Field>
          <Field label="Work email" required>
            <Input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </Field>
          <Field label="Phone" hint="Optional. Helps your team lead identify you.">
            <Input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
          </Field>
          <Field label="Create password" hint={PASSWORD_HINT} required>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Field
            label="Confirm password"
            required
            error={confirm && confirm !== password ? "Passwords don't match." : null}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
          </Field>
          <Button
            type="submit"
            size="md"
            className="w-full"
            loading={pending}
            disabled={!fullName.trim() || !email || password.length < 8 || password !== confirm}
          >
            Create account
          </Button>
          <button
            type="button"
            onClick={() => switchTo("signin")}
            className="flex w-full items-center justify-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Already registered? Sign in
          </button>
        </form>
      )}

      {step === "email" && (
        <form onSubmit={submitEmail} className="space-y-4">
          <Field label="Work email">
            <Input
              ref={focusRef}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
            />
          </Field>
          <Button type="submit" size="md" className="w-full" loading={pending} icon={<ArrowRight className="h-4 w-4" />}>
            Continue
          </Button>
          <button
            type="button"
            onClick={() => switchTo("signin")}
            className="flex w-full items-center justify-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </button>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={submitPassword} className="space-y-4">
          <Field label="Password">
            <Input
              ref={focusRef}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="md" className="w-full" loading={pending}>
            Sign in
          </Button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfo(null);
              setStep("forgot");
            }}
            className="w-full text-center text-xs font-semibold text-indigo-600 hover:underline"
          >
            Forgot password?
          </button>
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={submitOtp} className="space-y-4">
          <Field label="Verification code" hint="Codes expire after 10 minutes. 5 attempts per code.">
            <Input
              ref={focusRef}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="Enter code"
              className="h-12 text-center font-mono text-xl tracking-[0.4em]"
              required
            />
          </Field>
          <Button type="submit" size="md" className="w-full" loading={pending} disabled={code.length < 6}>
            Verify code
          </Button>
          <div className="text-center text-xs text-slate-500">
            Didn&apos;t get it? Check spam, or{" "}
            <button
              type="button"
              onClick={resend}
              disabled={pending || cooldown > 0}
              className="font-semibold text-indigo-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
            >
              {cooldown > 0 ? `resend in ${cooldown}s` : "resend code"}
            </button>
          </div>
        </form>
      )}

      {step === "forgot" && (
        <form onSubmit={submitForgot} className="space-y-4">
          <Field label="Work email">
            <Input
              ref={focusRef}
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="md" className="w-full" loading={pending}>
            Email me a code
          </Button>
          <button type="button" onClick={() => switchTo("signin")} className="flex w-full items-center justify-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </button>
        </form>
      )}
    </div>
  );
}
