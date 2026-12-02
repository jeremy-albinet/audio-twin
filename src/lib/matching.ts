import {
  AMBIGUITY_MARGIN,
  POSSIBLE_MATCH_SCORE,
  STRONG_MATCH_SCORE,
} from "./constants";
import { distanceKm } from "./geo";
import { cityLabel, joinLabel, listenTimeLabel, normalizeText, signLabel } from "./text";
import {
  LISTEN_TIMES,
  type ListenTime,
  type MatchKind,
  type MatchStatus,
  type SelfDetails,
  type Submission,
  type TwinCard,
} from "./types";

/**
 * Soft-signal weights (PLAN.md §5). Unknown signals are skipped and the rest
 * re-normalised. A connection card shows the artist hop plus two of: genre,
 * shared-artist count, shared song, listening age.
 */
export const WEIGHTS = {
  location: 30,
  artists: 25,
  song: 15,
  genre: 10,
  sharedArtists: 10,
  listenTime: 10,
  listeningAge: 10,
} as const;

/** 1 for the same listening time, 0.5 for a neighbour ("Early evening" vs "Evening"), else 0. */
export function listenTimeFit(a: ListenTime, b: ListenTime): number {
  const gap = Math.abs(LISTEN_TIMES.indexOf(a) - LISTEN_TIMES.indexOf(b));
  return gap === 0 ? 1 : gap === 1 ? 0.5 : 0;
}

interface DirectionResult {
  hardPass: boolean;
  /** Both sides gave a join date (when known, hardPass requires it to match). */
  joinKnown: boolean;
  /** Both sides gave a join date and it matched. */
  joinConfirmed: boolean;
  distanceKm: number;
  location: number;
  listenTime: number | null;
}

/** Does `self` (one user's own details) fit `card` (what Spotify told the other user)? */
export function compareDirection(self: SelfDetails, card: TwinCard): DirectionResult {
  const joinKnown = self.joinYear !== null && self.joinMonth !== null && card.joinYear !== null && card.joinMonth !== null;
  const joinEqual = joinKnown && self.joinYear === card.joinYear && self.joinMonth === card.joinMonth;
  const hardPass = self.age === card.age && self.sign === card.sign && (!joinKnown || joinEqual);

  const km = distanceKm(self.city, card.city);
  const location = km <= 25 ? 1 : km <= 100 ? 0.5 : 0;
  const listenTime = self.listenTime && card.listenTime ? listenTimeFit(self.listenTime, card.listenTime) : null;

  return { hardPass, joinKnown, joinConfirmed: joinEqual, distanceKm: km, location, listenTime };
}

interface SharedResult {
  artists: number | null;
  genre: number | null;
  listeningAge: number | null;
  sharedArtists: number | null;
  song: number | null;
}

function same(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && normalizeText(a) === normalizeText(b);
}

/** Signals that should read the same on both twins' cards. */
export function compareShared(a: TwinCard, b: TwinCard): SharedResult {
  const artistsKnown = a.artistA && a.artistB && b.artistA && b.artistB;
  const artists = artistsKnown
    ? (same(a.artistA, b.artistA) && same(a.artistB, b.artistB)) ||
      (same(a.artistA, b.artistB) && same(a.artistB, b.artistA))
      ? 1
      : 0
    : null;
  // Genre names are translated ("Hip Hop italiano"), so only compare cards in the same language.
  const genre = a.genre && b.genre && a.lang === b.lang ? (same(a.genre, b.genre) ? 1 : 0) : null;
  const listeningAge =
    a.listeningAgeDecade !== null && b.listeningAgeDecade !== null
      ? a.listeningAgeDecade === b.listeningAgeDecade
        ? 1
        : 0
      : null;
  const sharedArtists =
    a.sharedArtistCount !== null && b.sharedArtistCount !== null
      ? a.sharedArtistCount === b.sharedArtistCount
        ? 1
        : 0
      : null;
  // Song and artist names aren't translated. A different play count is probably an OCR slip.
  const songsMatch =
    same(a.songTitle, b.songTitle) && (!a.songArtist || !b.songArtist || same(a.songArtist, b.songArtist));
  const playsDiffer = a.songPlays !== null && b.songPlays !== null && a.songPlays !== b.songPlays;
  const song = a.songTitle && b.songTitle ? (songsMatch ? (playsDiffer ? 0.75 : 1) : 0) : null;
  return { artists, genre, listeningAge, sharedArtists, song };
}

