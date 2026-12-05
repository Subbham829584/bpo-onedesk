#!/usr/bin/env node
// Set (or reset) an existing user's password without sending any email.
//
//   node scripts/set-password.mjs you@company.com
//
// For emergencies and first-time setup while email delivery isn't configured.
// The password is typed into a hidden prompt, so it never appears in your shell
// history. The user must already exist (run bootstrap-admin.mjs first for a new
// Team Lead). Uses SUPABASE_SERVICE_ROLE_KEY from .env.local; never run it on
// a machine you don't trust.

import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";
import readline from "node:readline";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env.local");
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: node scripts/set-password.mjs <email>");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (set them in .env.local).");
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = rl._writeToOutput;
    rl._writeToOutput = function (s) {
      if (s.includes(question)) write.call(rl, s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

// Same rules the app enforces: 8-72 characters, at least one letter and one number.
function validate(pw) {
  if (pw.length < 8 || pw.length > 72) return "Password must be 8 to 72 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password needs at least one letter and one number.";
  return null;
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

try {
  const { data: profile, error: lookupError } = await admin
    .from("agent_profiles")
    .select("id, is_active")
    .eq("email", email)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!profile) throw new Error(`No registered user with that email. Run bootstrap-admin.mjs first.`);

  const pw = await askHidden("New password: ");
  const problem = validate(pw);
  if (problem) throw new Error(problem);
  const confirm = await askHidden("Repeat password: ");
  if (pw !== confirm) throw new Error("Passwords do not match.");

  const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, { password: pw });
  if (updateError) throw updateError;

  const { error: flagError } = await admin.from("agent_profiles").update({ password_set: true }).eq("id", profile.id);
  if (flagError) throw flagError;

  console.log(`Password set for ${email}.`);
  if (!profile.is_active) console.log("Note: this account is deactivated; a Team Lead must reactivate it before it can sign in.");
  console.log("Open /login, enter the email, and sign in with the password.");
} catch (err) {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
