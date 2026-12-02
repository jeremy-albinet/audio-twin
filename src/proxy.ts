import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Keeps the Supabase auth session fresh. Does nothing in demo mode. */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();
  // Link preloads stop before reading the session (the Supabase client waits
  // for a real request), so refreshing here would only race the real visit:
  // several refreshes of one token at once, each a call to Supabase Auth.
  if (request.headers.has("next-router-prefetch") || request.headers.has("next-router-segment-prefetch")) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });
  // getClaims refreshes an expired session (writing the new cookies above) and
  // otherwise verifies the JWT locally, so most requests never reach Supabase Auth.
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  // City search (/api) needs no login, and fires on every keystroke.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
