/** Supabase is configured when all three keys are present (see .env.example). */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/**
 * Demo mode: no Supabase keys, so data lives in server memory and sign-in is a
 * fake demo user. Never on in production unless explicitly allowed.
 */
export function isDemoMode(): boolean {
  return (
    !isSupabaseConfigured() &&
    (process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_MODE === "1")
  );
}

/** Accounts allowed to open /admin, from ADMIN_EMAILS (comma-separated). */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.trim().toLowerCase());
}
