// Card layouts and languages beyond the in-app English story. Values are made
// up; the wording and line breaks follow real OCR output of each variant.
import { describe, expect, it } from "vitest";
import {
  computeEditedFields,
  detectCardKind,
  detectLanguage,
  missedCardFact,
  parseTwinCardText,
  uncertainFields,
} from "@/lib/ocr/parse";
import type { TwinCard } from "@/lib/types";

/** The image from "Share this story": different headings and sentences. */
const SHARED_LOCATION = `My Audio Twin
Located close to:
Porto,
Portugal
Age Star sign
31 Virgo
Usually listens Joined Spotify
Early evening November
2019
S SPOTIFY.COM/WRAPPED`;

const SHARED_CONNECTION = `How We’re Connected
>, 7 - pi He
We both jump from Artist One to The Second Band without
missing a beat.
We both have Dream Pop as a top genre. We each played
song, with a comma by Artist One more than 41 times.
S SPOTIFY.COM/WRAPPED`;

const IN_APP_COUNT_AND_SONG = `How you’re connected
You two hop from Lo-Fi Kid to ¥$ without missing a beat.
12 of your top artists are the same. And you each played
Slow Tide by Kestrel more than 37 times. Parallel lives.`;

const ITALIAN_LOCATION = `15:44 \\ uw! TEE
La tua anima gemella musicale
si trova nei pressi di
Lucerna, Svizzera
Eta Segno zodiacale
34 Toro
Momento preferito Data di iscrizione
per l'ascolto a Spotify
pomeriggio Febbraio
2015
Avanti - | fed,`;

const ITALIAN_CONNECTION = `ll vostro legame
Voi saltate da Un Artista a Nebbia
senza perdervi neanche una nota.
Condividete Hip Hop italiano come genere
pil ascoltato. Avete riprodotto Ultima
Corsa di Lune,Rosse. piu di 13
volte. Vite parallele.`;

const EMPTY_CARD: Omit<TwinCard, "city" | "age" | "sign"> = {
  listenTime: null,
  joinYear: null,
  joinMonth: null,
  artistA: null,
  artistB: null,
  genre: null,
  listeningAgeDecade: null,
  sharedArtistCount: null,
  songTitle: null,
  songArtist: null,
  songPlays: null,
  lang: "en",
};

describe("shared-image layout", () => {
  it("reads both cards", () => {
    expect(detectCardKind(SHARED_LOCATION)).toBe("location");
    expect(detectCardKind(SHARED_CONNECTION)).toBe("connection");
    expect(parseTwinCardText(`${SHARED_LOCATION}\n${SHARED_CONNECTION}`)).toEqual({
      locationText: "Porto, Portugal",
      age: 31,
      sign: "virgo",
      listenTime: "early_evening",
      joinYear: 2019,
      joinMonth: 11,
      artistA: "Artist One",
      artistB: "The Second Band",
      genre: "Dream Pop",
      listeningAgeDecade: null,
      sharedArtistCount: null,
      songTitle: "song, with a comma",
      songArtist: "Artist One",
      songPlays: 41,
      lang: "en",
    });
  });

  it("reads the shared-artist count and the song, with symbols in names", () => {
    expect(parseTwinCardText(IN_APP_COUNT_AND_SONG)).toMatchObject({
      artistA: "Lo-Fi Kid",
      artistB: "¥$",
      genre: null,
      sharedArtistCount: 12,
      songTitle: "Slow Tide",
      songArtist: "Kestrel",
      songPlays: 37,
    });
  });
});

