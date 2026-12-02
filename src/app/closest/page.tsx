import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { closestOffAction, closestOnAction } from "@/app/actions";
import { ConfirmForm } from "@/components/ConfirmForm";
import { Loading } from "@/components/Loading";
import { NotTwinTag } from "@/components/NotTwinTag";
import { APP_NAME } from "@/lib/constants";
import { CLOSEST_MIN_AGE } from "@/lib/closest";
import { cityLabel, signLabel } from "@/lib/text";
import type { TwinCard } from "@/lib/types";
import { requireUser } from "@/server/auth";
import { getClosestView, type ClosestPerson } from "@/server/closest";
import { ClosestMatchCard } from "./ClosestMatchCard";
import { PickButton } from "./PickButton";

export const metadata: Metadata = { title: `Closest users · ${APP_NAME}` };

export default function ClosestPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-5 py-8">
      <Suspense fallback={<Loading label="Finding the closest users…" />}>
        <ClosestBody />
      </Suspense>
    </div>
  );
}

async function ClosestBody() {
  const user = await requireUser("/closest");
  // Picks that crossed are connected while rendering (a new match code), so this renders per request.
  await connection();
  const view = await getClosestView(user.id);
  if (view.state === "none") redirect("/find");

  if (view.state === "not_allowed") {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="display text-3xl">Closest users</h1>
        <p className="card p-5 text-sm text-white/80">
          Matching with people who aren&rsquo;t your twin is for people {CLOSEST_MIN_AGE} and over. Your twin search
          keeps running as normal.
        </p>
        <BackLink />
      </section>
    );
  }

  if (view.state === "off") {
    return (
      <section className="flex flex-col gap-5">
        <Heading card={view.myCard} />
        <ul className="card flex flex-col gap-2 p-5 text-sm text-white/80">
          <li>• You&rsquo;ll see the people closest to your card, and they&rsquo;ll be able to see you.</li>
          <li>• Others only see your age, star sign and roughly how far you are from their card&rsquo;s place. Never your music, city, name or contacts.</li>
          <li>• Only people who turned this on are listed. Your contacts are shared only if you both pick each other.</li>
          <li>• Your twin search keeps running. You can turn this off any time.</li>
        </ul>
        <form action={closestOnAction}>
          <button className="pill pill-primary w-full text-lg">Match closest user</button>
        </form>
        <BackLink />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-7">
      <Heading card={view.myCard} />

      {view.matches.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="display text-xl">Matched</h2>
          <ul className="flex flex-col gap-3">
            {view.matches.map((match) => (
              <ClosestMatchCard key={match.id} match={match} />
            ))}
          </ul>
        </div>
      )}

      {view.pickedMe.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="display text-xl">Picked you</h2>
          <p className="text-sm text-white/70">They&rsquo;d like to match. Pick them back to see each other&rsquo;s contacts.</p>
          <ul className="flex flex-col gap-2">
            {view.pickedMe.map((person) => (
              <PersonRow key={person.id} person={person} label="Match back" />
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="display text-xl">Closest to your card</h2>
          <span className="text-xs text-muted">
            {view.openPicks}/{view.maxPicks} requests
          </span>
        </div>
        {view.people.length === 0 ? (
          <p className="card p-5 text-sm text-white/70">
            Nobody close to your card has turned this on yet. More people join every day, so check back soon.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {view.people.map((person) => (
              <PersonRow key={person.id} person={person} />
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-5">
        <ConfirmForm action={closestOffAction} message="Stop showing you to others? Your open requests are cancelled.">
          <button className="pill pill-ghost w-full text-sm">Stop showing me to others</button>
        </ConfirmForm>
        <p className="text-center text-xs text-muted">
          Takes you out of everyone&rsquo;s list and cancels open requests. Matches stay until you unmatch.
        </p>
        <BackLink />
      </div>
    </section>
  );
}

function Heading({ card }: { card: TwinCard }) {
  return (
    <header className="flex flex-col gap-3">
      <NotTwinTag className="self-start" />
      <h1 className="display text-3xl">Your closest users</h1>
      <p className="text-sm leading-relaxed text-white/70">
        These people are <strong className="text-white">not your audio twin</strong>. They&rsquo;re the users whose age,
        star sign and location come closest to your Wrapped card ({card.age}, {signLabel(card.sign)}, near{" "}
        {cityLabel(card.city)}). If you both pick each other, you&rsquo;ll see each other&rsquo;s contacts.
      </p>
    </header>
  );
}

function PersonRow({ person, label }: { person: ClosestPerson; label?: string }) {
  return (
    <li className="card flex items-center justify-between gap-3 p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="value text-lg">{person.closeness}% close</span>
          <NotTwinTag />
        </div>
        <span className="text-sm text-white/80">
          <span className={person.ageOk ? "text-lime" : undefined}>Age {person.age}</span> ·{" "}
          <span className={person.signOk ? "text-lime" : undefined}>{signLabel(person.sign)}</span> · {person.distance}
        </span>
      </div>
      <PickButton personId={person.id} picked={person.picked} label={label} />
    </li>
  );
}

function BackLink() {
  return (
    <Link href="/status" className="pill pill-ghost self-center text-sm">
      Back to my twin search
    </Link>
  );
}
