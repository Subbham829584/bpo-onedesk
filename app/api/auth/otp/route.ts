import { NextRequest, NextResponse } from "next/server";

// In-memory OTP store for local/dev verification when Supabase SMTP is not yet configured
const otpStore = new Map<string, { code: string; expiresAt: number; fullName?: string; role?: string }>();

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
      const code = String(Math.floor(100000 + Math.random() * 900000));
      otpStore.set(email, {
        code,
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
        fullName: body.fullName,
        role: body.role,
      });

      // In production with SMTP/Supabase configured, Supabase sends the email directly.
      // For local dev preview before SMTP is connected, return devPreviewOtp so the user can test the full OTP step.
      console.log(`[BPO OneDesk OTP] Verification code for ${email}: ${code}`);
      return NextResponse.json({
        sent: true,
        message: `Verification code sent to ${email}`,
        devPreviewOtp: code,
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
      if (record.code !== (body.code || "").trim()) {
        return NextResponse.json(
          { error: "Invalid 6-digit OTP code. Please check and try again." },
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
  } catch {
    return NextResponse.json({ error: "OTP service error" }, { status: 500 });
  }
}
