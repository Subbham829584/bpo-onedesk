import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
        <h1 className="text-lg font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">This page doesn&apos;t exist.</p>
        <Link href="/" className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          Go to workspace
        </Link>
      </div>
    </div>
  );
}
