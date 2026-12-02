import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { acceptMatchAction, closestOnAction, declineMatchAction, simulateTwinAction } from "@/app/actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { Loading } from "@/components/Loading";
import { LogoMark } from "@/components/Logo";
import { NotTwinTag } from "@/components/NotTwinTag";
import { isDemoMode } from "@/lib/env";
import type { MatchCheck } from "@/lib/matching";
import { cityLabel, signLabel } from "@/lib/text";
import { requireUser } from "@/server/auth";
import type { ClosestSummary } from "@/server/closest";
import { getStatusView } from "@/server/service";
import { MatchReveal } from "./MatchReveal";
import { ShareButton } from "./ShareButton";

export default function StatusPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pb-10">
      <Suspense fallback={<Loading label="Checking for your twin…" />}>
        <Status />
      </Suspense>
    </div>
  );
}

async function Status() {
  const user = await requireUser("/status");
  // The view checks match expiry against the clock, so it renders per request.
  await connection();
  const view = await getStatusView(user.id);

  if (view.state === "none") redirect("/find");

  if (view.state === "searching") {
    return (
      <section className="flex flex-1 animate-rise flex-col items-center gap-8 py-10 text-center">
        <div className="relative grid size-40 place-items-center">
          <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-coral" />
          <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-cyan [animation-delay:1.2s]" />
          <div className="glow-ring size-32">
            <LogoMark size={64} />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <p className="text-lime">Still searching…</p>
          <h1 className="display text-3xl">Your twin hasn&rsquo;t signed up yet</h1>
          <p className="text-sm leading-relaxed text-white/70">
            The moment they do, we&rsquo;ll match you
            {view.autoReveal
              ? ". If it's a strong mutual match, they'll see your contacts and can message you straight away."
              : " and you'll both be asked to say yes before any contacts are shown."}{" "}
            Check back here any time.
          </p>
        </div>

        <div className="card grid w-full grid-cols-2 gap-4 p-5 text-left">
          <div className="col-span-2 flex flex-col gap-1">
            <span className="label">Looking for someone close to</span>
            <span className="value text-xl">{cityLabel(view.myCard.city)}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="label">Age</span>
            <span className="value">{view.myCard.age}</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="label">Star sign</span>
            <span className="value">{signLabel(view.myCard.sign)}</span>
          </div>
        </div>

        <div className="flex w-full flex-col items-center gap-3">
          <p className="text-sm text-white/70">Your twin needs to find this app too. Spread the word.</p>
          <ShareButton />
        </div>

        <ClosestEntry closest={view.closest} />

        {isDemoMode() && (
          <form action={simulateTwinAction} className="w-full">
            <button className="pill w-full border border-dashed border-warn text-warn hover:bg-warn/10">
              Demo: simulate my twin signing up
            </button>
          </form>
        )}
      </section>
    );
  }

  if (view.state === "pending") {
    return (
      <section className="flex animate-rise flex-col gap-6 py-8">
        <header className="flex flex-col items-center gap-4 text-center">
          <div className="glow-ring size-24 text-4xl" aria-hidden>
            👀
          </div>
          <p className="text-lime">{view.fit === "both" ? "We think we found your audio twin" : "Possible match"}</p>
          {/* A one-way score only covers location and listening time, so a percentage would overstate it. */}
          <h1 className="display text-3xl">
            {view.fit === "both"
              ? `${view.score}% match`
              : view.fit === "mine"
                ? "Could this be your twin?"
                : "You might be their audio twin"}
          </h1>
          <p className="text-sm text-white/70">
            {view.fit === "both"
              ? "Their details fit your card, and yours fit theirs."
              : view.fit === "mine"
                ? "Their details fit your card, but their card may describe someone else."
                : "Your details fit their Wrapped card, even though your own card points to someone else."}{" "}
            Nothing is shared until you both say yes.
          </p>
        </header>
        <Checks checks={view.checks} />
        {view.iAccepted ? (
          <p className="card p-5 text-center text-sm text-white/80">
            You said yes. Waiting for them to answer. This match expires on{" "}
            {new Date(view.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} if they don&rsquo;t
            answer.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <form action={acceptMatchAction}>
              <input type="hidden" name="matchId" value={view.matchId} />
              <button className="pill pill-primary w-full text-lg">Yes, reveal us</button>
            </form>
            <ConfirmForm action={declineMatchAction} message="Not interested? You won't be matched with this person again.">
              <input type="hidden" name="matchId" value={view.matchId} />
              <button className="pill pill-ghost w-full">Not interested</button>
            </ConfirmForm>
          </div>
        )}
        {view.closest.on && <ClosestEntry closest={view.closest} />}
      </section>
    );
  }

  return (
    <>
      <MatchReveal view={view} />
      {view.closest.on && <ClosestEntry closest={view.closest} />}
    </>
  );
}

/** "No twin yet?": the way into closest users, or a link back to them once it's on. */
function ClosestEntry({ closest }: { closest: ClosestSummary }) {
  if (!closest.allowed) return null;
  if (closest.on) {
    const news = [
      closest.matched > 0 ? `${closest.matched} matched` : null,
      closest.pickedMe > 0 ? `${closest.pickedMe} picked you` : null,
    ].filter(Boolean);
    return (
      <Link href="/closest" className="card flex w-full items-center justify-between gap-3 p-4 text-left hover:border-white/40">
        <span className="flex flex-col gap-1">
          <span className="flex items-center gap-2 font-semibold">
            Your closest users <NotTwinTag />
          </span>
          <span className="text-sm text-white/70">{news.length > 0 ? news.join(" · ") : "See who comes closest to your card"}</span>
        </span>
        <span aria-hidden className="text-xl text-lime">
          →
        </span>
      </Link>
    );
  }
  return (
    <div className="card flex w-full flex-col gap-3 p-5 text-left">
      <span className="flex items-center gap-2 font-semibold">
        No twin yet? <NotTwinTag />
      </span>
      <p className="text-sm leading-relaxed text-white/70">
        Match with the users who come closest to your card while you wait. They&rsquo;re not your twin, and contacts are
        only shared if you both pick each other.
      </p>
      <form action={closestOnAction}>
        <button className="pill pill-secondary w-full">Match closest user</button>
      </form>
      <p className="text-xs text-muted">
        Others who turn this on will see your age, star sign and roughly how far you are from their card&rsquo;s place.
        Never your music or contacts.
      </p>
    </div>
  );
}

function Checks({ checks }: { checks: MatchCheck[] }) {
  return (
    <ul className="card flex flex-col divide-y divide-line px-5">
      {checks.map((check) => (
        <li key={check.label} className="flex items-center justify-between gap-4 py-3">
          <span className="label">{check.label}</span>
          <span className={`flex items-center gap-2 text-right font-semibold ${check.ok ? "text-lime" : "text-white/50"}`}>
            {check.value}
            <span aria-label={check.ok ? "matches" : "doesn't match"}>{check.ok ? "✓" : "–"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
