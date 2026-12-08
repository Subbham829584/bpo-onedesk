"use server";

import { redirect } from "next/navigation";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ConfigError } from "@/lib/supabase/server";
import { enforceRateLimit, getClientIp, RateLimitError } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/guard";
import { z } from "zod";
import { emailSchema, firstError, otpSchema, passwordSchema } from "@/lib/validation";
import { publicEnv } from "@/lib/env";
import { logAudit } from "@/lib/audit";

// OTP policy (enforced here in addition to Supabase Auth's own expiry).
const OTP_TTL_SECONDS = 10 * 60;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;
/** A password reset is only allowed shortly after an OTP verification. */
const RESET_WINDOW_SECONDS = 15 * 60;

export type OtpPurpose = "first_login" | "reset";

export type AuthResult =
  | { ok: true; step?: "password" | "otp"; message?: string; retryAfter?: number }
  | { ok: false; error: string; retryAfter?: number };

const NOT_REGISTERED =
  "This email isn't registered or hasn't been approved yet. If you're new, go back and create an account.";

function setupError(err: unknown): AuthResult {
  if (err instanceof RateLimitError || err instanceof ConfigError) {
    return { ok: false, error: err.message };
  }
  console.error("[auth] unexpected error:", err);
  return { ok: false, error: "Something went wrong on our side. Please try again." };
}

async function findAgent(email: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("agent_profiles")
    .select("id, is_active, password_set, approval_status")
    .eq("email", email)
    .maybeSingle<{ id: string; is_active: boolean; password_set: boolean; approval_status: "pending" | "approved" | "rejected" }>();
  if (error) {
    console.error("[auth] profile lookup failed:", error.message);
    throw new ConfigError(
      "Sign-in is unavailable: the workspace database is not set up. Ask an administrator to run the Supabase migrations."
    );
  }
  return data;
}

async function sendOtp(email: string, purpose: OtpPurpose): Promise<AuthResult> {
  const admin = createAdminClient();
  const { data: wait, error } = await admin.rpc("otp_register_send", {
    p_email: email,
    p_purpose: purpose,
    p_cooldown_seconds: OTP_RESEND_COOLDOWN_SECONDS,
  });
  if (error) {
    console.error("[auth] otp_register_send failed:", error.message);
    throw new ConfigError("Verification is unavailable: the security database is not set up.");
  }
  if (typeof wait === "number" && wait > 0) {
    return {
      ok: true,
      step: "otp",
      message: `A code was sent recently. Check your inbox, or request a new one in ${wait}s.`,
      retryAfter: wait,
    };
  }

  // Supabase Auth generates the code and emails it. shouldCreateUser:false
  // guarantees an OTP can never create an account.
  const { error: otpError } = await admin.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (otpError) {
    await admin.rpc("otp_clear", { p_email: email });
    console.error("[auth] signInWithOtp failed:", otpError.status, otpError.message);
    if (otpError.status === 429) {
      return {
        ok: false,
        error: "The email service is rate-limited right now. Please wait a minute and try again.",
        retryAfter: OTP_RESEND_COOLDOWN_SECONDS,
      };
    }
    return { ok: false, error: "We couldn't send the verification email. Please try again shortly." };
  }

  return {
    ok: true,
    step: "otp",
    message: `We emailed a verification code to ${email}. It expires in 10 minutes.`,
    retryAfter: OTP_RESEND_COOLDOWN_SECONDS,
  };
}

/** Step 1: identify the agent and pick the right path (password vs first-time OTP). */
export async function startLogin(rawEmail: string): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const email = parsed.data;

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`login-start:ip:${ip}`, 30, 15 * 60);
    await enforceRateLimit(`login-start:email:${email}`, 20, 15 * 60);

    const agent = await findAgent(email);
    if (!agent || !agent.is_active) return { ok: false, error: NOT_REGISTERED };
    if (agent.password_set) return { ok: true, step: "password" };

    await enforceRateLimit(`otp-send:email:${email}`, 5, 60 * 60);
    return await sendOtp(email, "first_login");
  } catch (err) {
    return setupError(err);
  }
}

/** Returning agents: email + password. */
export async function signInWithPassword(rawEmail: string, password: string): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (!password) return { ok: false, error: "Enter your password." };
  const email = parsed.data;

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`login-password:ip:${ip}`, 30, 15 * 60);
    await enforceRateLimit(`login-password:email:${email}`, 10, 15 * 60);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      if (error?.code === "user_banned") {
        return { ok: false, error: "This account has been deactivated. Contact your team lead." };
      }
      return { ok: false, error: "Incorrect email or password." };
    }

    const agent = await findAgent(email);
    if (!agent) {
      await supabase.auth.signOut();
      return { ok: false, error: NOT_REGISTERED };
    }
    if (agent.approval_status === "rejected") {
      await supabase.auth.signOut();
      return { ok: false, error: "Your registration was not approved. Contact your team lead." };
    }
    // Pending accounts may sign in: they land on the "awaiting approval" screen
    // and see no workspace data until a Team Lead approves them.
    if (!agent.is_active && agent.approval_status === "approved") {
      await supabase.auth.signOut();
      return { ok: false, error: "This account has been deactivated. Contact your team lead." };
    }
  } catch (err) {
    return setupError(err);
  }

  redirect("/");
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2, { error: "Enter your full name." }).max(120, { error: "Name is too long." }),
  phone: z.string().trim().max(40, { error: "Phone number is too long." }).optional(),
});

