import { describe, expect, it } from "vitest";
import {
  computeEditedFields,
  detectCardKind,
  parseTwinCardText,
  uncertainFields,
} from "@/lib/ocr/parse";
import type { TwinCard } from "@/lib/types";

// Raw tesseract output for the two real Wrapped 2026 screenshots in tests/fixtures.
const LOCATION_CARD = `14:17 \\ FEE 861
< = b
Your audio twin is close to
Brussels, Belgium
Age Star sign
26 Gemini
Usually listens Joined Spotify
Afternoon June 2019
> -——
bi iS Voy
NV Share this story`;

const CONNECTION_CARD = `14:17 \\ THEE 86 1
< 11 Night Drive - Velvet Coast <))
How you’re connected
[iat k
Bs (2) 3 juras?
You two hop from Paper Moths to Velvet Coast
without missing a beat. Your listening ages are
both in the 30s. And you share Shoegaze
as a top genre. Whoa.
_T
Next A
NV Share this story`;

describe("detectCardKind", () => {
  it("tells the two cards apart", () => {
    expect(detectCardKind(LOCATION_CARD)).toBe("location");
    expect(detectCardKind(CONNECTION_CARD)).toBe("connection");
    expect(detectCardKind("a cat picture")).toBe("unknown");
  });
});

describe("parseTwinCardText", () => {
  it("reads every field from both cards", () => {
    expect(parseTwinCardText(`${LOCATION_CARD}\n${CONNECTION_CARD}`)).toEqual({
      locationText: "Brussels, Belgium",
      age: 26,
      sign: "gemini",
      listenTime: "afternoon",
      joinYear: 2019,
      joinMonth: 6,
      artistA: "Paper Moths",
      artistB: "Velvet Coast",
      genre: "Shoegaze",
      listeningAgeDecade: 30,
      sharedArtistCount: null,
      songTitle: null,
      songArtist: null,
      songPlays: null,
      lang: "en",
    });
  });

  it("works with the cards in either order", () => {
    expect(parseTwinCardText(`${CONNECTION_CARD}\n${LOCATION_CARD}`).age).toBe(26);
  });

  it("returns nulls for what a single card doesn't contain", () => {
    const parsed = parseTwinCardText(LOCATION_CARD);
    expect(parsed.artistA).toBeNull();
    expect(parsed.genre).toBeNull();
    expect(parsed.locationText).toBe("Brussels, Belgium");
  });

  it("handles a location on the same line and a wrapped country", () => {
    expect(parseTwinCardText("Your audio twin is close to Lyon, France").locationText).toBe("Lyon, France");
    expect(
      parseTwinCardText("Your audio twin is close to\nSaint Petersburg\nRussia\nAge Star sign").locationText,
    ).toBe("Saint Petersburg, Russia");
  });

  it("tolerates OCR gluing 'a top' into 'atop'", () => {
    expect(parseTwinCardText("And you share Shoegaze\nas atop genre. Whoa.").genre).toBe("Shoegaze");
  });

  it("handles multi-word artists, abbreviated months and other decades", () => {
    const parsed = parseTwinCardText(
      "Joined Spotify\nSep 2015\nYou two hop from The Front Bottoms to Mac DeMarco without missing a beat. Your listening ages are both in the 20s. And you share Indie Pop as a top genre.",
    );
    expect(parsed).toMatchObject({
      joinMonth: 9,
      joinYear: 2015,
      artistA: "The Front Bottoms",
      artistB: "Mac DeMarco",
      genre: "Indie Pop",
      listeningAgeDecade: 20,
    });
  });

  it("ignores ages outside 13-99 and garbage text", () => {
    const parsed = parseTwinCardText("Age Star sign\n07 Nope");
    expect(parsed.age).toBeNull();
    expect(parsed.sign).toBeNull();
  });
});

describe("uncertainFields", () => {
  it("flags missing fields and low-confidence words", () => {
    const parsed = parseTwinCardText(LOCATION_CARD);
    const flagged = uncertainFields(parsed, [
      { text: "Brussels,", confidence: 95 },
      { text: "26", confidence: 40 },
      { text: "Gemini", confidence: 92 },
    ]);
    expect(flagged).toContain("age");
    expect(flagged).toContain("artists");
    expect(flagged).not.toContain("location");
    expect(flagged).not.toContain("sign");
  });
});

describe("computeEditedFields", () => {
  const parsed = parseTwinCardText(`${LOCATION_CARD}\n${CONNECTION_CARD}`);
  const card: TwinCard = {
    city: { id: 2800866, name: "Brussels", country: "BE", countryName: "Belgium", lat: 50.85, lng: 4.35 },
    age: 26,
    sign: "gemini",
    listenTime: "afternoon",
    joinYear: 2019,
    joinMonth: 6,
    artistA: "paper moths",
    artistB: "VELVET COAST",
    genre: "shoegaze",
    listeningAgeDecade: 30,
    sharedArtistCount: null,
    songTitle: null,
    songArtist: null,
    songPlays: null,
    lang: "en",
  };

  it("treats case and punctuation differences as unchanged", () => {
    expect(computeEditedFields(parsed, card)).toEqual([]);
  });

  it("lists changed fields, and counts fields OCR missed", () => {
    expect(computeEditedFields(parsed, { ...card, age: 25, sign: "virgo" })).toEqual(["age", "sign"]);
    expect(computeEditedFields(parseTwinCardText(LOCATION_CARD), card)).toEqual([
      "artists",
      "genre",
      "listeningAge",
    ]);
  });
});
