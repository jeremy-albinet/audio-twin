import "server-only";
import { randomInt } from "node:crypto";
import { cache } from "react";
import { getCityById, resolveCity } from "@/lib/cities";
import {
  APP_NAME,
  MATCH_EXPIRY_DAYS,
  MAX_EDITS_FOR_AUTO_REVEAL,
  MAX_SELF_CHANGES,
  WRAPPED_REFERENCE_DATE,
} from "@/lib/constants";
import { CLOSEST_MIN_AGE } from "@/lib/closest";
import { contactDisplay, contactUrl, normalizeHandle, PLATFORMS, type Contact } from "@/lib/contacts";
import {
  acceptsMatch,
  buildChecks,
  buildFirstMessage,
  compareDirection,
  generateMatchCode,
  initialMatchStatus,
  pickBestCandidate,
  type MatchCheck,
} from "@/lib/matching";
import { computeEditedFields, parseTwinCardText } from "@/lib/ocr/parse";
import type {
  ClosestMatchStatus,
  Match,
  MatchKind,
  MatchStatus,
  SelfDetails,
  Submission,
  SubmissionStatus,
  TwinCard,
} from "@/lib/types";
import type { ContactsUpdateInput, SelfUpdateInput, SubmissionInput } from "@/lib/validation";
import { ageAt, parseBirthDate } from "@/lib/zodiac";
import { getClosestSummary, type ClosestSummary } from "./closest";
import { getRepo } from "./repo";

export type Result = { ok: true } | { ok: false; error: string };

// ---------------------------------------------------------------- submitting

export async function createSubmission(userId: string, input: SubmissionInput): Promise<Result> {
  const repo = getRepo();
  if (await repo.getSubmissionByUser(userId)) {
    return { ok: false, error: "You've already submitted. Delete your data in Settings to start over." };
  }

  const twinCity = getCityById(input.twin.cityId);
  const selfCity = getCityById(input.self.cityId);
  if (!twinCity || !selfCity) return { ok: false, error: "Please pick both cities from the suggestions." };

  const birth = parseBirthDate(input.self.birthDate);
  if (!birth) return { ok: false, error: "That birthday doesn't look right." };
  const age = ageAt(birth, WRAPPED_REFERENCE_DATE);
  if (age < 13 || age > 99) return { ok: false, error: "You need to be at least 13 to use this app." };

  const contacts: Contact[] = [];
  for (const c of input.contacts) {
    const handle = normalizeHandle(c.platform, c.handle);
    if (!handle) return { ok: false, error: `That ${PLATFORMS[c.platform].label} handle doesn't look right.` };
    contacts.push({ platform: c.platform, handle, isPreferred: c.isPreferred });
  }
  if (!contacts.some((c) => c.isPreferred)) contacts[0].isPreferred = true;

  // Re-parse the OCR text here rather than trusting the browser's edit list.
  const parsed = parseTwinCardText(input.ocrText, input.twin.lang);
  // The language we recognised wins over the picker: it decides which genres compare.
  const twin: TwinCard = { ...input.twin, city: twinCity, lang: parsed.lang ?? input.twin.lang };
  const ocrCity = parsed.locationText ? resolveCity(parsed.locationText) : null;
  const editedFields = computeEditedFields(parsed, twin, ocrCity?.id);

  await repo.replaceContacts(userId, contacts);
  const submission = await repo.insertSubmission({
    userId,
    self: {
      age,
      sign: input.self.sign,
      city: selfCity,
      joinYear: input.self.joinYear,
      joinMonth: input.self.joinMonth,
      listenTime: input.self.listenTime,
    },
    twin,
    editedFields,
    autoReveal: input.autoRevealConsent && editedFields.length <= MAX_EDITS_FOR_AUTO_REVEAL,
    contactNote: input.contactNote || null,
    ocrRaw: { text: input.ocrText.slice(0, 5000), parsed },
  });

  await runMatching(submission.id);
  return { ok: true };
}

// ---------------------------------------------------------------- your details

export interface SelfDetailsView {
  self: SelfDetails;
  changesLeft: number;
}

/** One read of your own card per page render (Settings shows it in two sections). Read-only views only. */
const readMine = cache((userId: string) => getRepo().getSubmissionByUser(userId));