/**
 * Self-registration. Creates the account with the user's own password but as
 * PENDING and INACTIVE: Row Level Security gives it no workspace access until a
 * Team Lead approves it. Public sign-ups can stay disabled in Supabase because
 * the account is created server-side with the service role.
 */
export async function registerAccount(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  confirm: string;
}): Promise<AuthResult> {
  const emailParsed = emailSchema.safeParse(input.email);
  if (!emailParsed.success) return { ok: false, error: firstError(emailParsed.error) };
  const detailsParsed = registerSchema.safeParse({ fullName: input.fullName, phone: input.phone || undefined });
  if (!detailsParsed.success) return { ok: false, error: firstError(detailsParsed.error) };
  const pwParsed = passwordSchema.safeParse(input.password);
  if (!pwParsed.success) return { ok: false, error: firstError(pwParsed.error) };
  if (input.password !== input.confirm) return { ok: false, error: "Passwords don't match." };
  const email = emailParsed.data;
  const { fullName, phone } = detailsParsed.data;

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`register:ip:${ip}`, 8, 60 * 60);
    await enforceRateLimit(`register:email:${email}`, 5, 60 * 60);

    const existing = await findAgent(email);
    if (existing) {
      return {
        ok: false,
        error:
          existing.approval_status === "pending"
            ? "This email is already registered and waiting for approval. Sign in to check its status."
            : !existing.password_set
              ? "A team lead already added this email. Use “Invited by your team lead?” on the sign-in screen to verify it and set your password."
              : "An account with this email already exists. Sign in instead.",
      };
    }

    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: pwParsed.data,
      email_confirm: true,
      user_metadata: { full_name: fullName, ...(phone ? { phone } : {}) },
      app_metadata: { role: "cx", onedesk_invited: false },
    });
    if (error || !data.user) {
      if (error?.code === "email_exists") {
        return { ok: false, error: "An account with this email already exists. Sign in instead." };
      }
      if (error?.code === "weak_password") {
        return { ok: false, error: "That password is too weak. Use a longer, less common password." };
      }
      console.error("[auth] createUser failed:", error?.code, error?.message);
      return { ok: false, error: "We couldn't create your account. Please try again." };
    }

    // The auth trigger created the pending profile; record that a password exists.
    const { data: updated, error: profileErr } = await admin
      .from("agent_profiles")
      .update({ password_set: true })
      .eq("id", data.user.id)
      .select("id");
    if (profileErr || !updated?.length) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw new ConfigError("Registration is unavailable: the workspace database is not set up.");
    }
    await logAudit({
      actorId: data.user.id,
      actorName: fullName,
      action: "account.registered",
      targetType: "agent",
      targetId: data.user.id,
      targetLabel: fullName,
      details: { email },
    });
  } catch (err) {
    return setupError(err);
  }

  // Sign the new user straight in; they will see the "awaiting approval" screen.
  const supabase = await createClient();
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: input.password });
  if (signInErr) {
    return { ok: true, step: "password", message: "Account created. Sign in with your email and password." };
  }
  redirect("/");
}

/** Verifies an emailed OTP and establishes the session. */
export async function verifyOtp(rawEmail: string, rawCode: string): Promise<AuthResult> {
  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedEmail.success) return { ok: false, error: firstError(parsedEmail.error) };
  const parsedCode = otpSchema.safeParse(rawCode);
  if (!parsedCode.success) return { ok: false, error: firstError(parsedCode.error) };
  const email = parsedEmail.data;
  let destination = "/";

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`otp-verify:ip:${ip}`, 40, 15 * 60);

    const admin = createAdminClient();
    const [{ data: state, error: stateErr }, { data: purpose }] = await Promise.all([
      admin.rpc("otp_begin_verify", {
        p_email: email,
        p_ttl_seconds: OTP_TTL_SECONDS,
        p_max_attempts: OTP_MAX_ATTEMPTS,
      }),
      admin.rpc("otp_get_purpose", { p_email: email }),
    ]);
    if (stateErr) throw new ConfigError("Verification is unavailable: the security database is not set up.");
    if (state === "missing") return { ok: false, error: "There's no active code for this email. Request a new one." };
    if (state === "expired") return { ok: false, error: "This code has expired. Request a new one." };
    if (state === "locked") return { ok: false, error: "Too many incorrect attempts. Request a new code." };

    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token: parsedCode.data, type: "email" });
    if (error || !data.user) {
      return { ok: false, error: "That code is incorrect or has expired." };
    }
    await admin.rpc("otp_clear", { p_email: email });

    const agent = await findAgent(email);
    if (!agent || !agent.is_active) {
      await supabase.auth.signOut();
      return { ok: false, error: "This account is not active. Contact your team lead." };
    }
    if (purpose === "reset") destination = "/set-password?reason=reset";
    else if (!agent.password_set) destination = "/set-password";
  } catch (err) {
    return setupError(err);
  }

  redirect(destination);
}

