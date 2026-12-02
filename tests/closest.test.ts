// "Match closest user": scoring, and the pick/match flow against the in-memory (demo) repo.
import { beforeEach, describe, expect, it } from "vitest";
import { closeness, distanceLabel, isClosestCandidate, MAX_OPEN_PICKS } from "@/lib/closest";
import type { SelfDetails, TwinCard } from "@/lib/types";
import {
  endClosestMatch,
  getClosestView,
  pickClosest,
  setClosestOptIn,
  unpickClosest,
} from "@/server/closest";
import { getRepo } from "@/server/repo";
import { getStatusView } from "@/server/service";
import { ANTWERP, ISTANBUL, LEUVEN, twinCard, twinSelf, youCard, youSelf } from "./helpers";

beforeEach(() => {
  const store = (globalThis as { __twinFinderMemory?: Record<string, unknown> }).__twinFinderMemory;
  if (store) {
    for (const key of ["submissions", "contacts", "matches", "feedback", "closestMatches"]) {
      (store[key] as Map<string, unknown>).clear();
    }
    store.reports = [];
    store.closestPicks = [];
    store.closestReports = [];
  }
});

/** A card about someone else entirely, so nobody here is anyone's twin. */
const elsewhere: TwinCard = { ...twinCard, age: 60, sign: "aries", city: ANTWERP, joinYear: null, joinMonth: null };

async function addUser(userId: string, self: SelfDetails, twin: TwinCard, optIn = true) {
  const repo = getRepo();
  await repo.replaceContacts(userId, [{ platform: "instagram", handle: `${userId}.ig`, isPreferred: true }]);
  const sub = await repo.insertSubmission({
    userId,
    self,
    twin,
    editedFields: [],
    autoReveal: false,
    contactNote: null,
    ocrRaw: null,
  });
  if (optIn) await setClosestOptIn(userId, true);
  return sub;
}

/** Close to "your" card (26, Gemini, Brussels) but not a twin: 27, Gemini, Leuven. */
const nearYourCard: SelfDetails = { ...twinSelf, age: 27, city: LEUVEN, joinYear: null, joinMonth: null };

describe("closeness", () => {
  it("scores an exact fit 100 and drops with age, sign and distance", () => {
    expect(closeness(twinSelf, youCard).score).toBe(100);
    const near = closeness(nearYourCard, youCard);
    expect(near.ageOk).toBe(false);
    expect(near.signOk).toBe(true);
    expect(near.score).toBeLessThan(100);
    expect(near.score).toBeGreaterThan(closeness({ ...nearYourCard, sign: "leo" }, youCard).score);
    expect(near.score).toBeGreaterThan(closeness({ ...nearYourCard, city: ISTANBUL }, youCard).score);
  });

  it("lists only adults within a few years of the card's age", () => {
    expect(isClosestCandidate(nearYourCard, youCard)).toBe(true);
    expect(isClosestCandidate({ ...nearYourCard, age: 30 }, youCard)).toBe(false);
    expect(isClosestCandidate({ ...nearYourCard, age: 17 }, { ...youCard, age: 18 })).toBe(false);
    // Three years off, another sign and far away is not close.
    expect(isClosestCandidate({ ...nearYourCard, age: 29, sign: "leo", city: ISTANBUL }, youCard)).toBe(false);
  });

  it("gives distance as a band, never a city", () => {
    expect(distanceLabel(3, "Brussels")).toBe("within 25 km of Brussels");
    expect(distanceLabel(80, "Brussels")).toBe("within 100 km of Brussels");
    expect(distanceLabel(337, "Brussels")).toBe("about 350 km from Brussels");
    expect(distanceLabel(2200, "Brussels")).toBe("over 1,000 km from Brussels");
  });
});

