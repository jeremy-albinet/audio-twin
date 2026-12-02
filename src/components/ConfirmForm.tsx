"use client";

import type { ReactNode } from "react";

/** A form that asks "are you sure?" first, for actions that can't be taken back. */
export function ConfirmForm({
  action,
  message,
  className,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  message: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form action={action} className={className} onSubmit={(e) => !confirm(message) && e.preventDefault()}>
      {children}
    </form>
  );
}
