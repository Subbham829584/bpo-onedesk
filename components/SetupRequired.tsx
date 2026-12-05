import React from "react";
import { DatabaseZap } from "lucide-react";

/** Full-page explanation shown when server configuration is incomplete. */
export function SetupRequired({ title, detail, steps }: { title: string; detail: string; steps?: string[] }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <div className="mb-4 inline-flex rounded-xl bg-amber-50 p-2.5 text-amber-600">
          <DatabaseZap className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{detail}</p>
        {steps && steps.length > 0 && (
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        )}
        <p className="mt-6 text-xs text-slate-400">See README.md → “Setup” for full instructions.</p>
      </div>
    </div>
  );
}
