import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { APP_NAME } from "@/lib/constants";
import { signLabel } from "@/lib/text";
import { requireAdmin } from "@/server/auth";
import { getAdminOverview, type AdminMatchView } from "@/server/service";
import { RematchButton } from "./RematchButton";

export const metadata: Metadata = { title: `Admin · ${APP_NAME}`, robots: { index: false, follow: false } };

export default function AdminPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-8">
      <h1 className="display text-3xl">Matches</h1>
      <Suspense fallback={<Loading label="Loading matches…" />}>
        <AdminBody />
      </Suspense>
    </div>
  );
}

async function AdminBody() {
  await requireAdmin();
  const overview = await getAdminOverview();
  const totalMatches = Object.values(overview.matches).reduce((sum, n) => sum + n, 0);

  return (
    <>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Cards" value={overview.submissions.searching + overview.submissions.matched} />
        <Stat label="Searching" value={overview.submissions.searching} />
        <Stat label="Matches" value={totalMatches} />
        <Stat label="Revealed" value={overview.matches.revealed} />
      </section>

      <p className="text-xs text-muted">
        By status: {Object.entries(overview.matches).map(([status, n]) => `${status} ${n}`).join(" · ")}. Contacts and
        accounts are never shown here: only the match sees them.
      </p>

      <RematchButton />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Closest on" value={overview.closest.optedIn} />
        <Stat label="Not Twin matches" value={overview.closest.matches.active} />
        <Stat label="Unmatched" value={overview.closest.matches.ended} />
        <Stat label="Reported" value={overview.closest.matches.reported} />
      </section>

      {overview.recent.length === 0 ? (
        <p className="card p-5 text-sm text-white/70">No matches yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {overview.recent.map((match) => (
            <MatchRow key={match.id} match={match} />
          ))}
        </ul>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <span className="label">{label}</span>
      <span className="value text-2xl">{value}</span>
    </div>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function MatchRow({ match }: { match: AdminMatchView }) {
  return (
    <li className="card flex flex-col gap-3 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`pill min-h-7 px-3 text-xs ${match.kind === "mutual" ? "pill-secondary" : "pill-ghost"}`}>
          {match.kind === "mutual" ? "Mutual" : "One-way"}
        </span>
        <span className="font-semibold">Score {match.score}</span>
        <span className="text-white/70">{match.status}</span>
        <span className="text-white/50">
          accepted {match.accepted.filter(Boolean).length}/2 · {dateTime.format(new Date(match.createdAt))} UTC
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {match.cards.map((card, i) => (
          <div key={i} className="flex flex-col gap-0.5">
            <span className="label">{i === 0 ? "A's card" : "B's card"}</span>
            {card ? (
              <span>
                {card.age} · {signLabel(card.sign)} · near {card.place}
                {card.edits > 0 && <span className="text-white/50"> · {card.edits} edited</span>}
              </span>
            ) : (
              <span className="text-white/50">Deleted</span>
            )}
          </div>
        ))}
      </div>

      {match.checks.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {match.checks.map((check) => (
            <li key={check.label} className={check.ok ? "text-lime" : "text-white/50"}>
              {check.label}: {check.value} {check.ok ? "✓" : "–"}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
