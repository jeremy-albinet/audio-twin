// End-to-end service flows against the in-memory (demo) repo.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SubmissionInput } from "@/lib/validation";
import {
  acceptMatch,
  createSubmission,
  declineMatch,
  deleteUserData,
  expireOverdueMatches,
  getAdminOverview,
  getSelfDetailsView,
  getContactsView,
  getStatusView,
  rematchSearching,
  resetPageCheckLimits,
  updateContacts,
  updateSelfDetails,
} from "@/server/service";
import { setClosestOptIn } from "@/server/closest";
import { isAdminEmail } from "@/lib/env";
import { getRepo } from "@/server/repo";
import { BRUSSELS as BRUSSELS_CITY, ISTANBUL as ISTANBUL_CITY, youCard } from "./helpers";

const BRUSSELS = 2800866;
const ISTANBUL = 745044;

const OCR_YOU = `Your audio twin is close to
Brussels, Belgium
Age Star sign
26 Gemini
Usually listens Joined Spotify
Afternoon June 2019
You two hop from Paper Moths to Velvet Coast without missing a beat. Your listening ages are
both in the 30s. And you share Shoegaze as a top genre.`;

const OCR_TWIN = `Your audio twin is close to
Istanbul, Türkiye
Age Star sign
25 Sagittarius
Usually listens Joined Spotify
Evening October 2015
You two hop from Paper Moths to Velvet Coast without missing a beat. Your listening ages are
both in the 30s. And you share Shoegaze as a top genre.`;

const shared = {
  artistA: "Paper Moths",
  artistB: "Velvet Coast",
  genre: "Shoegaze",
  listeningAgeDecade: 30,
  sharedArtistCount: null,
  songTitle: null,
  songArtist: null,
  songPlays: null,
  lang: "en",
};

function you(autoReveal: boolean): SubmissionInput {
  return {
    ocrText: OCR_YOU,
    twin: { cityId: BRUSSELS, age: 26, sign: "gemini", listenTime: "afternoon", joinYear: 2019, joinMonth: 6, ...shared },
    self: { birthDate: "2001-11-28", sign: "sagittarius", cityId: ISTANBUL, joinYear: 2015, joinMonth: 10, listenTime: "evening" },
    contacts: [{ platform: "instagram", handle: "@you.test", isPreferred: true }],
    contactNote: null,
    autoRevealConsent: autoReveal,
    privacyConsent: true,
  };
}

function twin(autoReveal: boolean): SubmissionInput {
  return {
    ocrText: OCR_TWIN,
    twin: { cityId: ISTANBUL, age: 25, sign: "sagittarius", listenTime: "evening", joinYear: 2015, joinMonth: 10, ...shared },
    self: { birthDate: "2000-06-02", sign: "gemini", cityId: BRUSSELS, joinYear: 2019, joinMonth: 6, listenTime: "afternoon" },
    contacts: [{ platform: "discord", handle: "twin_test", isPreferred: true }],
    contactNote: "hi!",
    autoRevealConsent: autoReveal,
    privacyConsent: true,
  };
}

beforeEach(() => {
  resetPageCheckLimits();
  const store = (globalThis as { __twinFinderMemory?: Record<string, unknown> }).__twinFinderMemory;
  if (store) {
    (store.submissions as Map<string, unknown>).clear();
    (store.contacts as Map<string, unknown>).clear();
    (store.matches as Map<string, unknown>).clear();
    (store.feedback as Map<string, unknown>).clear();
    (store.closestMatches as Map<string, unknown>).clear();
    store.reports = [];
    store.closestPicks = [];
    store.closestReports = [];
  }
});

