import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_REASONS = new Set(["inactive", "expired", "signed_out", "rejected"]);

/**
 * Clears the Supabase session cookie. Used by server components (which cannot
 * write cookies) to eject sessions for deactivated accounts.
 */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason") ?? "signed_out";
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error("[signout] failed:", err);
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("reason", ALLOWED_REASONS.has(reason) ? reason : "signed_out");
  return NextResponse.redirect(url);
}
