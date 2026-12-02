import { randomUUID } from "node:crypto";
import type { Contact } from "@/lib/contacts";
import type { ClosestMatch, Match, MatchStatus, Submission, SubmissionStatus } from "@/lib/types";
import type { MatchPatch, NewClosestMatch, NewMatch, NewSubmission, Repo } from "./types";

interface MemoryState {
  submissions: Map<string, Submission>;
  contacts: Map<string, Contact[]>;
  matches: Map<string, Match>;
  reports: Array<{ matchId: string; reporterId: string; reason: string }>;
  feedback: Map<string, boolean>;
  closestPicks: Array<{ from: string; to: string }>;
  closestMatches: Map<string, ClosestMatch>;
  closestReports: Array<{ closestMatchId: string; reporterId: string; reason: string }>;
}

// Survives dev-server hot reloads; resets when the server restarts.
const globalStore = globalThis as typeof globalThis & { __twinFinderMemory?: MemoryState };
const state: MemoryState = (globalStore.__twinFinderMemory ??= {
  submissions: new Map(),
  contacts: new Map(),
  matches: new Map(),
  reports: [],
  feedback: new Map(),
  closestPicks: [],
  closestMatches: new Map(),
  closestReports: [],
});
// A store from before closest matches existed (dev hot reload).
state.closestPicks ??= [];
state.closestMatches ??= new Map();
state.closestReports ??= [];
// Submissions stored before newer fields existed.
for (const sub of state.submissions.values()) {
  sub.closestOptIn ??= false;
  sub.selfChanges ??= 0;
}

const clone = <T>(value: T): T => structuredClone(value);