describe("matching service (demo store)", () => {
  it("waits while the twin hasn't signed up", async () => {
    expect(await createSubmission("demo-alex", you(true))).toEqual({ ok: true });
    expect((await getStatusView("demo-alex")).state).toBe("searching");
  });

  it("refuses a second submission", async () => {
    await createSubmission("demo-alex", you(true));
    expect((await createSubmission("demo-alex", you(true))).ok).toBe(false);
  });

  it("reveals a strong mutual match immediately when both consented", async () => {
    await createSubmission("demo-alex", you(true));
    await createSubmission("demo-sam", twin(true));

    const alex = await getStatusView("demo-alex");
    const sam = await getStatusView("demo-sam");
    expect(alex.state).toBe("revealed");
    expect(sam.state).toBe("revealed");
    if (alex.state !== "revealed" || sam.state !== "revealed") return;
    expect(alex.score).toBe(100);
    expect(alex.code).toBe(sam.code);
    expect(alex.contacts.map((c) => c.display)).toEqual(["twin_test"]);
    expect(sam.contacts.map((c) => c.display)).toEqual(["@you.test"]);
    expect(alex.note).toBe("hi!");
  });

  it("asks both to accept when one didn't consent to auto-reveal", async () => {
    await createSubmission("demo-alex", you(true));
    await createSubmission("demo-sam", twin(false));

    const pending = await getStatusView("demo-alex");
    expect(pending.state).toBe("pending");
    if (pending.state !== "pending") return;
    // No contacts leak while pending.
    expect(JSON.stringify(pending)).not.toContain("twin_test");

    await acceptMatch("demo-alex", pending.matchId);
    const waiting = await getStatusView("demo-alex");
    expect(waiting.state === "pending" && waiting.iAccepted).toBe(true);

    await acceptMatch("demo-sam", pending.matchId);
    expect((await getStatusView("demo-alex")).state).toBe("revealed");
  });

  it("turns auto-reveal off when the twin card was typed in by hand", async () => {
    await createSubmission("demo-alex", { ...you(true), ocrText: "" });
    await createSubmission("demo-sam", twin(true));
    expect((await getStatusView("demo-sam")).state).toBe("pending");
  });

  it("sends both back to searching after a decline, and never rematches the pair", async () => {
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-sam", twin(false));
    const view = await getStatusView("demo-sam");
    if (view.state !== "pending") throw new Error("expected pending");

    await declineMatch("demo-sam", view.matchId);
    expect((await getStatusView("demo-alex")).state).toBe("searching");
    expect((await getStatusView("demo-sam")).state).toBe("searching");
  });

  it("explains a one-way match to the person whose own card points elsewhere", async () => {
    await createSubmission("demo-alex", you(false));
    // Sam fits Alex's card (age, sign, city and join date), but Sam's own card is about someone else.
    await createSubmission("demo-sam", { ...twin(false), twin: { ...twin(false).twin, age: 40 } });

    const alex = await getStatusView("demo-alex");
    const sam = await getStatusView("demo-sam");
    if (alex.state !== "pending" || sam.state !== "pending") throw new Error("expected pending");
    expect(alex.kind).toBe("one_way");
    expect(alex.fit).toBe("mine");
    expect(sam.fit).toBe("theirs");
    // Sam sees how they fit Alex's card, not a row of misses from their own card.
    expect(sam.checks.length).toBeGreaterThan(0);
    expect(sam.checks.every((c) => c.ok)).toBe(true);
    // Connection-card facts mean nothing when the cards describe different pairs.
    expect(alex.checks.map((c) => c.label)).not.toContain("Artist path");
    expect(sam.checks.map((c) => c.label)).not.toContain("Artist path");
  });

  it("matches a one-way twin who left their join date blank, on their next visit", async () => {
    await createSubmission("demo-alex", you(false));
    // Sam fits Alex's card (age, sign, same city) but gave no join date, and Sam's
    // card is about someone else. Inserted directly, as if it predates the rule.
    await getRepo().insertSubmission({
      userId: "demo-sam",
      self: { age: 26, sign: "gemini", city: BRUSSELS_CITY, joinYear: null, joinMonth: null, listenTime: null },
      twin: { ...youCard, age: 40, sign: "aries" },
      editedFields: [],
      autoReveal: false,
      contactNote: null,
      ocrRaw: {},
    });

    const sam = await getStatusView("demo-sam");
    if (sam.state !== "pending") throw new Error("expected pending");
    expect(sam.kind).toBe("one_way");
    expect(sam.fit).toBe("theirs");
    // Sam sees the join date Alex's card gives, to check it's really them.
    expect(sam.checks).toContainEqual({ label: "Joined", value: "June 2019 (not confirmed)", ok: false });
    expect((await getStatusView("demo-alex")).state).toBe("pending");
  });

  it("gives admins an overview of matches without anyone's contacts", async () => {
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-sam", twin(false));
    const overview = await getAdminOverview();
    expect(overview.submissions).toEqual({ searching: 0, matched: 2 });
    expect(overview.matches.pending).toBe(1);
    expect(overview.closest).toEqual({ optedIn: 0, matches: { active: 0, ended: 0, reported: 0 } });
    expect(overview.recent).toHaveLength(1);
    expect(overview.recent[0]).toMatchObject({ kind: "mutual", status: "pending", accepted: [false, false] });
    expect(overview.recent[0].checks.length).toBeGreaterThan(0);
    const text = JSON.stringify(overview);
    expect(text).not.toContain("@you.test");
    expect(text).not.toContain("twin_test");
  });

  it("only treats listed emails as admins", () => {
    vi.stubEnv("ADMIN_EMAILS", " Admin@Example.com , other@example.com");
    try {
      expect(isAdminEmail("admin@example.com")).toBe(true);
      expect(isAdminEmail("ADMIN@example.com ")).toBe(true);
      expect(isAdminEmail("someone@example.com")).toBe(false);
      expect(isAdminEmail(null)).toBe(false);
      vi.stubEnv("ADMIN_EMAILS", "");
      expect(isAdminEmail("admin@example.com")).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("won't accept a match after it expired, and frees both sides", async () => {
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-sam", twin(false));
    const view = await getStatusView("demo-alex");
    if (view.state !== "pending") throw new Error("expected pending");

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
      expect((await acceptMatch("demo-alex", view.matchId)).ok).toBe(false);
      expect((await getStatusView("demo-sam")).state).toBe("searching");
    } finally {
      vi.useRealTimers();
    }
  });

  it("frees the partner when a user deletes their data", async () => {
    await createSubmission("demo-alex", you(true));
    await createSubmission("demo-sam", twin(true));
    await deleteUserData("demo-sam");
    expect((await getStatusView("demo-sam")).state).toBe("none");
    expect((await getStatusView("demo-alex")).state).toBe("searching");
  });

  it("finds the twin once someone fixes a wrong birthday in Settings", async () => {
    await createSubmission("demo-alex", you(false));
    // Sam's own card is about someone else, so only Alex's card can connect them,
    // and Sam typed the wrong birthday (a year off), so it doesn't fit.
    const samCard = { ...twin(false).twin, age: 40 };
    await createSubmission("demo-sam", { ...twin(false), twin: samCard, self: { ...twin(false).self, birthDate: "1999-06-02" } });
    expect((await getStatusView("demo-sam")).state).toBe("searching");

    const fixed = { ...twin(false).self, birthDate: "2000-06-02" };
    expect(await updateSelfDetails("demo-sam", fixed)).toEqual({ ok: true });
    const alex = await getStatusView("demo-alex");
    expect(alex.state).toBe("pending");
    if (alex.state === "pending") expect(alex.fit).toBe("mine");
    expect((await getStatusView("demo-sam")).state).toBe("pending");
    expect((await getSelfDetailsView("demo-sam"))?.self.age).toBe(26);
  });

  it("keeps the age when no birthday is given, and limits how often details change", async () => {
    await createSubmission("demo-alex", you(false));
    const base = { ...you(false).self, birthDate: null };
    // Saving the same details isn't a change.
    expect(await updateSelfDetails("demo-alex", base)).toEqual({ ok: true });
    expect((await getSelfDetailsView("demo-alex"))?.changesLeft).toBe(3);

    for (const listenTime of ["morning", "night", "afternoon"] as const) {
      expect((await updateSelfDetails("demo-alex", { ...base, listenTime })).ok).toBe(true);
    }
    const view = await getSelfDetailsView("demo-alex");
    expect(view?.changesLeft).toBe(0);
    expect(view?.self).toMatchObject({ age: 25, sign: "sagittarius", listenTime: "afternoon" });
    expect((await updateSelfDetails("demo-alex", { ...base, listenTime: "evening" })).ok).toBe(false);
  });

  it("takes someone out of closest users if their fixed age is under 18", async () => {
    await createSubmission("demo-alex", you(false));
    await setClosestOptIn("demo-alex", true);
    const result = await updateSelfDetails("demo-alex", { ...you(false).self, birthDate: "2010-01-01" });
    expect(result.ok).toBe(true);
    const status = await getStatusView("demo-alex");
    if (status.state !== "searching") throw new Error("expected searching");
    expect(status.closest).toMatchObject({ allowed: false, on: false });
  });

  it("matches someone that two people's cards describe", async () => {
    // Alex's and Robin's cards both describe Sam; Sam's own card is about someone else.
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-robin", { ...you(false), contacts: [{ platform: "discord", handle: "robin_test", isPreferred: true }] });
    await createSubmission("demo-sam", { ...twin(false), twin: { ...twin(false).twin, age: 40 } });
    const sam = await getStatusView("demo-sam");
    expect(sam.state).toBe("pending");
    if (sam.state === "pending") expect(sam.fit).toBe("theirs");
  });

  it("frees an overdue match on anyone's visit, not just theirs", async () => {
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-sam", twin(false));
    // Robin fits nobody here.
    await createSubmission("demo-robin", {
      ...you(false),
      self: { ...you(false).self, birthDate: "1990-01-01", sign: "capricorn" },
      twin: { ...you(false).twin, age: 60 },
    });

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
      await getStatusView("demo-robin");
      expect(await getRepo().getActiveMatchForUser("demo-alex")).toBeNull();
      expect((await getRepo().getSubmissionByUser("demo-sam"))?.status).toBe("searching");
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes an overdue match only once when several visits race", async () => {
    await createSubmission("demo-alex", you(false));
    await createSubmission("demo-sam", twin(false));
    const match = await getRepo().getActiveMatchForUser("demo-alex");
    expect(match).not.toBeNull();
    const transition = vi.spyOn(getRepo(), "transitionMatch");

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 15 * 24 * 60 * 60 * 1000);
      // Each server instance runs its own expiry check, so they can find the same match at once.
      await Promise.all([expireOverdueMatches(), expireOverdueMatches(), expireOverdueMatches()]);
      const tries = transition.mock.calls.filter(([id]) => id === match!.id).length;
      const won = (await Promise.all(transition.mock.results.map((r) => r.value))).filter(Boolean);
      expect(tries).toBeGreaterThan(1);
      expect(won).toHaveLength(1);
      expect((await getRepo().getMatch(match!.id))?.status).toBe("expired");
    } finally {
      vi.useRealTimers();
      transition.mockRestore();
    }
  });

  it("re-runs matching for people who signed up before a rule change", async () => {
    const repo = getRepo();
    // Inserted directly, so no matching ran for either.
    await repo.insertSubmission({
      userId: "demo-alex",
      self: { age: 25, sign: "sagittarius", city: ISTANBUL_CITY, joinYear: 2015, joinMonth: 10, listenTime: "evening" },
      twin: youCard,
      editedFields: [],
      autoReveal: false,
      contactNote: null,
      ocrRaw: {},
    });
    await repo.insertSubmission({
      userId: "demo-sam",
      self: { age: 26, sign: "gemini", city: BRUSSELS_CITY, joinYear: 2019, joinMonth: 6, listenTime: "afternoon" },
      twin: { ...youCard, age: 40, sign: "aries" },
      editedFields: [],
      autoReveal: false,
      contactNote: null,
      ocrRaw: {},
    });
    expect(await rematchSearching()).toBe(1);
    expect(await rematchSearching()).toBe(0);
    expect((await getRepo().getSubmissionByUser("demo-sam"))?.status).toBe("matched");
  });

  it("lets people change their contacts, and their match sees the new ones", async () => {
    await createSubmission("demo-alex", you(true));
    await createSubmission("demo-sam", twin(true));
    const result = await updateContacts("demo-sam", {
      contacts: [
        { platform: "discord", handle: "twin_test", isPreferred: false },
        { platform: "instagram", handle: "@sam.new", isPreferred: true },
      ],
      contactNote: "new note",
    });
    expect(result).toEqual({ ok: true });
    const alex = await getStatusView("demo-alex");
    if (alex.state !== "revealed") throw new Error("expected revealed");
    expect(alex.contacts.map((c) => c.display)).toEqual(["@sam.new", "twin_test"]);
    expect(alex.note).toBe("new note");
    expect((await getContactsView("demo-sam"))?.contacts).toHaveLength(2);
    expect((await updateContacts("demo-sam", { contacts: [{ platform: "x", handle: "way_too_long_for_x_handles", isPreferred: true }], contactNote: null })).ok).toBe(false);
  });

  it("doesn't look for the twin again on every refresh", async () => {
    await createSubmission("demo-alex", you(false));
    await getStatusView("demo-alex");
    const repo = getRepo();
    const findCandidates = vi.spyOn(repo, "findCandidates");
    try {
      await getStatusView("demo-alex");
      await getStatusView("demo-alex");
      expect(findCandidates).not.toHaveBeenCalled();
      // A twin signing up is still matched straight away, by their own sign-up.
      await createSubmission("demo-sam", twin(false));
      expect((await getStatusView("demo-alex")).state).toBe("pending");
    } finally {
      findCandidates.mockRestore();
    }
  });

  it("rejects an invalid contact handle", async () => {
    const result = await createSubmission("demo-alex", {
      ...you(true),
      contacts: [{ platform: "x", handle: "way_too_long_for_x_handles", isPreferred: true }],
    });
    expect(result.ok).toBe(false);
  });
});
