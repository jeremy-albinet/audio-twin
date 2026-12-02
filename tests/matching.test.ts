import { describe, expect, it } from "vitest";
import {
  buildChecks,
  buildFirstMessage,
  acceptsMatch,
  initialMatchStatus,
  listenTimeFit,
  pickBestCandidate,
  scorePair,
} from "@/lib/matching";
import { ANTWERP, LEUVEN, submission, twinCard, twinSelf, youCard, youSelf } from "./helpers";

describe("scorePair", () => {
  it("scores the real twin as a perfect mutual match", () => {
    expect(scorePair(submission(youSelf, youCard), submission(twinSelf, twinCard))).toEqual({
      kind: "mutual",
      score: 100,
    });
  });

  it("is symmetric", () => {
    const a = submission(youSelf, youCard);
    const b = submission(twinSelf, twinCard);
    expect(scorePair(a, b)).toEqual(scorePair(b, a));
  });

  it("rejects anyone failing a hard filter in both directions", () => {
    const wrongAge = { ...twinSelf, age: 25 };
    expect(scorePair(submission(youSelf, youCard), submission(wrongAge, { ...twinCard, age: 30 }))).toBeNull();
  });

  it("skips the join date when either side is not sure", () => {
    const unsure = { ...twinSelf, joinYear: null, joinMonth: null };
    expect(scorePair(submission(youSelf, youCard), submission(unsure, twinCard))?.kind).toBe("mutual");
  });

  it("gives half location credit within 100 km and none beyond", () => {
    const you = submission(youSelf, youCard);
    const nearby = scorePair(you, submission({ ...twinSelf, city: ANTWERP }, twinCard)); // ~40 km
    expect(nearby?.score).toBeLessThan(100);
    expect(nearby?.score).toBeGreaterThan(80);
    const sameArea = scorePair(you, submission({ ...twinSelf, city: LEUVEN }, twinCard)); // ~25 km
    expect(sameArea?.score).toBe(100);
  });

  it("drops the score when the shared artists and genre differ", () => {
    const otherTaste = { ...twinCard, artistA: "Drake", artistB: "SZA", genre: "Rap" };
    const result = scorePair(submission(youSelf, youCard), submission(twinSelf, otherTaste));
    expect(result?.kind).toBe("mutual");
    expect(result!.score).toBeLessThan(60);
  });

  it("treats the artist pair as unordered", () => {
    const swapped = { ...twinCard, artistA: "Velvet Coast", artistB: "paper moths" };
    expect(scorePair(submission(youSelf, youCard), submission(twinSelf, swapped))?.score).toBe(100);
  });

  describe("one-way matches (their card describes someone else)", () => {
    const elsewhere = { ...twinCard, age: 40, sign: "aries" as const };
    const you = submission(youSelf, youCard);
    const unsure = { ...twinSelf, joinYear: null, joinMonth: null };

    it("matches when the join date is confirmed", () => {
      expect(scorePair(you, submission(twinSelf, elsewhere))).toEqual({ kind: "one_way", score: 100 });
    });

    it("matches a person who left their join date blank when they live in the card's city", () => {
      expect(scorePair(you, submission(unsure, elsewhere))).toEqual({ kind: "one_way", score: 100 });
      // A listening time that doesn't fit lowers the score but doesn't rule them out.
      const night = { ...unsure, listenTime: "late_night" as const };
      expect(scorePair(you, submission(night, elsewhere))?.score).toBe(75);
    });

    it("needs the same city when the join date is blank", () => {
      // Antwerp is ~40 km from Brussels: close, but not enough without a join date.
      expect(scorePair(you, submission({ ...unsure, city: ANTWERP }, elsewhere))).toBeNull();
    });

    it("never matches when both join dates are known and differ", () => {
      expect(scorePair(you, submission({ ...twinSelf, joinYear: 2021 }, elsewhere))).toBeNull();
    });

    it("lets two equally good fits cancel out", () => {
      const a = submission(unsure, elsewhere);
      const b = submission(unsure, elsewhere);
      expect(pickBestCandidate(you, [a, b])).toBeNull();
    });
  });

  it("never matches a user with themselves", () => {
    const a = submission(youSelf, youCard);
    expect(scorePair(a, { ...submission(twinSelf, twinCard), userId: a.userId })).toBeNull();
  });
});

