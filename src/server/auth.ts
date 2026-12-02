import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AppUser {
  id: string;
  demo: boolean;
  /** Shown in the header: email for real users, the demo name otherwise. */
  label: string;
}

export const DEMO_COOKIE = "tf_demo_user";
export const DEMO_USERS = ["demo-alex", "demo-sam", "demo-robin"] as const;

export async function getUser(): Promise<AppUser | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user ? { id: data.user.id, demo: false, label: data.user.email ?? "Signed in" } : null;
  }
  if (isDemoMode()) {
    const id = (await cookies()).get(DEMO_COOKIE)?.value;
    return id && (DEMO_USERS as readonly string[]).includes(id)
      ? { id, demo: true, label: `Demo ${id.charAt(5).toUpperCase()}${id.slice(6)}` }
      : null;
  }
  return null;
}

/** Use in pages and actions that need a signed-in user. */
export async function requireUser(next: string): Promise<AppUser> {
  const user = await getUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(next)}`);
  return user;
}

/** Only allow same-site relative redirects after sign-in. */
export function safeNext(next: string | null | undefined, fallback = "/find"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}
