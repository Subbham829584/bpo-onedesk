import "server-only";
import nodemailer from "nodemailer";
import { isOutboundEmailConfigured, serverEnv } from "@/lib/env";

export type MailResult = "sent" | "failed" | "not_configured";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Sends a customer-facing email through the configured SMTP account.
 * Returns "not_configured" (never pretends to send) when SMTP is absent.
 */
export async function sendCustomerEmail(opts: {
  to: string;
  subject: string;
  body: string;
  agentName: string;
}): Promise<MailResult> {
  if (!isOutboundEmailConfigured()) return "not_configured";
  const env = serverEnv();
  try {
    const transporter = nodemailer.createTransport({
      host: env.smtpHost!,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser!, pass: env.smtpPass! },
    });
    await transporter.sendMail({
      from: env.smtpFrom ?? env.smtpUser!,
      to: opts.to,
      subject: opts.subject,
      text: opts.body,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#0f172a">${escapeHtml(
        opts.body
      ).replace(/\n/g, "<br/>")}<br/><br/>— ${escapeHtml(opts.agentName)}</div>`,
    });
    return "sent";
  } catch (err) {
    console.error("[mailer] send failed:", err);
    return "failed";
  }
}