describe("languages", () => {
  it("reads Italian cards, even through the English OCR model (no accents)", () => {
    expect(detectCardKind(ITALIAN_LOCATION)).toBe("location");
    expect(detectCardKind(ITALIAN_CONNECTION)).toBe("connection");
    expect(detectLanguage(`${ITALIAN_LOCATION}\n${ITALIAN_CONNECTION}`)).toBe("it");
    expect(parseTwinCardText(`${ITALIAN_LOCATION}\n${ITALIAN_CONNECTION}`)).toEqual({
      locationText: "Lucerna, Svizzera",
      age: 34,
      sign: "taurus",
      listenTime: "afternoon",
      joinYear: 2015,
      joinMonth: 2,
      artistA: "Un Artista",
      artistB: "Nebbia",
      genre: "Hip Hop italiano",
      listeningAgeDecade: null,
      sharedArtistCount: null,
      songTitle: "Ultima Corsa",
      songArtist: "Lune,Rosse",
      songPlays: 13,
      lang: "it",
    });
  });

  it("reads accented Italian from the Italian OCR model too", () => {
    const parsed = parseTwinCardText("Età Segno zodiacale\n34 Toro\nCondividete Rap come genere più ascoltato.");
    expect(parsed).toMatchObject({ age: 34, sign: "taurus", genre: "Rap", lang: "it" });
  });

  it("still reads the values from a language we have no wording for", () => {
    const spanish = `Tu gemelo musical está cerca de
Sevilla, España
Edad Signo
28 Escorpio
Escucha Se unió a Spotify
Tarde marzo 2016`;
    expect(detectCardKind(spanish)).toBe("location");
    expect(parseTwinCardText(spanish)).toMatchObject({
      locationText: "Sevilla, España",
      age: 28,
      sign: "scorpio",
      joinYear: 2016,
      joinMonth: 3,
      lang: null,
    });
  });

  it("reads Turkish months even when OCR loses the dotless i", () => {
    expect(parseTwinCardText("Joined Spotify\nMayis 2017")).toMatchObject({ joinMonth: 5, joinYear: 2017 });
  });
});

describe("optional facts", () => {
  const parsed = parseTwinCardText(IN_APP_COUNT_AND_SONG);
  const lille = { id: 1, name: "Lille", country: "FR", countryName: "France", lat: 50.6, lng: 3.1 };

  it("doesn't flag facts this card simply doesn't show", () => {
    expect(missedCardFact(parsed)).toBe(false);
    const flagged = uncertainFields(parsed, []);
    expect(flagged).not.toContain("genre");
    expect(flagged).not.toContain("listeningAge");
    expect(flagged).toContain("age");
  });

  it("flags the empty facts when the card seems to show one we couldn't read", () => {
    // Which facts appear varies per card, so an Italian card can show the
    // shared-artist count even though we haven't seen its wording yet.
    const italian = parseTwinCardText(`ll vostro legame
Voi saltate da Un Artista a Nebbia senza perdervi neanche una nota.
Condividete Hip Hop italiano come genere più ascoltato. 24 dei vostri artisti preferiti sono gli stessi.`);
    expect(italian.genre).toBe("Hip Hop italiano");
    expect(missedCardFact(italian)).toBe(true);
    const flagged = uncertainFields(italian, []);
    expect(flagged).toEqual(expect.arrayContaining(["sharedArtists", "song", "listeningAge"]));
    expect(flagged).not.toContain("genre");
  });

  it("doesn't expect connection facts when only the location card was read", () => {
    expect(missedCardFact(parseTwinCardText(ITALIAN_LOCATION))).toBe(false);
  });

  it("doesn't count empty optional fields as edits, but does count typed-in ones", () => {
    const card: TwinCard = {
      ...EMPTY_CARD,
      city: lille,
      age: 27,
      sign: "gemini",
      artistA: "Lo-Fi Kid",
      artistB: "¥$",
      sharedArtistCount: 12,
      songTitle: "Slow Tide",
      songArtist: "Kestrel",
      songPlays: 37,
    };
    expect(computeEditedFields(parsed, card)).toEqual(["location", "age", "sign"]);
    expect(computeEditedFields(parsed, { ...card, genre: "Afrobeats" })).toContain("genre");
  });

  it("counts a translated city name as read when OCR's place resolved to that city", () => {
    const italian = parseTwinCardText(ITALIAN_LOCATION);
    const luzern = { id: 2659811, name: "Luzern", country: "CH", countryName: "Switzerland", lat: 47.05, lng: 8.3 };
    const card: TwinCard = {
      ...EMPTY_CARD,
      city: luzern,
      age: 34,
      sign: "taurus",
      listenTime: "afternoon",
      joinYear: 2015,
      joinMonth: 2,
      lang: "it",
    };
    expect(computeEditedFields(italian, card)).toEqual(["location"]);
    expect(computeEditedFields(italian, card, luzern.id)).toEqual([]);
  });
});
