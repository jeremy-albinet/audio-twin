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

// Turkish in-app story, as the Turkish OCR model reads it. "Öğleden sonra"
// wraps, so "sonra" lands on its own line under the join date.
const TURKISH_LOCATION = `19:19 M6M Z all
Ses ikizinin yaklaşık konumu:
İzmir, Türkiye
Yaş Burcu
22 Balık
Dinlediği zaman Spotify'a katılma tarihi
Öğleden Nisan 2019
sonra
Sonraki
Bu hikayeyi paylaş`;

const TURKISH_CONNECTION = `Ortak noktalarınız
| ESR
İkiniz de tek ritim bile kaçırmadan Gece Kuşu ile Mavi Duvar arasında geçiş
yapıyorsunuz. İkinizin de en çok dinlediği tür
Indie Pop. İkinizin en çok dinlediği 18 sanatçı aynı.
Tüyler diken diken.`;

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

  it("reads Turkish cards from the Turkish OCR model", () => {
    expect(detectCardKind(TURKISH_LOCATION)).toBe("location");
    expect(detectCardKind(TURKISH_CONNECTION)).toBe("connection");
    expect(parseTwinCardText(`${TURKISH_LOCATION}\n${TURKISH_CONNECTION}`)).toEqual({
      locationText: "İzmir, Türkiye",
      age: 22,
      sign: "pisces",
      listenTime: "afternoon",
      joinYear: 2019,
      joinMonth: 4,
      artistA: "Gece Kuşu",
      artistB: "Mavi Duvar",
      genre: "Indie Pop",
      listeningAgeDecade: null,
      sharedArtistCount: 18,
      songTitle: null,
      songArtist: null,
      songPlays: null,
      lang: "tr",
    });
  });

  it("reads Turkish cards through the English OCR model (accents lost, ç read as g)", () => {
    const plain = `Ses ikizinin yaklasik konumu:
Izmir, Turkiye
Yas Burcu
22 Balik
Dinledigi zaman Spotify'a katilma tarihi
Ogleden Nisan 2019
sonra
Ortak noktalarimiz
ikiniz de tek ritim bile kagirmadan Gece Kusu ile Mavi Duvar arasinda gegis
yapiyorsunuz. lkinizin de en cok dinledigi tir
Indie Pop. Ikinizin en cok dinledigi 18 sanatci ayn.`;
    expect(parseTwinCardText(plain)).toMatchObject({
      age: 22,
      sign: "pisces",
      listenTime: "afternoon",
      joinYear: 2019,
      joinMonth: 4,
      artistA: "Gece Kusu",
      artistB: "Mavi Duvar",
      genre: "Indie Pop",
      sharedArtistCount: 18,
      lang: "tr",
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