describe("pickBestCandidate", () => {
  const you = submission(youSelf, youCard);

  it("prefers a mutual match over a stronger-looking one-way match", () => {
    const mutual = submission({ ...twinSelf, city: ANTWERP }, twinCard);
    const oneWay = submission(twinSelf, { ...twinCard, age: 40 });
    expect(pickBestCandidate(you, [oneWay, mutual])?.submission).toBe(mutual);
  });

  it("returns null when the top two are too close to call", () => {
    expect(pickBestCandidate(you, [submission(twinSelf, twinCard), submission(twinSelf, twinCard)])).toBeNull();
  });

  it("takes either of two people whose cards both describe you", () => {
    // One person can be the twin of many: two cards pointing at you is no doubt about who you are.
    const elsewhereSelf = { ...youSelf, age: 40, sign: "aries" as const };
    const a = submission(elsewhereSelf, twinCard);
    const b = submission(elsewhereSelf, twinCard);
    const me = submission(youSelf, { ...youCard, age: 50 });
    expect(pickBestCandidate(me, [a, b])?.kind).toBe("one_way");
  });

  it("only matches when the other side would pick you too", () => {
    const unsure = { ...twinSelf, joinYear: null, joinMonth: null };
    const elsewhere = { ...twinCard, age: 40, sign: "aries" as const };
    const a = submission(unsure, elsewhere);
    const b = submission(unsure, elsewhere);
    // You can't tell a and b apart, so neither accepts you through your card.
    expect(acceptsMatch(you, a, [a, b])).toBe(false);
    expect(acceptsMatch(you, a, [a])).toBe(true);
    // A mutual twin outranks a one-way match.
    const mutual = submission(twinSelf, twinCard);
    expect(acceptsMatch(you, a, [a, mutual])).toBe(false);
  });

  it("ignores candidates under the possible-match threshold", () => {
    const weak = submission({ ...twinSelf }, { ...twinCard, artistA: "A", artistB: "B", genre: "Rap", listeningAgeDecade: 20 });
    expect(pickBestCandidate(you, [weak])).toBeNull();
  });
});

describe("initialMatchStatus", () => {
  const a = submission(youSelf, youCard);
  const b = submission(twinSelf, twinCard);

  it("reveals a strong mutual match when both consented", () => {
    expect(initialMatchStatus("mutual", 90, a, b)).toBe("revealed");
  });

  it("waits for acceptance otherwise", () => {
    expect(initialMatchStatus("mutual", 90, a, { ...b, autoReveal: false })).toBe("pending");
    expect(initialMatchStatus("mutual", 79, a, b)).toBe("pending");
    expect(initialMatchStatus("one_way", 100, a, b)).toBe("pending");
  });
});

describe("buildChecks", () => {
  it("only shows values from the viewer's own card", () => {
    const checks = buildChecks(youCard, submission(twinSelf, twinCard));
    expect(checks.map((c) => c.value)).toEqual([
      "near Brussels, Belgium",
      "26",
      "Gemini",
      "June 2019",
      "Afternoon",
      "Paper Moths → Velvet Coast",
      "Shoegaze",
    ]);
    expect(checks.every((c) => c.ok)).toBe(true);
  });
});

describe("buildFirstMessage", () => {
  it("includes the shared details and code", () => {
    expect(buildFirstMessage(youCard, "TWIN-4821", "TwinFinder")).toBe(
      "Hey! I think we're Spotify audio twins 🎧 Paper Moths → Velvet Coast, Shoegaze. Found you on TwinFinder, match code TWIN-4821.",
    );
  });
});

describe("connection-card signals", () => {
  const you = submission(youSelf, youCard);

  it("gives half credit for a neighbouring listening time", () => {
    expect(listenTimeFit("early_evening", "early_evening")).toBe(1);
    expect(listenTimeFit("early_evening", "evening")).toBe(0.5);
    expect(listenTimeFit("morning", "evening")).toBe(0);
  });

  it("only compares genres between cards in the same language", () => {
    const italianCard = { ...twinCard, genre: "Shoegaze italiano", lang: "it" };
    expect(scorePair(you, submission(twinSelf, italianCard))?.score).toBe(100);
    const englishOtherGenre = { ...twinCard, genre: "Rap" };
    expect(scorePair(you, submission(twinSelf, englishOtherGenre))!.score).toBeLessThan(100);
  });

  it("uses the shared song and shared-artist count when both cards show them", () => {
    const song = { songTitle: "Paper Lanterns", songArtist: "June Harbor", songPlays: 49, sharedArtistCount: 17 };
    const mine = submission(youSelf, { ...youCard, ...song });
    expect(scorePair(mine, submission(twinSelf, { ...twinCard, ...song }))?.score).toBe(100);
    const otherSong = { ...song, songTitle: "Espresso", sharedArtistCount: 3 };
    expect(scorePair(mine, submission(twinSelf, { ...twinCard, ...otherSong }))!.score).toBeLessThan(80);
    // A play count off by OCR costs a little, not everything.
    const slip = scorePair(mine, submission(twinSelf, { ...twinCard, ...song, songPlays: 48 }))!.score;
    expect(slip).toBeLessThan(100);
    expect(slip).toBeGreaterThan(95);
  });

  it("ignores facts only one card shows", () => {
    const mine = submission(youSelf, { ...youCard, songTitle: "Paper Lanterns", songArtist: "June Harbor", songPlays: 49 });
    expect(scorePair(mine, submission(twinSelf, twinCard))?.score).toBe(100);
  });
});
