import { useId } from "react";

/** Two overlapping rings with a soundwave where they meet. Our own mark, not Spotify's. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="48" y2="48">
          <stop offset="0" stopColor="#FF5A5F" />
          <stop offset="1" stopColor="#B9A6FF" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="48" y1="0" x2="0" y2="48">
          <stop offset="0" stopColor="#5EE6E0" />
          <stop offset="1" stopColor="#D7F57A" />
        </linearGradient>
      </defs>
      <circle cx="18" cy="24" r="13" stroke={`url(#${id}-a)`} strokeWidth="3.5" />
      <circle cx="30" cy="24" r="13" stroke={`url(#${id}-b)`} strokeWidth="3.5" />
      <path d="M20 24v0M22.5 20.5v7M25.5 18.5v11M28 24v0" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
