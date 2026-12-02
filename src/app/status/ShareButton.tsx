"use client";

import { useState } from "react";
import { APP_NAME } from "@/lib/constants";

export function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.origin;
    const text = `Wrapped gave me an audio twin. I'm looking for them on ${APP_NAME} 🎧`;
    if (navigator.share) {
      try {
        await navigator.share({ title: APP_NAME, text, url });
        return;
      } catch {
        // Cancelled: fall through to copying.
      }
    }
    await navigator.clipboard.writeText(`${text} ${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button onClick={share} className="pill pill-secondary">
      {copied ? "Link copied ✓" : "Share “Looking for my audio twin”"}
    </button>
  );
}
