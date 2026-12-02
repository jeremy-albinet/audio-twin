"use client";

// Form pieces shared by the find flow and Settings.
import { useId, type ReactNode } from "react";
import { FIRST_JOIN_YEAR, MONTHS, WRAPPED_YEAR } from "@/lib/constants";

const YEARS = Array.from({ length: WRAPPED_YEAR - FIRST_JOIN_YEAR + 1 }, (_, i) => WRAPPED_YEAR - i);

/** Gmail search for mail from Spotify. The oldest result is usually the welcome email. */
const GMAIL_SPOTIFY_SEARCH = "https://mail.google.com/mail/u/0/#search/from%3Aspotify.com";

/**
 * Spotify doesn't show the sign-up date anywhere (only its days-long data
 * download has it), but the first email Spotify sent is a quick stand-in.
 */
export function JoinDateTip() {
  return (
    <details className="text-xs text-muted">
      <summary className="w-fit cursor-pointer text-lime underline-offset-2 hover:underline">
        How do I find this?
      </summary>
      <p className="mt-1.5 leading-relaxed">
        Spotify doesn&rsquo;t show it anywhere, but your first email from them is a good guide.{" "}
        <a href={GMAIL_SPOTIFY_SEARCH} target="_blank" rel="noopener noreferrer" className="text-lime underline">
          Search Gmail for Spotify emails
        </a>{" "}
        and go to the last page for the oldest one, usually &ldquo;Welcome to Spotify&rdquo;. In other mail apps,
        search for &ldquo;Spotify&rdquo; and scroll to the oldest. Month and year is all we need.
      </p>
    </details>
  );
}

export function Field({
  label,
  children,
  span,
  hint,
  flag,
}: {
  label: string;
  children: ReactNode;
  span?: boolean;
  hint?: string;
  flag?: "uncertain" | "edited" | null;
}) {
  // The label names the group, so screen readers announce it with the inputs inside.
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className={`flex flex-col gap-1.5 ${span ? "col-span-2" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <span id={labelId} className="label">
          {label}
        </span>
        {flag === "edited" && <span className="text-xs font-semibold text-warn">edited</span>}
        {flag === "uncertain" && <span className="text-xs font-semibold text-warn">double-check</span>}
      </div>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function MonthYear({
  month,
  year,
  onChange,
  className = "",
}: {
  month: string;
  year: string;
  onChange: (month: string, year: string) => void;
  className?: string;
}) {
  return (
    <div className="flex gap-2">
      <select className={`field ${className}`} value={month} onChange={(e) => onChange(e.target.value, year)} aria-label="Month">
        <option value="">Month</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={i + 1}>
            {m.slice(0, 3)}
          </option>
        ))}
      </select>
      <select className={`field ${className}`} value={year} onChange={(e) => onChange(month, e.target.value)} aria-label="Year">
        <option value="">Year</option>
        {YEARS.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-coral/50 bg-coral/10 px-4 py-3 text-sm text-coral">
      {error}
    </p>
  );
}
