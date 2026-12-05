"use server";

import { redirect } from "next/navigation";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ConfigError } from "@/lib/supabase/server";
import { enforceRateLimit, getClientIp, RateLimitError } from "@/lib/auth/rate-limit";
import { getSession } from "@/lib/auth/guard";
import { emailSchema, firstError, otpSchema, passwordSchema } from "@/lib/validation";
import { publicEnv } from "@/lib/env";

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
  "This email isn't registered for BPO OneDesk. Ask your team lead to add you to the workspace.";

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
    .select("id, is_active, password_set")
    .eq("email", email)
    .maybeSingle<{ id: string; is_active: boolean; password_set: boolean }>();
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
    if (!agent || !agent.is_active) {
      await supabase.auth.signOut();
      return { ok: false, error: "This account is not active. Contact your team lead." };
    }
  } catch (err) {
    return setupError(err);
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
