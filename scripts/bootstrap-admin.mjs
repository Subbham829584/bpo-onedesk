#!/usr/bin/env node
// Create (or promote) the first Team Lead account.
//
//   node scripts/bootstrap-admin.mjs you@company.com "Your Name"
//
// Requirements:
// - The migrations in supabase/migrations/ have been applied.
// - .env.local contains NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
//
// It is safe to run more than once. If the user already exists it is promoted
// to Team Lead and activated; no password is set here. Afterwards, sign in at
// /login with that email: you get a one-time code by email, then create your
// password. Inside the app, Team Leads invite everyone else from the Team page.

import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env.local");
}

const [, , rawEmail, ...nameParts] = process.argv;
const email = rawEmail?.trim().toLowerCase();
const givenName = nameParts.join(" ").trim();
const fullName = givenName || email?.split("@")[0];

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: node scripts/bootstrap-admin.mjs <email> "<Full Name>"');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (set them in .env.local).");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserId() {
  const { data, error } = await admin.from("agent_profiles").select("id").eq("email", email).maybeSingle();
  if (error) {
    if (/agent_profiles|schema cache|permission/i.test(error.message)) {
      throw new Error(
        "Could not read agent_profiles. Apply supabase/migrations/*.sql in the Supabase SQL Editor first. (" + error.message + ")"
      );
    }
    throw error;
  }
  return data?.id ?? null;
}

try {
  let userId = await findUserId();

  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role: "tl", onedesk_invited: true },
    });
    if (error && error.code !== "email_exists") throw error;
    userId = data?.user?.id ?? (await findUserId());
    if (!userId) throw new Error("User exists in Auth but has no profile. Re-run after applying the migrations.");
    console.log(`Created auth user for ${email}.`);
  }

  const { error: metaError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { role: "tl", onedesk_invited: true },
    ban_duration: "none",
  });
  if (metaError) throw metaError;

  const { error: profileError } = await admin
    .from("agent_profiles")
    .update({
      role: "tl",
      is_active: true,
      approval_status: "approved",
      approved_at: new Date().toISOString(),
      ...(givenName ? { full_name: givenName } : {}),
    })
    .eq("id", userId);
  if (profileError) throw profileError;

  console.log(`${email} is now an active Team Lead.`);
  console.log("Next: set a password with  node scripts/set-password.mjs " + email);
  console.log("Then sign in at /login with that email and password.");
} catch (err) {
  console.error("Bootstrap failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