function weightedScore(parts: Array<[weight: number, value: number | null]>): number {
  let total = 0;
  let weights = 0;
  for (const [weight, value] of parts) {
    if (value === null) continue;
    total += weight * value;
    weights += weight;
  }
  return weights === 0 ? 0 : Math.round((total / weights) * 100);
}

export interface PairScore {
  kind: MatchKind;
  score: number;
}

/**
 * Scores two submissions as twins of each other, or returns null when they
 * can't be (hard filters fail, or a one-way match is too weak to trust).
 */
export function scorePair(a: Submission, b: Submission): PairScore | null {
  if (a.userId === b.userId) return null;
  const bFitsA = compareDirection(b.self, a.twin);
  const aFitsB = compareDirection(a.self, b.twin);
  const shared = compareShared(a.twin, b.twin);

  const directionScore = (d: DirectionResult, withShared: boolean) =>
    weightedScore([
      [WEIGHTS.location, d.location],
      [WEIGHTS.listenTime, d.listenTime],
      ...(withShared
        ? ([
            [WEIGHTS.artists, shared.artists],
            [WEIGHTS.song, shared.song],
            [WEIGHTS.genre, shared.genre],
            [WEIGHTS.sharedArtists, shared.sharedArtists],
            [WEIGHTS.listeningAge, shared.listeningAge],
          ] as Array<[number, number | null]>)
        : []),
    ]);

  if (bFitsA.hardPass && aFitsB.hardPass) {
    return { kind: "mutual", score: Math.min(directionScore(bFitsA, true), directionScore(aFitsB, true)) };
  }

  // One-way: only one card describes the other person. Spotify twins often
  // aren't mutual (A's twin is B, B's twin is C), so this is common. The other
  // card is about someone else, so shared signals mean nothing. Age + sign alone
  // is too common, so it needs backing: a confirmed join date, or, when the
  // person left theirs blank, the same city (a join date that differs already
  // failed hardPass). One-way matches always wait for both people to say yes.
  const oneWay = bFitsA.hardPass ? bFitsA : aFitsB.hardPass ? aFitsB : null;
  if (!oneWay) return null;
  if (!oneWay.joinConfirmed && !(!oneWay.joinKnown && oneWay.location === 1)) return null;
  return { kind: "one_way", score: directionScore(oneWay, false) };
}

export interface Candidate<T extends Submission = Submission> {
  submission: T;
  kind: MatchKind;
  score: number;
}

/**
 * Everyone `subject` could be matched with, best first, leaving out people
 * the subject's own card can't tell apart. When my card fits two people about
 * equally, we can't know which one is my twin, so neither is picked. When
 * several people's cards describe me, that's no doubt at all (one person can
 * be the twin of many), so any of them will do.
 */
export function rankCandidates<T extends Submission>(subject: Submission, pool: T[]): Candidate<T>[] {
  const scored = pool.flatMap((submission) => {
    const result = scorePair(subject, submission);
    if (!result || result.score < POSSIBLE_MATCH_SCORE) return [];
    const fitsMyCard = compareDirection(submission.self, subject.twin).hardPass;
    return [{ submission, ...result, fitsMyCard }];
  });
  return scored
    .filter(
      (c) =>
        !c.fitsMyCard ||
        !scored.some(
          (other) =>
            other !== c && other.fitsMyCard && other.kind === c.kind && Math.abs(other.score - c.score) < AMBIGUITY_MARGIN,
        ),
    )
    .sort((x, y) => rank(y) - rank(x))
    .map(({ submission, kind, score }) => ({ submission, kind, score }));
}

/** The one candidate to match `subject` with, or null when nothing is good enough or it's too close to call. */
export function pickBestCandidate<T extends Submission>(subject: Submission, pool: T[]): Candidate<T> | null {
  return rankCandidates(subject, pool)[0] ?? null;
}

