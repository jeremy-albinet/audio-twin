import type { ReactNode } from "react";

export function Prose({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-5 py-10 text-[0.95rem] leading-relaxed text-white/80 [&_h2]:display [&_h2]:pt-4 [&_h2]:text-xl [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-white">
      <header className="flex flex-col gap-2">
        <h1 className="display text-4xl text-white">{title}</h1>
        <p className="text-sm text-muted">Last updated {updated}</p>
      </header>
      {children}
    </article>
  );
}