/** Resend an OTP (respects cooldown + hourly cap). */
export async function resendOtp(rawEmail: string, purpose: OtpPurpose): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const email = parsed.data;

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`otp-send:ip:${ip}`, 20, 60 * 60);
    const agent = await findAgent(email);
    if (!agent || !agent.is_active) return { ok: false, error: NOT_REGISTERED };
    if (purpose === "first_login" && agent.password_set) return { ok: true, step: "password" };
    await enforceRateLimit(`otp-send:email:${email}`, 5, 60 * 60);
    return await sendOtp(email, purpose);
  } catch (err) {
    return setupError(err);
  }
}

/** Forgot password: email an OTP; after verification the agent sets a new password. */
export async function requestPasswordReset(rawEmail: string): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const email = parsed.data;

  try {
    const ip = await getClientIp();
    await enforceRateLimit(`otp-send:ip:${ip}`, 20, 60 * 60);
    const agent = await findAgent(email);
    if (!agent || !agent.is_active) return { ok: false, error: NOT_REGISTERED };
    await enforceRateLimit(`otp-send:email:${email}`, 5, 60 * 60);
    return await sendOtp(email, "reset");
  } catch (err) {
    return setupError(err);
  }
}

interface AmrEntry {
  method?: string;
  timestamp?: number;
}

/** Create (first login) or reset (after OTP) the password for the signed-in agent. */
export async function setPassword(password: string, confirm: string): Promise<AuthResult> {
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (password !== confirm) return { ok: false, error: "Passwords don't match." };

  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "Your verification session expired. Please sign in again." };
    const profile = session.profile;
    if (!profile || !profile.isActive) {
      return { ok: false, error: "This account is not active. Contact your team lead." };
    }

    // Changing an existing password here requires a fresh OTP verification;
    // otherwise use "Change password" in the profile (needs current password).
    if (profile.passwordSet) {
      const { data: claimsData } = await session.supabase.auth.getClaims();
      const amr = (claimsData?.claims?.amr ?? []) as AmrEntry[];
      const now = Math.floor(Date.now() / 1000);
      const recentOtp = amr.some(
        (m) => m.method === "otp" && typeof m.timestamp === "number" && now - m.timestamp <= RESET_WINDOW_SECONDS
      );
      if (!recentOtp) {
        return {
          ok: false,
          error: "For security, verify your email again before resetting your password (use “Forgot password”).",
        };
      }
    }

    const { error } = await session.supabase.auth.updateUser({ password: parsed.data });
    if (error) {
      if (error.code === "same_password") {
        return { ok: false, error: "Choose a password different from your current one." };
      }
      if (error.code === "weak_password") {
        return { ok: false, error: "That password is too weak. Use a longer, less common password." };
      }
      return { ok: false, error: error.message };
    }

    const admin = createAdminClient();
    const { error: flagErr } = await admin
      .from("agent_profiles")
      .update({ password_set: true })
      .eq("id", session.user.id);
    if (flagErr) throw flagErr;
  } catch (err) {
    return setupError(err);
  }

  redirect("/");
}

/** Change password from the profile page (requires the current password). */
export async function changePassword(current: string, next: string, confirm: string): Promise<AuthResult> {
  const parsed = passwordSchema.safeParse(next);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (next !== confirm) return { ok: false, error: "New passwords don't match." };
  if (!current) return { ok: false, error: "Enter your current password." };

  try {
    const session = await getSession();
    if (!session?.profile?.isActive || !session.user.email) {
      return { ok: false, error: "Your session has expired. Please sign in again." };
    }
    await enforceRateLimit(`change-password:${session.user.id}`, 5, 15 * 60);

    // Verify the current password without touching the browser session.
    const verifier = createSupabaseJsClient(publicEnv.supabaseUrl!, publicEnv.supabaseAnonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: verifyErr } = await verifier.auth.signInWithPassword({
      email: session.user.email,
      password: current,
    });
    if (verifyErr) return { ok: false, error: "Your current password is incorrect." };
    await verifier.auth.signOut({ scope: "local" });

    const { error } = await session.supabase.auth.updateUser({ password: parsed.data });
    if (error) {
      if (error.code === "same_password") return { ok: false, error: "Choose a password different from your current one." };
      return { ok: false, error: error.message };
    }
    await logAudit({
      actorId: session.user.id,
      actorName: session.profile.fullName,
      action: "account.password_changed",
      targetType: "agent",
      targetId: session.user.id,
      targetLabel: session.profile.fullName,
    });
    return { ok: true, message: "Password updated." };
  } catch (err) {
    return setupError(err);
  }
}

export async function signOut(): Promise<void> {
  try {
    const session = await getSession();
    if (session?.profile) {
      await session.supabase.from("agent_profiles").update({ status: "Offline" }).eq("id", session.user.id);
    }
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error("[auth] sign-out error:", err);
  }
  redirect("/login");
}
