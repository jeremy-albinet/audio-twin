import type { Contact } from "@/lib/contacts";
import type { Match, MatchStatus, Submission, SubmissionStatus } from "@/lib/types";

export type NewSubmission = Omit<Submission, "id" | "createdAt" | "status"> & { ocrRaw: unknown };
export type NewMatch = Omit<Match, "id" | "createdAt">;
export type MatchPatch = Partial<{ status: MatchStatus; aAccepted: boolean; bAccepted: boolean }>;

/**
 * Storage for the app. Two implementations: in-memory (demo mode) and
 * Supabase. Callers must authorise the user before calling; the repo trusts
 * its inputs.
 */
export interface Repo {
  getSubmissionByUser(userId: string): Promise<Submission | null>;
  getSubmission(id: string): Promise<Submission | null>;
  insertSubmission(input: NewSubmission): Promise<Submission>;
  setSubmissionStatus(id: string, status: SubmissionStatus): Promise<void>;
  /** Atomically moves a submission between statuses. False if it wasn't in `from`. */
  transitionSubmission(id: string, from: SubmissionStatus, to: SubmissionStatus): Promise<boolean>;
  /** Searching submissions whose own details fit the subject's card, or whose card fits the subject. */
  findCandidates(subject: Submission): Promise<Submission[]>;

  getContacts(userId: string): Promise<Contact[]>;
  replaceContacts(userId: string, contacts: Contact[]): Promise<void>;

  insertMatch(input: NewMatch): Promise<Match>;
  getMatch(id: string): Promise<Match | null>;
  /** The user's pending or revealed match, if any. */
  getActiveMatchForUser(userId: string): Promise<Match | null>;
  updateMatch(id: string, patch: MatchPatch): Promise<void>;
  /** Submission ids this submission has ever been matched with. */
  pastPartnerIds(submissionId: string): Promise<string[]>;

  /** Admin overview: the newest matches, any status. */
  listRecentMatches(limit: number): Promise<Match[]>;
  /** Admin overview: how many submissions and matches there are, by status. */
  countOverview(): Promise<{ submissions: Record<SubmissionStatus, number>; matches: Record<MatchStatus, number> }>;

  insertReport(matchId: string, reporterId: string, reason: string): Promise<void>;
  upsertFeedback(matchId: string, userId: string, wasTwin: boolean): Promise<void>;
  /** Removes the user's submission, contacts, matches, reports and feedback. */
  deleteUser(userId: string): Promise<void>;
}
