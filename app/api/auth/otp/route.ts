import crypto from "crypto";
import nodemailer from "nodemailer";
import { NextRequest, NextResponse } from "next/server";

const otpStore = new Map<
  string,
  { code: string; expiresAt: number; fullName?: string; role?: string; attempts: number }
>();

async function sendOtpEmail(toEmail: string, code: string, fullName?: string) {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass || user.includes("YOUR_GMAIL") || pass.includes("YOUR_APP_PASSWORD")) {
    return { ok: false as const, reason: "missing_smtp" };
  }

  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: `"BPO OneDesk Security" <${user}>`,
    to: toEmail,
    subject: `${code} is your BPO OneDesk verification code`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
        <h2 style="color: #1e1b4b; margin-top: 0;">BPO OneDesk Verification</h2>
        <p style="color: #475569; font-size: 14px;">Hi ${fullName || "Agent"},</p>
        <p style="color: #475569; font-size: 14px;">Use the 6-digit verification code below to verify your email address and access your BPO OneDesk workspace:</p>
        <div style="background: #eef2ff; color: #312e81; font-size: 28px; font-weight: bold; letter-spacing: 8px; text-align: center; padding: 16px; border-radius: 12px; margin: 20px 0;">
          ${code}
        </div>
        <p style="color: #64748b; font-size: 12px;">This code expires in 10 minutes. Never share this code with anyone.</p>
      </div>
    `,
  });

  return { ok: true as const };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action: "send" | "verify";
      email: string;
      code?: string;
      fullName?: string;
      role?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email address is required." }, { status: 400 });
    }

    if (body.action === "send") {
      const code = String(crypto.randomInt(100000, 999999));
      const mailResult = await sendOtpEmail(email, code, body.fullName);

      if (!mailResult.ok) {
        return NextResponse.json(
          {
            error:
              "Real email delivery is not configured yet. Add your Supabase URL/Anon Key OR Gmail SMTP (SMTP_USER & SMTP_PASS) in .env.local so OTPs are sent directly to your email inbox.",
          },
          { status: 503 }
        );
      }

      otpStore.set(email, {
        code,
        expiresAt: Date.now() + 10 * 60 * 1000,
        fullName: body.fullName,
        role: body.role,
        attempts: 0,
      });

      // NEVER return the OTP code in the response
      return NextResponse.json({
        sent: true,
        message: `A 6-digit verification code has been sent to ${email}. Please check your inbox.`,
      });
    }

    if (body.action === "verify") {
      const record = otpStore.get(email);
      if (!record) {
        return NextResponse.json(
          { error: "No active OTP found. Please request a new verification code." },
          { status: 400 }
        );
      }
      if (Date.now() > record.expiresAt) {
        otpStore.delete(email);
        return NextResponse.json(
          { error: "OTP expired. Please request a new code." },
          { status: 400 }
        );
      }
      if (record.attempts >= 5) {
        otpStore.delete(email);
        return NextResponse.json(
          { error: "Too many incorrect attempts. Please request a new code." },
          { status: 429 }
        );
      }
      if (record.code !== (body.code || "").trim()) {
        record.attempts += 1;
        return NextResponse.json(
          { error: "Invalid 6-digit OTP code. Please check your email inbox." },
          { status: 400 }
        );
      }

      otpStore.delete(email);
      return NextResponse.json({
        verified: true,
        email,
        fullName: record.fullName || email.split("@")[0],
        role: record.role || "cx",
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("OTP email error:", err);
    return NextResponse.json(
      { error: "Failed to send verification email. Check your SMTP credentials in .env.local." },
      { status: 500 }
    );
  }
}
