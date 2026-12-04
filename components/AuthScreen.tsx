"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Headphones,
  Wrench,
  BookOpen,
  Users,
  Mail,
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  PhoneCall,
  Inbox,
  CheckCircle2,
  Database,
} from "lucide-react";
import { AgentRole } from "@/lib/types";
import { getBrowserSupabase } from "@/lib/supabase";

export interface AuthUser {
  email: string;
  fullName: string;
  role: AgentRole;
  mode: "supabase" | "demo";
}

interface AuthScreenProps {
  supabaseReady: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

const ROLES: Array<{
  id: AgentRole;
  title: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: "cx",
    title: "CX Agent",
    desc: "Calls, Emails & Chat",
    icon: <Headphones className="h-4 w-4 text-indigo-600" />,
  },
  {
    id: "tech",
    title: "Tech Support",
    desc: "Error Codes & Remote",
    icon: <Wrench className="h-4 w-4 text-teal-600" />,
  },
  {
    id: "process",
    title: "Process Assoc.",
    desc: "SOPs & Shift Handover",
    icon: <BookOpen className="h-4 w-4 text-amber-600" />,
  },
  {
    id: "tl",
    title: "Team Leader",
    desc: "SLA & Floor Analytics",
    icon: <Users className="h-4 w-4 text-rose-600" />,
  },
];

export function AuthScreen({ supabaseReady, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AgentRole>("cx");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    const sb = getBrowserSupabase();
    if (sb) {
      try {
        if (mode === "signup") {
          const { data, error: signUpErr } = await sb.auth.signUp({
            email,
            password,
            options: {
              data: { full_name: fullName || email.split("@")[0], role },
            },
          });
          if (signUpErr) throw signUpErr;
          if (data.session) {
            onAuthenticated({
              email,
              fullName: fullName || email.split("@")[0],
              role,
              mode: "supabase",
            });
          } else {
            setInfo(
              "Account created! Please check your email inbox to confirm, or sign in once verified."
            );
          }
        } else {
          const { data, error: signInErr } = await sb.auth.signInWithPassword({
            email,
            password,
          });
          if (signInErr) throw signInErr;
          const meta = data.user?.user_metadata as
            | { full_name?: string; role?: AgentRole }
            | undefined;
          onAuthenticated({
            email: data.user?.email || email,
            fullName: meta?.full_name || email.split("@")[0],
            role: meta?.role || role,
            mode: "supabase",
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Authentication failed.";
        setError(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Local / Demo fallback when Supabase keys are not yet pasted in .env.local
    setTimeout(() => {
      setLoading(false);
      onAuthenticated({
        email: email || "ananya@bpo-onedesk.com",
        fullName: fullName || (email ? email.split("@")[0] : "Ananya"),
        role,
        mode: "demo",
      });
    }, 350);
  };

  const handleInstantDemo = () => {
    onAuthenticated({
      email: "subhamyadav2840@gmail.com",
      fullName: "Subham (Agent)",
      role,
      mode: "demo",
    });
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-slate-950 lg:grid-cols-12">
      {/* Left Creative Showcase */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-8 text-white lg:col-span-6 lg:p-12">
        {/* Decorative Glows */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-600 text-base font-extrabold shadow-lg shadow-indigo-600/30">
              1D
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">BPO OneDesk</div>
              <div className="text-[11px] text-indigo-300">All-in-One Support Workspace</div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-indigo-200 backdrop-blur-sm">
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            {supabaseReady ? "Supabase Postgres Connected" : "Postgres Schema Ready"}
          </span>
        </div>

        <div className="relative z-10 my-10 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            One Screen for CX, Tech Support & Process Teams
          </div>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            Stop switching between 6 tools.{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">
              Run your entire shift here.
            </span>
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-slate-300">
            Omnichannel Email & WhatsApp, Cloud Softphone, Customer 360°, SLA Tickets, SOP Knowledge Base, and Gemini AI Copilot — all persisted in a structured PostgreSQL database.
          </p>

          {/* Floating Interactive Preview Cards */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-indigo-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <PhoneCall className="h-3.5 w-3.5 text-emerald-400" /> Live Softphone
                </span>
                <span className="font-mono text-emerald-300">01:03</span>
              </div>
              <div className="mt-2 text-xs font-bold">Rahul Sharma · VIP</div>
              <div className="text-[11px] text-slate-400">AI Call Summary auto-saved</div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-indigo-200">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Inbox className="h-3.5 w-3.5 text-sky-400" /> Omnichannel
                </span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  94% SLA
                </span>
              </div>
              <div className="mt-2 text-xs font-bold">Email + WhatsApp + @Notes</div>
              <div className="text-[11px] text-slate-400">Gemini AI Reply & Grammar</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Row-Level Security Enabled
          </span>
          <span>·</span>
          <span>Southeast Asia (Singapore)</span>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center bg-slate-50 p-6 lg:col-span-6 lg:p-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60">
          {/* Mode Tabs */}
          <div className="mb-6 grid grid-cols-2 rounded-2xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`rounded-xl py-2.5 transition ${
                mode === "signin"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-xl py-2.5 transition ${
                mode === "signup"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="mb-5">
            <h2 className="text-xl font-extrabold text-slate-900">
              {mode === "signin" ? "Welcome back, Agent" : "Join BPO OneDesk"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {mode === "signin"
                ? "Sign in to access your shift queue, calls, and Customer 360°."
                : "Create your workspace profile and pick your primary BPO role."}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="text-xs font-semibold text-slate-700">Full Name</label>
                <div className="relative mt-1">
                  <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Subham Yadav"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-700">Work Email</label>
              <div className="relative mt-1">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="subhamyadav2840@gmail.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Password</label>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>

            {/* Role Selector */}
            <div>
              <label className="text-xs font-semibold text-slate-700">Select Workspace Role</label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                      role === r.id
                        ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="mt-0.5">{r.icon}</div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">{r.title}</div>
                      <div className="text-[10px] text-slate-500">{r.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading
                ? "Authenticating..."
                : mode === "signin"
                ? "Sign In to Workspace"
                : "Create Account & Launch"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
            <div className="h-px flex-1 bg-slate-200" />
            <span>OR</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleInstantDemo}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Enter Instant Demo Workspace ({ROLES.find((r) => r.id === role)?.title})
          </button>

          {!supabaseReady && (
            <p className="mt-3 text-center text-[11px] text-amber-700">
              Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> &amp;{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
              <code className="font-mono">.env.local</code> to enable live Supabase Auth &amp; Postgres sync.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
