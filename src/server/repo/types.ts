import type { Contact } from "@/lib/contacts";
import type {
  ClosestMatch,
  ClosestMatchStatus,
  Match,
  MatchStatus,
  SelfDetails,
  Submission,
  SubmissionStatus,
} from "@/lib/types";

export type NewSubmission = Omit<Submission, "id" | "createdAt" | "status" | "closestOptIn" | "selfChanges"> & { ocrRaw: unknown };
export type NewMatch = Omit<Match, "id" | "createdAt">;
export type NewClosestMatch = Omit<ClosestMatch, "id" | "createdAt" | "status">;
export type MatchPatch = Partial<{ status: MatchStatus; aAccepted: boolean; bAccepted: boolean }>;

/**
 * Storage for the app. Two implementations: in-memory (demo mode) and
 * Supabase. Callers must authorise the user before calling; the repo trusts
 * its inputs.
 */
export interface Repo {
  getSubmissionByUser(userId: string): Promise<Submission | null>;
  getSubmission(id: string): Promise<Submission | null>;
  getSubmissions(ids: string[]): Promise<Submission[]>;
  insertSubmission(input: NewSubmission): Promise<Submission>;
  setSubmissionStatus(id: string, status: SubmissionStatus): Promise<void>;
  /** Replaces the person's own details and records how many times they've changed them. */
  updateSelf(id: string, self: SelfDetails, selfChanges: number): Promise<void>;
  /** Atomically moves a submission between statuses. False if it wasn't in `from`. */
  transitionSubmission(id: string, from: SubmissionStatus, to: SubmissionStatus): Promise<boolean>;
  /** Searching submissions whose own details fit the subject's card, or whose card fits the subject. */
  findCandidates(subject: Submission): Promise<Submission[]>;
  /** Every searching submission (admin re-matching). */
  listSearchingSubmissions(): Promise<Submission[]>;

  setClosestOptIn(submissionId: string, on: boolean): Promise<void>;
  /** Searching, opted-in submissions (not the subject's) whose own age is within [minAge, maxAge]. */
  findClosestCandidates(subject: Submission, minAge: number, maxAge: number): Promise<Submission[]>;
  /** Picks this submission made (outgoing) and received (incoming), as the other submission's id. */
  listClosestPicks(submissionId: string): Promise<{ outgoing: string[]; incoming: string[] }>;
  insertClosestPick(fromSub: string, toSub: string): Promise<void>;
  deleteClosestPick(fromSub: string, toSub: string): Promise<void>;
  /** Drops every pick to or from this submission. */
  deleteClosestPicksFor(submissionId: string): Promise<void>;
  /** Null when the pair already has a closest match (any status). */
  insertClosestMatch(input: NewClosestMatch): Promise<ClosestMatch | null>;
  getClosestMatch(id: string): Promise<ClosestMatch | null>;
  /** Every closest match this submission is in, any status. */
  listClosestMatches(submissionId: string): Promise<ClosestMatch[]>;
  setClosestMatchStatus(id: string, status: ClosestMatchStatus): Promise<void>;
  insertClosestReport(closestMatchId: string, reporterId: string, reason: string): Promise<void>;

  getContacts(userId: string): Promise<Contact[]>;
  replaceContacts(userId: string, contacts: Contact[]): Promise<void>;
  setContactNote(submissionId: string, note: string | null): Promise<void>;

  insertMatch(input: NewMatch): Promise<Match>;
  getMatch(id: string): Promise<Match | null>;
  /** The user's pending or revealed match, if any. */
  getActiveMatchForUser(userId: string): Promise<Match | null>;
  updateMatch(id: string, patch: MatchPatch): Promise<void>;
  /** Sets the status only if it's still `from`. False when someone else changed it first. */
  transitionMatch(id: string, from: MatchStatus, to: MatchStatus): Promise<boolean>;
  /** Pending matches that expired before `now` (ISO), oldest first. */
  listOverdueMatches(now: string, limit: number): Promise<Match[]>;
  /** Submission ids this submission has ever been matched with. */
  pastPartnerIds(submissionId: string): Promise<string[]>;

  /** Admin overview: the newest matches, any status. */
  listRecentMatches(limit: number): Promise<Match[]>;
  /** Admin overview: how many submissions and matches there are, by status. */
  countOverview(): Promise<{
    submissions: Record<SubmissionStatus, number>;
    matches: Record<MatchStatus, number>;
    closest: { optedIn: number; matches: Record<ClosestMatchStatus, number> };
  }>;

  insertReport(matchId: string, reporterId: string, reason: string): Promise<void>;
  upsertFeedback(matchId: string, userId: string, wasTwin: boolean): Promise<void>;
  /** Removes the user's submission, contacts, matches, reports and feedback. */
  deleteUser(userId: string): Promise<void>;
}
