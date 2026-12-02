import Link from "next/link";
import { Suspense } from "react";
import { APP_NAME } from "@/lib/constants";
import { isDemoMode } from "@/lib/env";
import { getUser, isAdmin } from "@/server/auth";
import { LogoMark } from "./Logo";

export function Header() {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 py-4 sm:px-5">
      <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={`${APP_NAME} home`}>
        <LogoMark size={34} />
        {/* Version sits under the name so the header fits a 320px-wide phone. */}
        <span className="flex flex-col">
          <span className="display text-base leading-tight max-[359px]:hidden sm:text-lg">{APP_NAME}</span>
          <span className="font-mono text-[10px] leading-none text-muted" title={process.env.APP_COMMIT || undefined}>
            v{process.env.APP_VERSION}
          </span>
        </span>
      </Link>
      <Suspense fallback={<span className="h-9 w-20" />}>
        <UserNav />
      </Suspense>
    </header>
  );
}

async function UserNav() {
  const user = await getUser();
  if (!user) {
    return (
      <Link href="/signin" className="pill pill-secondary min-h-9 px-4 text-sm">
        Sign in
      </Link>
    );
  }
  return (
    <nav className="flex items-center whitespace-nowrap text-sm">
      <Link href="/status" className="pill pill-ghost min-h-9 px-2.5 sm:px-3">
        My twin
      </Link>
      {isAdmin(user) && (
        <Link href="/admin" className="pill pill-ghost min-h-9 px-2.5 sm:px-3">
          Admin
        </Link>
      )}
      <Link href="/settings" className="pill pill-ghost min-h-9 px-2.5 sm:px-3" title={user.label}>
        Settings
      </Link>
    </nav>
  );
}

export function DemoBanner() {
  if (!isDemoMode()) return null;
  return (
    <div className="relative z-20 bg-warn px-4 py-1.5 text-center text-xs font-semibold text-ink">
      Demo mode: data lives in memory and resets when the server restarts. Add Supabase keys to go live.
    </div>
  );
}

export function Footer() {
  return (
    <footer className="relative z-20 mx-auto w-full max-w-5xl px-5 pb-8 pt-12 text-xs text-muted">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <p>
          {APP_NAME} is a fan project. Not affiliated with or endorsed by Spotify. Spotify and Wrapped are
          trademarks of Spotify AB. City data from{" "}
          <a href="https://www.geonames.org/" className="underline hover:text-white" rel="noreferrer" target="_blank">
            GeoNames
          </a>{" "}
          (CC BY 4.0).
        </p>
        <div className="flex gap-2">
          <Link href="/privacy" className="inline-flex min-h-10 items-center px-1 hover:text-white">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-10 items-center px-1 hover:text-white">
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
