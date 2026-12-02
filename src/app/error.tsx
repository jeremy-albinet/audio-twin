"use client"; // Error boundaries must be Client Components.

import Link from "next/link";
import { useState } from "react";

/**
 * Shown when a page fails, usually because the database is overloaded. Says so
 * plainly and asks people to wait, rather than hammer reload (which makes it worse).
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const [waiting, setWaiting] = useState(false);

  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-5 py-16 text-center">
      <div className="glow-ring size-20 text-3xl" aria-hidden>
        🎧
      </div>
      <h1 className="display text-2xl">We&rsquo;re very busy right now</h1>
      <p className="text-sm leading-relaxed text-white/70">
        Lots of people are looking for their twin at once and our database can&rsquo;t keep up. Your card and matches
        are safe. Please wait a minute, then try again.
      </p>
      <button
        disabled={waiting}
        onClick={() => {
          // A short pause, so a frustrated tap doesn't add to the queue straight away.
          setWaiting(true);
          setTimeout(() => {
            setWaiting(false);
            retry();
          }, 3000);
        }}
        className="pill pill-primary min-w-48 disabled:opacity-50"
      >
        {waiting ? "Trying again…" : "Try again"}
      </button>
      <Link href="/" className="pill pill-ghost text-sm">
        Back to the home page
      </Link>
    </section>
  );
}
