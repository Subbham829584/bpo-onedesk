// Central place for reading configuration. Nothing here falls back to fake
// values: if something is missing, callers get `null`/`false` and must surface
// a clear "not configured" message.

function clean(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  if (/YOUR_|PLACEHOLDER|CHANGE_ME/i.test(v)) return null;
  return v;
}

export const publicEnv = {
  supabaseUrl: clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl?.startsWith("https://") || publicEnv.supabaseUrl?.startsWith("http://"))
    && Boolean(publicEnv.supabaseAnonKey);
}

/** Server-only values. Never import this object into client components. */
export function serverEnv() {
  return {
    serviceRoleKey: clean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    geminiApiKey: clean(process.env.GEMINI_API_KEY),
    geminiModel: clean(process.env.GEMINI_MODEL) ?? "gemini-flash-latest",
    smtpHost: clean(process.env.SMTP_HOST),
    smtpPort: Number(clean(process.env.SMTP_PORT) ?? "465"),
    smtpUser: clean(process.env.SMTP_USER),
    smtpPass: clean(process.env.SMTP_PASS),
    smtpFrom: clean(process.env.SMTP_FROM),
    siteUrl: clean(process.env.NEXT_PUBLIC_SITE_URL),
  };
}

export function isOutboundEmailConfigured(): boolean {
  const e = serverEnv();
  return Boolean(e.smtpHost && e.smtpUser && e.smtpPass);
}

export function isAiConfigured(): boolean {
  return Boolean(serverEnv().geminiApiKey);
}
