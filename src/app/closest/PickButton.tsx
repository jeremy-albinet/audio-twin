"use client";

import { useState, useTransition } from "react";
import { pickClosestAction, unpickClosestAction } from "@/app/actions";

/** "Match" on a closest user, or "Requested" with an undo once picked. */
export function PickButton({ personId, picked, label = "Match" }: { personId: string; picked: boolean; label?: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(action: "pick" | "unpick") {
    setError(null);
    const formData = new FormData();
    formData.set("personId", personId);
    startTransition(async () => {
      if (action === "unpick") {
        await unpickClosestAction(formData);
        return;
      }
      const result = await pickClosestAction(formData);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {picked ? (
        <div className="flex items-center gap-1">
          <span className="text-sm font-semibold text-lime">Requested ✓</span>
          <button
            onClick={() => submit("unpick")}
            disabled={pending}
            className="pill pill-ghost min-h-9 px-2 text-xs underline disabled:opacity-50"
          >
            Undo
          </button>
        </div>
      ) : (
        <button
          onClick={() => submit("pick")}
          disabled={pending}
          className="pill pill-primary min-h-10 px-5 text-sm disabled:opacity-50"
        >
          {pending ? "…" : label}
        </button>
      )}
      {error && (
        <span role="alert" className="max-w-48 text-right text-xs text-coral">
          {error}
        </span>
      )}
    </div>
  );
}
