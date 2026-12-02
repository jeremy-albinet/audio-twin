"use client";

import { deleteMyDataAction } from "@/app/actions";

export function DeleteDataButton() {
  return (
    <form
      action={deleteMyDataAction}
      onSubmit={(event) => {
        if (!confirm("Delete everything? Your account, twin card, contacts and match are removed for good.")) {
          event.preventDefault();
        }
      }}
    >
      <button className="pill border border-coral text-coral hover:bg-coral/10">Delete all my data</button>
    </form>
  );
}