/** Demo-mode storage in server memory. Not for production. */
export const memoryRepo: Repo = {
  async getSubmissionByUser(userId) {
    for (const sub of state.submissions.values()) if (sub.userId === userId) return clone(sub);
    return null;
  },

  async getSubmission(id) {
    const sub = state.submissions.get(id);
    return sub ? clone(sub) : null;
  },

  async getSubmissions(ids) {
    return ids.flatMap((id) => {
      const sub = state.submissions.get(id);
      return sub ? [clone(sub)] : [];
    });
  },

  async insertSubmission(input: NewSubmission) {
    const { ocrRaw: _ocrRaw, ...rest } = input;
    void _ocrRaw;
    const sub: Submission = {
      ...clone(rest),
      id: randomUUID(),
      status: "searching",
      closestOptIn: false,
      selfChanges: 0,
      createdAt: new Date().toISOString(),
    };
    state.submissions.set(sub.id, sub);
    return clone(sub);
  },

  async setSubmissionStatus(id, status) {
    const sub = state.submissions.get(id);
    if (sub) sub.status = status;
  },

  async updateSelf(id, self, selfChanges) {
    const sub = state.submissions.get(id);
    if (sub) Object.assign(sub, { self: clone(self), selfChanges });
  },

  async transitionSubmission(id, from: SubmissionStatus, to: SubmissionStatus) {
    const sub = state.submissions.get(id);
    if (!sub || sub.status !== from) return false;
    sub.status = to;
    return true;
  },

  async findCandidates(subject) {
    return [...state.submissions.values()]
      .filter(
        (s) =>
          s.status === "searching" &&
          s.userId !== subject.userId &&
          ((s.self.age === subject.twin.age && s.self.sign === subject.twin.sign) ||
            (s.twin.age === subject.self.age && s.twin.sign === subject.self.sign)),
      )
      .map(clone);
  },

  async listSearchingSubmissions() {
    return [...state.submissions.values()].filter((s) => s.status === "searching").map(clone);
  },

  async setClosestOptIn(id, on) {
    const sub = state.submissions.get(id);
    if (sub) sub.closestOptIn = on;
  },

  async findClosestCandidates(subject, minAge, maxAge) {
    return [...state.submissions.values()]
      .filter(
        (s) =>
          s.closestOptIn &&
          s.status === "searching" &&
          s.userId !== subject.userId &&
          s.self.age >= minAge &&
          s.self.age <= maxAge,
      )
      .map(clone);
  },

  async listClosestPicks(id) {
    return {
      outgoing: state.closestPicks.filter((p) => p.from === id).map((p) => p.to),
      incoming: state.closestPicks.filter((p) => p.to === id).map((p) => p.from),
    };
  },

  async insertClosestPick(from, to) {
    if (!state.closestPicks.some((p) => p.from === from && p.to === to)) state.closestPicks.push({ from, to });
  },

  async deleteClosestPick(from, to) {
    state.closestPicks = state.closestPicks.filter((p) => !(p.from === from && p.to === to));
  },

  async deleteClosestPicksFor(id) {
    state.closestPicks = state.closestPicks.filter((p) => p.from !== id && p.to !== id);
  },

  async insertClosestMatch(input: NewClosestMatch) {
    for (const m of state.closestMatches.values()) {
      if ((m.subA === input.subA && m.subB === input.subB) || (m.subA === input.subB && m.subB === input.subA)) return null;
    }
    const match: ClosestMatch = { ...input, id: randomUUID(), status: "active", createdAt: new Date().toISOString() };
    state.closestMatches.set(match.id, match);
    return clone(match);
  },

  async getClosestMatch(id) {
    const match = state.closestMatches.get(id);
    return match ? clone(match) : null;
  },

  async listClosestMatches(id) {
    return [...state.closestMatches.values()]
      .filter((m) => m.subA === id || m.subB === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  },

  async setClosestMatchStatus(id, status) {
    const match = state.closestMatches.get(id);
    if (match) match.status = status;
  },

  async insertClosestReport(closestMatchId, reporterId, reason) {
    state.closestReports.push({ closestMatchId, reporterId, reason });
  },

  async getContacts(userId) {
    return clone(state.contacts.get(userId) ?? []);
  },

  async replaceContacts(userId, contacts) {
    state.contacts.set(userId, clone(contacts));
  },

  async setContactNote(id, note) {
    const sub = state.submissions.get(id);
    if (sub) sub.contactNote = note;
  },

  async insertMatch(input: NewMatch) {
    const match: Match = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
    state.matches.set(match.id, match);
    return clone(match);
  },

  async getMatch(id) {
    const match = state.matches.get(id);
    return match ? clone(match) : null;
  },

  async getActiveMatchForUser(userId) {
    const active = [...state.matches.values()]
      .filter((m) => (m.userA === userId || m.userB === userId) && (m.status === "pending" || m.status === "revealed"))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return active[0] ? clone(active[0]) : null;
  },

  async updateMatch(id, patch: MatchPatch) {
    const match = state.matches.get(id);
    if (match) Object.assign(match, patch);
  },

  async transitionMatch(id, from: MatchStatus, to: MatchStatus) {
    const match = state.matches.get(id);
    if (!match || match.status !== from) return false;
    match.status = to;
    return true;
  },

  async listOverdueMatches(now, limit) {
    return [...state.matches.values()]
      .filter((m) => m.status === "pending" && m.expiresAt < now)
      .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
      .slice(0, limit)
      .map(clone);
  },

  async listRecentMatches(limit) {
    return [...state.matches.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(clone);
  },

  async countOverview() {
    const submissions = { searching: 0, matched: 0 };
    for (const sub of state.submissions.values()) submissions[sub.status] += 1;
    const matches = { pending: 0, revealed: 0, declined: 0, expired: 0, reported: 0 };
    for (const m of state.matches.values()) matches[m.status] += 1;
    const closest = { optedIn: 0, matches: { active: 0, ended: 0, reported: 0 } };
    for (const sub of state.submissions.values()) if (sub.closestOptIn) closest.optedIn += 1;
    for (const m of state.closestMatches.values()) closest.matches[m.status] += 1;
    return { submissions, matches, closest };
  },

  async pastPartnerIds(submissionId) {
    const ids: string[] = [];
    for (const m of state.matches.values()) {
      if (m.subA === submissionId) ids.push(m.subB);
      if (m.subB === submissionId) ids.push(m.subA);
    }
    return ids;
  },

  async insertReport(matchId, reporterId, reason) {
    state.reports.push({ matchId, reporterId, reason });
  },

  async upsertFeedback(matchId, userId, wasTwin) {
    state.feedback.set(`${matchId}:${userId}`, wasTwin);
  },

  async deleteUser(userId) {
    const subIds = new Set([...state.submissions.values()].filter((s) => s.userId === userId).map((s) => s.id));
    state.closestPicks = state.closestPicks.filter((p) => !subIds.has(p.from) && !subIds.has(p.to));
    for (const [id, m] of state.closestMatches) if (m.userA === userId || m.userB === userId) state.closestMatches.delete(id);
    state.closestReports = state.closestReports.filter((r) => r.reporterId !== userId);
    for (const [id, sub] of state.submissions) if (sub.userId === userId) state.submissions.delete(id);
    state.contacts.delete(userId);
    for (const [id, m] of state.matches) if (m.userA === userId || m.userB === userId) state.matches.delete(id);
    state.reports = state.reports.filter((r) => r.reporterId !== userId);
    for (const key of state.feedback.keys()) if (key.endsWith(`:${userId}`)) state.feedback.delete(key);
  },
};
