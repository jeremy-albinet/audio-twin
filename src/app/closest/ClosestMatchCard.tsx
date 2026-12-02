"use client";

import { useState } from "react";
import { endClosestMatchAction, reportClosestMatchAction } from "@/app/actions";
import { NotTwinTag } from "@/components/NotTwinTag";
import { signLabel } from "@/lib/text";
import type { ClosestMatchView } from "@/server/closest";

/** Someone I picked who picked me back: their contacts, a match code and a first message. */
export function ClosestMatchCard({ match }: { match: ClosestMatchView }) {
  const [copied, setCopied] = useState<string | null>(null);
  const { person } = match;

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <li className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold">You both picked each other</span>
          <NotTwinTag />
        </div>
        <span className="text-sm text-white/60">{person.closeness}% close</span>
      </div>
      <p className="text-sm text-white/70">
        {person.age} · {signLabel(person.sign)} · {person.distance}. Not your audio twin, but the closest match to your card.
      </p>

      <ul className="flex flex-col gap-2">
        {match.contacts.map((c) => (
          <li key={`${c.platform}-${c.display}`} className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
            <div className="flex min-w-0 flex-col">
              <span className="label flex items-center gap-2">
                {c.label}
                {c.isPreferred && <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold text-ink">PREFERRED</span>}
              </span>
              <span className="value truncate">{c.display}</span>
            </div>
            {c.url ? (
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="pill pill-primary min-h-10 shrink-0 px-5 text-sm">
                Open
              </a>
            ) : (
              <button onClick={() => copy(c.display, c.display)} className="pill pill-secondary min-h-10 shrink-0 px-5 text-sm">
                {copied === c.display ? "Copied ✓" : "Copy"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {match.note && (
        <p className="text-sm text-white/80">
          <span className="label block pb-1">Their note</span>&ldquo;{match.note}&rdquo;
        </p>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="label">Match code</span>
          <span className="value whitespace-nowrap tracking-wider">{match.code}</span>
        </div>
        <p className="rounded-xl bg-surface-2 p-3 text-sm leading-relaxed text-white/85">{match.firstMessage}</p>
        <button onClick={() => copy(match.firstMessage, "message")} className="pill pill-secondary min-h-10 self-start text-sm">
          {copied === "message" ? "Copied ✓" : "Copy message"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <form action={endClosestMatchAction} onSubmit={(e) => !confirm("Unmatch? You won't see each other again.") && e.preventDefault()}>
          <input type="hidden" name="matchId" value={match.id} />
          <button className="pill pill-ghost min-h-9 text-sm">Unmatch</button>
        </form>
        <details className="flex-1">
          <summary className="pill pill-ghost min-h-9 cursor-pointer text-sm text-coral/80 hover:text-coral">Report</summary>
          <form action={reportClosestMatchAction} className="mt-2 flex flex-col gap-2">
            <input type="hidden" name="matchId" value={match.id} />
            <label className="label" htmlFor={`reason-${match.id}`}>
              What&rsquo;s wrong? Their contacts will be hidden and we&rsquo;ll review it.
            </label>
            <textarea id={`reason-${match.id}`} name="reason" maxLength={500} className="field min-h-20 font-sans font-medium text-white" />
            <button className="pill w-full border border-coral text-coral hover:bg-coral/10">Report and hide</button>
          </form>
        </details>
      </div>
    </li>
  );
}
