"use client";

import { useEffect, useState } from "react";
import { declineMatchAction, feedbackAction, reportMatchAction } from "@/app/actions";
import type { StatusView } from "@/server/service";

type Revealed = Extract<StatusView, { state: "revealed" }>;

/** The big moment: two rings slide together, the score counts up, then the contacts appear. */
export function MatchReveal({ view }: { view: Revealed }) {
  const score = useCountUp(view.score, 1200, 600);
  const [copied, setCopied] = useState<string | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(false);

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <section className="flex flex-col gap-7 py-8">
      <header className="flex flex-col items-center gap-5 text-center">
        <div className="relative h-36 w-64" aria-hidden>
          <div className="glow-ring absolute left-1/2 top-1/2 -ml-14 -mt-14 size-28 animate-merge-left text-4xl">🎧</div>
          <div className="glow-ring absolute left-1/2 top-1/2 -ml-14 -mt-14 size-28 animate-merge-right text-4xl">🎧</div>
        </div>
        <p className="animate-rise text-lime [animation-delay:900ms]">It&rsquo;s a match</p>
        <h1 className="display animate-rise text-4xl [animation-delay:1000ms]">
          {view.fit === "theirs" ? (
            <>
              You&rsquo;re their <span className="text-lime">audio twin</span>
            </>
          ) : (
            <>
              You found your <span className="text-lime">audio twin</span>
            </>
          )}
        </h1>
        {/* One-way scores only cover location and listening time: a big percentage would overstate them. */}
        {view.fit === "both" && (
          <p className="display text-6xl text-lime" aria-label={`${view.score} percent match`}>
            {score}%
          </p>
        )}
      </header>

      <div className="flex animate-rise flex-col gap-3 [animation-delay:1600ms]">
        <h2 className="display text-xl">Say hi</h2>
        <ul className="flex flex-col gap-2">
          {view.contacts.map((c) => (
            <li key={`${c.platform}-${c.display}`} className="card flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col">
                <span className="label flex items-center gap-2">
                  {c.label}
                  {c.isPreferred && <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold text-ink">PREFERRED</span>}
                </span>
                <span className="value truncate text-lg">{c.display}</span>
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
        {view.note && (
          <p className="card px-4 py-3 text-sm text-white/80">
            <span className="label block pb-1">Their note</span>&ldquo;{view.note}&rdquo;
          </p>
        )}
      </div>

      <div className="card flex animate-rise flex-col gap-4 p-5 [animation-delay:1800ms]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="label">Your match code</span>
            <span className="value whitespace-nowrap text-2xl tracking-wider">{view.code}</span>
          </div>
          <span className="max-w-40 text-right text-xs text-muted">Same code on both sides. Check it when they message you.</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="label">First message</span>
          <p className="rounded-xl bg-surface-2 p-3 text-sm leading-relaxed text-white/85">{view.firstMessage}</p>
          <button onClick={() => copy(view.firstMessage, "message")} className="pill pill-secondary self-start min-h-10 text-sm">
            {copied === "message" ? "Copied ✓" : "Copy message"}
          </button>
        </div>
      </div>

      <details className="card animate-rise p-5 [animation-delay:2000ms]">
        <summary className="cursor-pointer font-semibold">Why we think it&rsquo;s them</summary>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {view.checks.map((check) => (
            <li key={check.label} className="flex justify-between gap-4 py-2.5 text-sm">
              <span className="text-white/70">{check.label}</span>
              <span className={check.ok ? "font-semibold text-lime" : "text-white/50"}>
                {check.value} {check.ok ? "✓" : "–"}
              </span>
            </li>
          ))}
        </ul>
      </details>

      <div className="card flex flex-col gap-3 p-5">
        <span className="font-semibold">{view.fit === "theirs" ? "Were you really their twin?" : "Was this really your twin?"}</span>
        {feedbackSent ? (
          <span className="text-sm text-lime">Thanks! This helps us match better.</span>
        ) : (
          <form
            action={async (formData) => {
              await feedbackAction(formData);
              setFeedbackSent(true);
            }}
            className="flex gap-2"
          >
            <input type="hidden" name="matchId" value={view.matchId} />
            <button name="wasTwin" value="yes" className="pill pill-secondary min-h-10 flex-1 text-sm">
              Yes 🎉
            </button>
            <button name="wasTwin" value="no" className="pill pill-secondary min-h-10 flex-1 text-sm">
              No
            </button>
          </form>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <form action={declineMatchAction} onSubmit={(e) => !confirm("Unmatch? You'll go back to searching.") && e.preventDefault()}>
          <input type="hidden" name="matchId" value={view.matchId} />
          <button className="pill pill-ghost w-full text-sm">Unmatch</button>
        </form>
        <details className="text-center">
          <summary className="pill pill-ghost cursor-pointer text-sm text-coral/80 hover:text-coral">Not my twin / report</summary>
          <form action={reportMatchAction} className="mt-3 flex flex-col gap-2 text-left">
            <input type="hidden" name="matchId" value={view.matchId} />
            <label className="label" htmlFor="reason">
              What&rsquo;s wrong? Their contacts will be hidden and we&rsquo;ll review it.
            </label>
            <textarea id="reason" name="reason" maxLength={500} className="field min-h-20 font-sans font-medium text-white" placeholder="e.g. this handle belongs to someone else" />
            <button className="pill w-full border border-coral text-coral hover:bg-coral/10">Report and hide</button>
          </form>
        </details>
      </div>
    </section>
  );
}

function useCountUp(target: number, duration: number, delay: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    // Reduced motion: jump straight to the final value on the first frame.
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const start = performance.now() + (instant ? 0 : delay);
    const tick = (now: number) => {
      const t = instant ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, delay]);
  return value;
}
