import React from "react";
import { BookOpen, Inbox, LineChart, PhoneCall, ShieldCheck, Ticket } from "lucide-react";

const FEATURES = [
  { icon: Inbox, title: "Omnichannel inbox", text: "Email, WhatsApp, chat and voice threads with internal notes." },
  { icon: PhoneCall, title: "Call logging", text: "Timed calls, dispositions and AI summaries in Customer 360°." },
  { icon: Ticket, title: "Tickets & live SLA", text: "Priority-based SLA timers, escalations and a full audit trail." },
  { icon: BookOpen, title: "SOPs & knowledge", text: "Team-curated SOPs, error codes and an AI knowledge assistant." },
  { icon: LineChart, title: "Real performance data", text: "AHT, resolution rate and QA computed from actual activity." },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-slate-950 lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-base font-extrabold shadow-lg shadow-indigo-900/40">
            1D
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight">BPO OneDesk</div>
            <div className="text-[11px] text-indigo-300">Unified agent workspace</div>
          </div>
        </div>

        <div className="relative z-10 my-10 max-w-md space-y-6">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
            Run your whole shift from{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-sky-300 to-emerald-300 bg-clip-text text-transparent">one desk.</span>
          </h1>
          <ul className="space-y-3.5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <div className="mt-0.5 rounded-lg bg-white/10 p-1.5">
                  <Icon className="h-4 w-4 text-indigo-200" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{title}</div>
                  <div className="text-xs text-slate-400">{text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          Invite-only access · Email verification · Role-based permissions
        </div>
      </div>

      <div className="flex items-center justify-center bg-slate-50 p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-extrabold text-white">
              1D
            </div>
            <div className="text-base font-bold text-slate-900">BPO OneDesk</div>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60">{children}</div>
        </div>
      </div>
    </div>
  );
}