describe("closest users (demo store)", () => {
  it("is off until turned on, and lists only people who turned it on", async () => {
    await addUser("demo-alex", youSelf, youCard, false);
    await addUser("demo-sam", nearYourCard, elsewhere);
    await addUser("demo-robin", { ...nearYourCard, age: 26 }, elsewhere, false);

    expect((await getClosestView("demo-alex")).state).toBe("off");
    await setClosestOptIn("demo-alex", true);
    const view = await getClosestView("demo-alex");
    if (view.state !== "on") throw new Error("expected on");
    expect(view.people).toHaveLength(1);
    expect(view.people[0]).toMatchObject({ age: 27, sign: "gemini", signOk: true, distance: "within 25 km of Brussels" });
    // No contacts, music or city in the list.
    const text = JSON.stringify(view.people);
    expect(text).not.toContain("demo-sam.ig");
    expect(text).not.toContain("Paper Moths");
    expect(text).not.toContain("Leuven");
  });

  it("matches two people who pick each other, and shows contacts only then", async () => {
    await addUser("demo-alex", youSelf, youCard);
    // Sam's own card is close to Alex (24, Sagittarius, Istanbul), so Alex is in Sam's list too.
    const sam = await addUser("demo-sam", nearYourCard, { ...elsewhere, age: 24, sign: "sagittarius", city: ISTANBUL });
    const alex = await getRepo().getSubmissionByUser("demo-alex");

    expect(await pickClosest("demo-alex", sam.id)).toEqual({ ok: true, matched: false });
    const samView = await getClosestView("demo-sam");
    if (samView.state !== "on") throw new Error("expected on");
    expect(samView.pickedMe.map((p) => p.id)).toEqual([alex!.id]);
    expect(samView.people.map((p) => p.id)).not.toContain(alex!.id);
    expect(JSON.stringify(samView)).not.toContain("demo-alex.ig");

    expect(await pickClosest("demo-sam", alex!.id)).toEqual({ ok: true, matched: true });
    const alexView = await getClosestView("demo-alex");
    if (alexView.state !== "on") throw new Error("expected on");
    expect(alexView.matches).toHaveLength(1);
    expect(alexView.matches[0].contacts.map((c) => c.display)).toEqual(["@demo-sam.ig"]);
    expect(alexView.matches[0].code).toMatch(/^CLOSE-\d{4}$/);
    expect(alexView.people).toHaveLength(0);

    // The twin search carries on: a closest match isn't a twin match.
    const status = await getStatusView("demo-alex");
    expect(status.state).toBe("searching");
    if (status.state === "searching") expect(status.closest).toMatchObject({ on: true, matched: 1 });
  });

  it("never lists a pair again after an unmatch", async () => {
    await addUser("demo-alex", youSelf, youCard);
    const sam = await addUser("demo-sam", nearYourCard, elsewhere);
    const alex = (await getRepo().getSubmissionByUser("demo-alex"))!;
    // Alex isn't in Sam's list (Sam's card is about someone else), but Sam can answer Alex's pick.
    expect((await pickClosest("demo-sam", alex.id)).ok).toBe(false);
    await pickClosest("demo-alex", sam.id);
    expect(await pickClosest("demo-sam", alex.id)).toEqual({ ok: true, matched: true });
    const view = await getClosestView("demo-alex");
    if (view.state !== "on") throw new Error("expected on");
    expect((await endClosestMatch("demo-alex", view.matches[0].id)).ok).toBe(true);

    const after = await getClosestView("demo-alex");
    if (after.state !== "on") throw new Error("expected on");
    expect(after.matches).toHaveLength(0);
    expect(after.people).toHaveLength(0);
    expect((await pickClosest("demo-alex", sam.id)).ok).toBe(false);
  });

  it("leaves every list and drops requests when turned off", async () => {
    await addUser("demo-alex", youSelf, youCard);
    const sam = await addUser("demo-sam", nearYourCard, elsewhere);
    await pickClosest("demo-alex", sam.id);
    await setClosestOptIn("demo-sam", false);

    const view = await getClosestView("demo-alex");
    if (view.state !== "on") throw new Error("expected on");
    expect(view.people).toHaveLength(0);
    expect(view.openPicks).toBe(0);
    expect((await pickClosest("demo-alex", sam.id)).ok).toBe(false);
  });

  it("is for adults only", async () => {
    await addUser("demo-alex", { ...youSelf, age: 16 }, youCard, false);
    expect((await setClosestOptIn("demo-alex", true)).ok).toBe(false);
    expect((await getClosestView("demo-alex")).state).toBe("not_allowed");
    const status = await getStatusView("demo-alex");
    if (status.state === "searching") expect(status.closest.allowed).toBe(false);
  });

  it("refuses people outside the list and caps open requests", async () => {
    await addUser("demo-alex", youSelf, youCard);
    const far = await addUser("far", { ...nearYourCard, age: 40 }, elsewhere);
    expect((await pickClosest("demo-alex", far.id)).ok).toBe(false);

    const people = [];
    for (let i = 0; i <= MAX_OPEN_PICKS; i += 1) people.push(await addUser(`near-${i}`, nearYourCard, elsewhere));
    for (const p of people.slice(0, MAX_OPEN_PICKS)) expect((await pickClosest("demo-alex", p.id)).ok).toBe(true);
    expect((await pickClosest("demo-alex", people[MAX_OPEN_PICKS].id)).ok).toBe(false);
    await unpickClosest("demo-alex", people[0].id);
    expect((await pickClosest("demo-alex", people[MAX_OPEN_PICKS].id)).ok).toBe(true);
  });
});
