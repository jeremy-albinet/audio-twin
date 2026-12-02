"use client";

import { useState, useTransition } from "react";
import { rematchAction } from "@/app/actions";

/** Runs matching for everyone still searching, e.g. after the matching rules change. */
export function RematchButton() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string | null>(null);

  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold">Re-run matching</span>
        <span className="text-xs text-muted">
          {result ?? "Checks everyone still searching. Normally each person is only checked when they visit."}
        </span>
      </span>
      <button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setResult(null);
            try {
              const { made } = await rematchAction();
              setResult(made === 0 ? "No new matches." : `${made} new ${made === 1 ? "match" : "matches"} made.`);
            } catch {
              setResult("That didn't work. Try again.");
            }
          })
        }
        className="pill pill-secondary min-h-10 text-sm disabled:opacity-50"
      >
        {pending ? "Matching…" : "Run now"}
      </button>
    </div>
  );
}
