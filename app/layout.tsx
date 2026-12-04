import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BPO OneDesk — All-in-One CX, Tech Support & Process Workspace",
  description:
    "Unified omnichannel BPO agent desktop for calls, emails, tickets, Customer 360°, SOPs, technical troubleshooting, and AI assistance.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
