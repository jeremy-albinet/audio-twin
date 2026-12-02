import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { isAdminEmail, isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AppUser {
  id: string;
  demo: boolean;
  /** Shown in the header: email for real users, the demo name otherwise. */
  label: string;
}

export const DEMO_COOKIE = "tf_demo_user";
export const DEMO_USERS = ["demo-alex", "demo-sam", "demo-robin"] as const;

/**
 * The signed-in user, verified locally against the project's public signing
 * key (getClaims), so a page render costs no Auth round-trip. Deduped per
 * request: the header and the page share one check.
 *
 * Pass `strict` before writing data: it asks the Auth server, so a deleted or
 * signed-out account can't act on a token that hasn't expired yet.
 */
export async function getUser(options: { strict?: boolean } = {}): Promise<AppUser | null> {
  return options.strict ? getVerifiedUser() : getUserFromClaims();
}

const getUserFromClaims = cache(async (): Promise<AppUser | null> => {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    return { id: claims.sub, demo: false, label: typeof claims.email === "string" && claims.email ? claims.email : "Signed in" };
  }
  return getDemoUser();
});

const getVerifiedUser = cache(async (): Promise<AppUser | null> => {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user ? { id: data.user.id, demo: false, label: data.user.email ?? "Signed in" } : null;
  }
  return getDemoUser();
});

async function getDemoUser(): Promise<AppUser | null> {
  if (!isDemoMode()) return null;
  const id = (await cookies()).get(DEMO_COOKIE)?.value;
  return id && (DEMO_USERS as readonly string[]).includes(id)
    ? { id, demo: true, label: `Demo ${id.charAt(5).toUpperCase()}${id.slice(6)}` }
    : null;
}

/** Use in pages and actions that need a signed-in user. Actions that write pass `strict`. */
export async function requireUser(next: string, options: { strict?: boolean } = {}): Promise<AppUser> {
  const user = await getUser(options);
  if (!user) redirect(`/signin?next=${encodeURIComponent(next)}`);
  return user;
}

/** Whether this user may see the admin page. Demo users can, locally only (demo mode never runs in production). */
export function isAdmin(user: AppUser | null): boolean {
  if (!user) return false;
  return user.demo ? isDemoMode() : isAdminEmail(user.label);
}

/**
 * For the admin page: checks the account with the Auth server, and answers
 * "not found" to everyone else so the page's existence isn't advertised.
 */
export async function requireAdmin(): Promise<AppUser> {
  const user = await requireUser("/admin", { strict: true });
  if (!isAdmin(user)) notFound();
  return user;
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: string | null | undefined, fallback = "/find"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}