/**
 * Whether `candidate` would take `subject` too: `subject` is among the best
 * the candidate can get, and the candidate's own card isn't torn between
 * `subject` and someone else. `pool` is the candidate's candidates.
 */
export function acceptsMatch(candidate: Submission, subject: Submission, pool: Submission[]): boolean {
  const ranked = rankCandidates(candidate, pool);
  const mine = ranked.find((c) => c.submission.id === subject.id);
  return Boolean(mine && rank(mine) === rank(ranked[0]));
}

export function rank(candidate: { kind: MatchKind; score: number }): number {
  return (candidate.kind === "mutual" ? 1000 : 0) + candidate.score;
}

/** Strong mutual matches between two consenting users reveal at once; everything else waits for both to accept. */
export function initialMatchStatus(kind: MatchKind, score: number, a: Submission, b: Submission): MatchStatus {
  return kind === "mutual" && score >= STRONG_MATCH_SCORE && a.autoReveal && b.autoReveal ? "revealed" : "pending";
}

export interface MatchCheck {
  label: string;
  value: string;
  ok: boolean;
}

/**
 * The "why we think it's them" list: how well `other`'s own details fit `card`.
 * Callers pass a card the viewer may see: their own, or (in a one-way match
 * where only the other card fits) the other card, whose facts describe the
 * viewer. `includeShared` adds the connection-card facts, which only mean
 * something when both cards describe the same pair (a mutual match).
 */
export function buildChecks(viewerCard: TwinCard, other: Submission, includeShared = true): MatchCheck[] {
  const fit = compareDirection(other.self, viewerCard);
  const shared = compareShared(viewerCard, other.twin);
  const checks: MatchCheck[] = [
    { label: "Location", value: `near ${cityLabel(viewerCard.city)}`, ok: fit.location > 0 },
    { label: "Age", value: String(viewerCard.age), ok: other.self.age === viewerCard.age },
    { label: "Star sign", value: signLabel(viewerCard.sign), ok: other.self.sign === viewerCard.sign },
  ];
  const joined = joinLabel(viewerCard.joinYear, viewerCard.joinMonth);
  if (joined) {
    // Shown even when they didn't give theirs, so the person can check it's really them.
    const value = other.self.joinYear === null ? `${joined} (not confirmed)` : joined;
    checks.push({ label: "Joined", value, ok: fit.joinConfirmed });
  }
  if (viewerCard.listenTime && fit.listenTime !== null) {
    checks.push({ label: "Usually listens", value: listenTimeLabel(viewerCard.listenTime), ok: fit.listenTime === 1 });
  }
  if (!includeShared) return checks;
  if (viewerCard.artistA && viewerCard.artistB && shared.artists !== null) {
    checks.push({ label: "Artist path", value: `${viewerCard.artistA} → ${viewerCard.artistB}`, ok: shared.artists === 1 });
  }
  if (viewerCard.genre && shared.genre !== null) {
    checks.push({ label: "Top genre", value: viewerCard.genre, ok: shared.genre === 1 });
  }
  if (viewerCard.sharedArtistCount !== null && shared.sharedArtists !== null) {
    checks.push({ label: "Top artists in common", value: String(viewerCard.sharedArtistCount), ok: shared.sharedArtists === 1 });
  }
  if (viewerCard.songTitle && shared.song !== null) {
    const by = viewerCard.songArtist ? ` by ${viewerCard.songArtist}` : "";
    checks.push({ label: "Song you both played", value: `${viewerCard.songTitle}${by}`, ok: shared.song > 0 });
  }
  return checks;
}

export function buildFirstMessage(card: TwinCard, code: string, appName: string): string {
  const extra = card.genre ?? (card.songTitle ? `“${card.songTitle}”` : null);
  const details = [card.artistA && card.artistB ? `${card.artistA} → ${card.artistB}` : null, extra]
    .filter(Boolean)
    .join(", ");
  return `Hey! I think we're Spotify audio twins 🎧${details ? ` ${details}.` : ""} Found you on ${appName}, match code ${code}.`;
}

export function generateMatchCode(random: () => number = Math.random, prefix = "TWIN"): string {
  return `${prefix}-${String(Math.floor(random() * 9000) + 1000)}`;
}