export async function getSelfDetailsView(userId: string): Promise<SelfDetailsView | null> {
  const mine = await readMine(userId);
  if (!mine) return null;
  // The database keeps the city without its region; the dataset has it.
  const city = getCityById(mine.self.city.id) ?? mine.self.city;
  return { self: { ...mine.self, city }, changesLeft: Math.max(0, MAX_SELF_CHANGES - mine.selfChanges) };
}

/**
 * Settings: fix your own details (a wrong birthday means your twin's card never
 * fits you). The twin card stays: it's what Spotify said. A few changes only,
 * so nobody cycles through birthdays to fish for other people's cards.
 */
export async function updateSelfDetails(userId: string, input: SelfUpdateInput): Promise<Result> {
  const repo = getRepo();
  const mine = await repo.getSubmissionByUser(userId);
  if (!mine) return { ok: false, error: "Add your twin card first." };
  const city = getCityById(input.cityId);
  if (!city) return { ok: false, error: "Please pick your city from the suggestions." };

  let age = mine.self.age;
  if (input.birthDate) {
    const birth = parseBirthDate(input.birthDate);
    if (!birth) return { ok: false, error: "That birthday doesn't look right." };
    age = ageAt(birth, WRAPPED_REFERENCE_DATE);
    if (age < 13 || age > 99) return { ok: false, error: "You need to be at least 13 to use this app." };
  }
  const self: SelfDetails = {
    age,
    sign: input.sign,
    city,
    joinYear: input.joinYear,
    joinMonth: input.joinMonth,
    listenTime: input.listenTime,
  };
  const before = mine.self;
  const unchanged =
    self.age === before.age &&
    self.sign === before.sign &&
    self.city.id === before.city.id &&
    self.joinYear === before.joinYear &&
    self.joinMonth === before.joinMonth &&
    self.listenTime === before.listenTime;
  if (unchanged) return { ok: true };
  if (mine.selfChanges >= MAX_SELF_CHANGES) {
    return {
      ok: false,
      error: `You've already changed your details ${MAX_SELF_CHANGES} times. To change them again, delete your data below and start over.`,
    };
  }

  await repo.updateSelf(mine.id, self, mine.selfChanges + 1);
  // Closest users are for adults only.
  if (mine.closestOptIn && age < CLOSEST_MIN_AGE) {
    await repo.setClosestOptIn(mine.id, false);
    await repo.deleteClosestPicksFor(mine.id);
  }
  // Look for the twin again straight away. A match you already have stays as it is.
  if (mine.status === "searching") await runMatching(mine.id);
  return { ok: true };
}

// ---------------------------------------------------------------- your contacts

export interface ContactsView {
  contacts: Contact[];
  note: string | null;
}

export async function getContactsView(userId: string): Promise<ContactsView | null> {
  const repo = getRepo();
  const mine = await readMine(userId);
  if (!mine) return null;
  return { contacts: await repo.getContacts(userId), note: mine.contactNote };
}

/** Settings: change how your match reaches you. A match who can already see them sees the new ones. */
export async function updateContacts(userId: string, input: ContactsUpdateInput): Promise<Result> {
  const repo = getRepo();
  const mine = await repo.getSubmissionByUser(userId);
  if (!mine) return { ok: false, error: "Add your twin card first." };
  const contacts: Contact[] = [];
  for (const c of input.contacts) {
    const handle = normalizeHandle(c.platform, c.handle);
    if (!handle) return { ok: false, error: `That ${PLATFORMS[c.platform].label} handle doesn't look right.` };
    contacts.push({ platform: c.platform, handle, isPreferred: c.isPreferred });
  }
  if (!contacts.some((c) => c.isPreferred)) contacts[0].isPreferred = true;
  await repo.replaceContacts(userId, contacts);
  await repo.setContactNote(mine.id, input.contactNote || null);
  return { ok: true };
}

// ---------------------------------------------------------------- matching

const MAX_MATCH_ATTEMPTS = 5;

/** Finds and records a match for one searching submission. Safe to call any time. */
export async function runMatching(submissionId: string, loaded?: Submission): Promise<Match | null> {
  const repo = getRepo();
  // A caller that just read the submission can pass it in, saving a query.
  const subject = loaded?.id === submissionId ? loaded : await repo.getSubmission(submissionId);
  if (!subject || subject.status !== "searching") return null;

  let pool = await candidatesFor(subject);

  // Each turned-down candidate costs another candidate query, and a busy
  // age + sign bucket can hold hundreds of people. Stop after a few: the next
  // visit, sign-up or ended match looks again.
  // ponytail: fixed cap; batch the candidates' pools in one query if matches get missed.
  for (let attempt = 0; attempt < MAX_MATCH_ATTEMPTS && pool.length > 0; attempt++) {
    const best = pickBestCandidate(subject, pool);
    if (!best) return null;
    // They must want me too: not torn between me and someone else, and nobody better for them.
    if (!acceptsMatch(best.submission, subject, await candidatesFor(best.submission))) {
      pool = pool.filter((c) => c.id !== best.submission.id);
      continue;
    }
    // Claim both sides atomically so two concurrent sign-ups can't grab the same twin.
    if (!(await repo.transitionSubmission(best.submission.id, "searching", "matched"))) {
      pool = pool.filter((c) => c.id !== best.submission.id);
      continue;
    }
    if (!(await repo.transitionSubmission(subject.id, "searching", "matched"))) {
      // Someone else matched the subject first. Release the claimed twin and
      // let it look again, or it would sit unmatched until something else happens.
      await repo.setSubmissionStatus(best.submission.id, "searching");
      await runMatching(best.submission.id);
      return null;
    }
    const expiresAt = new Date(Date.now() + MATCH_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
    return repo.insertMatch({
      subA: subject.id,
      subB: best.submission.id,
      userA: subject.userId,
      userB: best.submission.userId,
      score: best.score,
      kind: best.kind,
      code: generateMatchCode(() => randomInt(0, 1_000_000) / 1_000_000),
      status: initialMatchStatus(best.kind, best.score, subject, best.submission),
      aAccepted: false,
      bAccepted: false,
      expiresAt,
    });
  }
  return null;
}

/** Searching submissions that could match this one, minus anyone they've been matched with before. */
async function candidatesFor(subject: Submission): Promise<Submission[]> {
  const repo = getRepo();
  const [past, pool] = await Promise.all([repo.pastPartnerIds(subject.id), repo.findCandidates(subject)]);
  const skip = new Set(past);
  return pool.filter((c) => !skip.has(c.id));
}

// Page views run these checks, but they don't need to run on every view: under
// load each one is another query against a small database. These limits are
// per server instance (a few instances run at once), which is plenty.
const EXPIRY_CHECK_EVERY_MS = 60_000;
const RECHECK_TWIN_EVERY_MS = 10 * 60_000;
let lastExpiryCheck = 0;
const lastTwinCheck = new Map<string, number>();

/** Tests: forget when the checks above last ran. */
export function resetPageCheckLimits(): void {
  lastExpiryCheck = 0;
  lastTwinCheck.clear();
}

/** Expires overdue matches, at most once a minute on this instance. */
async function expireOverdueMatchesNow(): Promise<void> {
  if (Date.now() - lastExpiryCheck < EXPIRY_CHECK_EVERY_MS) return;
  await expireOverdueMatches();
}

/**
 * A status visit looks for the twin again, at most every ten minutes per
 * person. A twin who signs up is matched by their own sign-up straight away,
 * so this only catches stragglers; refreshing the page shouldn't query again.
 */
function twinCheckDue(submissionId: string): boolean {
  const now = Date.now();
  if (now - (lastTwinCheck.get(submissionId) ?? 0) < RECHECK_TWIN_EVERY_MS) return false;
  if (lastTwinCheck.size > 10_000) lastTwinCheck.clear();
  lastTwinCheck.set(submissionId, now);
  return true;
}

/**
 * Closes pending matches whose time ran out, so both people search again.
 * Runs on any visit, not only theirs: otherwise someone who never comes back
 * keeps their match, and anyone else's twin among them, stuck.
 */
export async function expireOverdueMatches(): Promise<number> {
  lastExpiryCheck = Date.now();
  const overdue = await getRepo().listOverdueMatches(new Date().toISOString(), 20);
  for (const match of overdue) await closeMatch(match, "expired");
  return overdue.length;
}

/**
 * Admin: looks for a match for every searching submission that has a
 * possible one. Picks up people who signed up before a matching-rule change
 * and haven't been back since. Returns how many new matches were made.
 */
export async function rematchSearching(): Promise<number> {
  const repo = getRepo();
  await expireOverdueMatches();
  const searching = await repo.listSearchingSubmissions();
  // Only age + sign pairs can match, so bucket on them instead of comparing everyone.
  const key = (age: number, sign: string) => `${age}:${sign}`;
  const bySelf = new Map<string, Submission[]>();
  const byCard = new Map<string, Submission[]>();
  for (const sub of searching) {
    bySelf.set(key(sub.self.age, sub.self.sign), [...(bySelf.get(key(sub.self.age, sub.self.sign)) ?? []), sub]);
    byCard.set(key(sub.twin.age, sub.twin.sign), [...(byCard.get(key(sub.twin.age, sub.twin.sign)) ?? []), sub]);
  }
  let made = 0;
  for (const sub of searching) {
    const nearby = [...(bySelf.get(key(sub.twin.age, sub.twin.sign)) ?? []), ...(byCard.get(key(sub.self.age, sub.self.sign)) ?? [])];
    if (!pickBestCandidate(sub, nearby)) continue;
    // runMatching reads everything fresh, so earlier matches in this loop are respected.
    if (await runMatching(sub.id)) made++;
  }
  return made;
}

/** Ends a match and sends both people back to searching (each may match someone new). */
async function closeMatch(match: Match, status: "declined" | "expired" | "reported"): Promise<void> {
  const repo = getRepo();
  // Many visitors can find the same overdue match at once; only the first one closes it.
  if (!(await repo.transitionMatch(match.id, match.status, status))) return;
  await repo.setSubmissionStatus(match.subA, "searching");
  await repo.setSubmissionStatus(match.subB, "searching");
  await runMatching(match.subA);
  await runMatching(match.subB);
}

// ---------------------------------------------------------------- status page

export interface ContactView {
  platform: string;
  label: string;
  display: string;
  url: string | null;
  isPreferred: boolean;
  sensitive: boolean;
}

interface MatchBase {
  matchId: string;
  kind: MatchKind;
  /**
   * Whose Wrapped card describes the other person: both (mutual), only mine,
   * or only theirs (a one-way match seen by the person their card describes).
   */
  fit: "both" | "mine" | "theirs";
  score: number;
  checks: MatchCheck[];
  myCard: TwinCard;
  closest: ClosestSummary;
}

export type StatusView =
  | { state: "none" }
  | { state: "searching"; submittedAt: string; autoReveal: boolean; myCard: TwinCard; closest: ClosestSummary }
  | (MatchBase & { state: "pending"; iAccepted: boolean; expiresAt: string })
  | (MatchBase & {
      state: "revealed";
      code: string;
      contacts: ContactView[];
      note: string | null;
      firstMessage: string;
    });

/** Someone's contacts as their match sees them, preferred first. Only call once they're revealed to the viewer. */
export async function contactViews(userId: string): Promise<ContactView[]> {
  return (await getRepo().getContacts(userId))
    .sort((a, b) => Number(b.isPreferred) - Number(a.isPreferred))
    .map((c) => ({
      platform: c.platform,
      label: PLATFORMS[c.platform].label,
      display: contactDisplay(c),
      url: contactUrl(c),
      isPreferred: c.isPreferred,
      sensitive: Boolean(PLATFORMS[c.platform].sensitive),
    }));
}

export async function getStatusView(userId: string): Promise<StatusView> {
  const repo = getRepo();
  // Each query is a round trip to the database, so run the independent ones together.
  const [loaded] = await Promise.all([repo.getSubmissionByUser(userId), expireOverdueMatchesNow()]);
  if (!loaded) return { state: "none" };
  let mine = loaded;

  // Doesn't depend on the twin match, so it loads while matching runs.
  const closestSummary = getClosestSummary(mine);
  closestSummary.catch(() => {}); // Awaited below; this only stops an early return leaving it unhandled.
  // Someone still searching has no match (a match marks both people matched), so skip the lookup.
  let match = mine.status === "matched" ? await repo.getActiveMatchForUser(userId) : null;
  if (match?.status === "pending" && new Date(match.expiresAt).getTime() < Date.now()) {
    await closeMatch(match, "expired");
    match = await repo.getActiveMatchForUser(userId);
  }

  if (!match) {
    if (mine.status === "matched") {
      // The match ended (the other side deleted their data, or it expired): search again.
      await repo.setSubmissionStatus(mine.id, "searching");
      mine = { ...mine, status: "searching" };
      lastTwinCheck.delete(mine.id);
    }
    // Look again now and then, so a twin who signed up since (or a submission
    // that only fits after a matching-rule change) is picked up.
    if (twinCheckDue(mine.id)) match = await runMatching(mine.id, mine);
  }
  const closest = await closestSummary;
  const searching = () =>
    ({ state: "searching", submittedAt: mine.createdAt, autoReveal: mine.autoReveal, myCard: mine.twin, closest }) as const;
  if (!match) return searching();

  const iAmA = match.userA === userId;
  const other = await repo.getSubmission(iAmA ? match.subB : match.subA);
  if (!other) return searching();

  const fit: MatchBase["fit"] =
    match.kind === "mutual" ? "both" : compareDirection(other.self, mine.twin).hardPass ? "mine" : "theirs";
  // The card that links the two of us. In a one-way match my own card may point
  // to someone else, so the checks and first message come from theirs; its facts
  // describe me, so nothing new about them is revealed.
  const linkingCard = fit === "theirs" ? other.twin : mine.twin;
  const base: MatchBase = {
    matchId: match.id,
    kind: match.kind,
    fit,
    score: match.score,
    checks: fit === "theirs" ? buildChecks(other.twin, mine, false) : buildChecks(mine.twin, other, fit === "both"),
    myCard: mine.twin,
    closest,
  };

  if (match.status === "pending") {
    return { ...base, state: "pending", iAccepted: iAmA ? match.aAccepted : match.bAccepted, expiresAt: match.expiresAt };
  }

  const contacts = await contactViews(other.userId);

  return {
    ...base,
    state: "revealed",
    code: match.code,
    contacts,
    note: other.contactNote,
    firstMessage: buildFirstMessage(linkingCard, match.code, APP_NAME),
  };
}

// ---------------------------------------------------------------- match actions

async function loadOwnMatch(userId: string, matchId: string): Promise<Match | null> {
  const match = await getRepo().getMatch(matchId);
  return match && (match.userA === userId || match.userB === userId) ? match : null;
}

export async function acceptMatch(userId: string, matchId: string): Promise<Result> {
  const match = await loadOwnMatch(userId, matchId);
  if (!match || match.status !== "pending") return { ok: false, error: "This match is no longer available." };
  if (new Date(match.expiresAt).getTime() < Date.now()) {
    await closeMatch(match, "expired");
    return { ok: false, error: "This match expired." };
  }
  const iAmA = match.userA === userId;
  const aAccepted = iAmA ? true : match.aAccepted;
  const bAccepted = iAmA ? match.bAccepted : true;
  await getRepo().updateMatch(match.id, {
    aAccepted,
    bAccepted,
    ...(aAccepted && bAccepted ? { status: "revealed" as const } : {}),
  });
  return { ok: true };
}

/** "Not interested" on a pending match, or "Unmatch" on a revealed one. The other side is never told. */
export async function declineMatch(userId: string, matchId: string): Promise<Result> {
  const match = await loadOwnMatch(userId, matchId);
  if (!match || (match.status !== "pending" && match.status !== "revealed")) {
    return { ok: false, error: "This match is no longer available." };
  }
  await closeMatch(match, "declined");
  return { ok: true };
}

export async function reportMatch(userId: string, matchId: string, reason: string): Promise<Result> {
  const match = await loadOwnMatch(userId, matchId);
  if (!match) return { ok: false, error: "This match is no longer available." };
  await getRepo().insertReport(match.id, userId, reason.slice(0, 500));
  if (match.status === "pending" || match.status === "revealed") await closeMatch(match, "reported");
  return { ok: true };
}

export async function giveFeedback(userId: string, matchId: string, wasTwin: boolean): Promise<Result> {
  const match = await loadOwnMatch(userId, matchId);
  if (!match) return { ok: false, error: "This match is no longer available." };
  await getRepo().upsertFeedback(match.id, userId, wasTwin);
  return { ok: true };
}

export async function deleteUserData(userId: string): Promise<void> {
  const repo = getRepo();
  const match = await repo.getActiveMatchForUser(userId);
  const partnerSub = match ? (match.userA === userId ? match.subB : match.subA) : null;
  await repo.deleteUser(userId);
  if (partnerSub) {
    await repo.setSubmissionStatus(partnerSub, "searching");
    await runMatching(partnerSub);
  }
}

export async function hasSubmission(userId: string): Promise<boolean> {
  return Boolean(await getRepo().getSubmissionByUser(userId));
}

// ---------------------------------------------------------------- demo only

/** Demo mode: create the twin that the user's card describes, so they can see a match. */
export async function simulateTwin(userId: string): Promise<Result> {
  const repo = getRepo();
  const mine = await repo.getSubmissionByUser(userId);
  if (!mine) return { ok: false, error: "Submit your twin card first." };
  if (mine.status !== "searching") return { ok: false, error: "You already have a match." };

  const twinUserId = `demo-twin-${mine.id.slice(0, 8)}-${Date.now()}`;
  await repo.replaceContacts(twinUserId, [
    { platform: "instagram", handle: "your.audio.twin", isPreferred: true },
    { platform: "discord", handle: "audiotwin", isPreferred: false },
  ]);
  const created: Submission = await repo.insertSubmission({
    userId: twinUserId,
    self: {
      age: mine.twin.age,
      sign: mine.twin.sign,
      city: mine.twin.city,
      joinYear: mine.twin.joinYear,
      joinMonth: mine.twin.joinMonth,
      listenTime: mine.twin.listenTime,
    },
    twin: {
      ...mine.twin,
      age: mine.self.age,
      sign: mine.self.sign,
      city: mine.self.city,
      joinYear: mine.self.joinYear,
      joinMonth: mine.self.joinMonth,
      listenTime: mine.self.listenTime,
    },
    editedFields: [],
    autoReveal: true,
    contactNote: "DM me on Insta, I check it way more 🎧",
    ocrRaw: null,
  });
  await runMatching(created.id);
  return { ok: true };
}

// ---------------------------------------------------------------- admin

export interface AdminMatchView {
  id: string;
  kind: MatchKind;
  status: MatchStatus;
  score: number;
  createdAt: string;
  expiresAt: string;
  accepted: [boolean, boolean];
  /** Each side's card: where it says the twin is, and how many fields the person changed. */
  cards: Array<{ place: string; age: number; sign: TwinCard["sign"]; edits: number } | null>;
  /** Why the matcher paired them, from the card that links the two. */
  checks: MatchCheck[];
}

export interface AdminOverview {
  submissions: Record<SubmissionStatus, number>;
  matches: Record<MatchStatus, number>;
  /** "Not Twin" closest matches: who turned it on, and matches by status. */
  closest: { optedIn: number; matches: Record<ClosestMatchStatus, number> };
  recent: AdminMatchView[];
}

/**
 * Match overview for the admin page. Callers must check the user is an admin.
 * Leaves out contacts, notes and accounts: the privacy policy shows contacts
 * to one person only, the match.
 */
export async function getAdminOverview(limit = 100): Promise<AdminOverview> {
  const repo = getRepo();
  const [counts, matches] = await Promise.all([repo.countOverview(), repo.listRecentMatches(limit)]);
  const recent = await Promise.all(
    matches.map(async (match): Promise<AdminMatchView> => {
      const [a, b] = await Promise.all([repo.getSubmission(match.subA), repo.getSubmission(match.subB)]);
      let checks: MatchCheck[] = [];
      if (a && b) {
        if (match.kind === "mutual") checks = buildChecks(a.twin, b, true);
        else checks = compareDirection(b.self, a.twin).hardPass ? buildChecks(a.twin, b, false) : buildChecks(b.twin, a, false);
      }
      const card = (sub: Submission | null) =>
        sub
          ? {
              place: `${sub.twin.city.name}, ${sub.twin.city.country}`,
              age: sub.twin.age,
              sign: sub.twin.sign,
              edits: sub.editedFields.length,
            }
          : null;
      return {
        id: match.id,
        kind: match.kind,
        status: match.status,
        score: match.score,
        createdAt: match.createdAt,
        expiresAt: match.expiresAt,
        accepted: [match.aAccepted, match.bAccepted],
        cards: [card(a), card(b)],
        checks,
      };
    }),
  );
  return { ...counts, recent };
}
