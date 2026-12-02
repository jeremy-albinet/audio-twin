// What Wrapped prints on the twin cards, per language. Adding a language means
// adding an entry here (from a real screenshot) and a Tesseract model code.
// Month names don't live here: they come from Intl for any locale (see parse.ts).
import type { ListenTime, Sign } from "../types";

export interface CardLanguage {
  /** ISO 639-1, stored with the submission. */
  code: string;
  /** Native name for the picker. */
  name: string;
  /** Tesseract.js language model(s). */
  tesseract: string;
  /** Text right before the twin's place: "Your audio twin is close to". */
  locationAnchors: RegExp[];
  /** Title of the second card: "How you're connected". */
  connectionAnchors: RegExp[];
  /** Labels on the location card's 2×2 grid. */
  labels: { age: RegExp; sign: RegExp; listen: RegExp; joined: RegExp };
  signs: Record<Sign, string[]>;
  listenTimes: Partial<Record<ListenTime, string[]>>;
  /**
   * Sentences on the connection card, matched against the whole text on one
   * line. Named groups: a, b (artists), genre, count, title, artist, plays, decade.
   */
  patterns: {
    artists: RegExp[];
    genre: RegExp[];
    sharedArtists: RegExp[];
    song: RegExp[];
    listeningAge: RegExp[];
  };
}

// Values are matched after normalizeText (lowercase, no accents), because the
// English OCR model drops accents ("Età" -> "Eta").

const english: CardLanguage = {
  code: "en",
  name: "English",
  tesseract: "eng",
  // In-app: "Your audio twin is close to". Shared image: "My Audio Twin / Located close to:".
  locationAnchors: [/\bclose\s+to\b/i],
  // In-app: "How you're connected". Shared image: "How We're Connected".
  connectionAnchors: [/\bhow\s+(?:you|we).{0,2}re\s+connected\b/i],
  labels: {
    age: /\bage\b/i,
    sign: /\bstar\s+sign\b/i,
    listen: /\busually\s+listens\b/i,
    joined: /\bjoined(?:\s+spotify)?\b/i,
  },
  signs: {
    aries: ["aries"],
    taurus: ["taurus"],
    gemini: ["gemini"],
    cancer: ["cancer"],
    leo: ["leo"],
    virgo: ["virgo"],
    libra: ["libra"],
    scorpio: ["scorpio"],
    sagittarius: ["sagittarius"],
    capricorn: ["capricorn"],
    aquarius: ["aquarius"],
    pisces: ["pisces"],
  },
  listenTimes: {
    early_morning: ["early morning"],
    morning: ["morning"],
    afternoon: ["afternoon"],
    early_evening: ["early evening"],
    evening: ["evening"],
    night: ["night"],
    late_night: ["late night"],
  },
  patterns: {
    // "You two hop from A to B without missing a beat" / "We both jump from A to B without…"
    artists: [
      /\b(?:hop|jump|go|move|skip|bounce)s?\s+from\s+(?<a>.{1,60}?)\s+to\s+(?<b>.{1,60}?)(?=\s+without\b|[.!](?:\s|$)|$)/i,
    ],
    // "And you share Broadway as a top genre" / "We both have Electropop as a top genre".
    // OCR sometimes glues "a top" into "atop".
    genre: [/\b(?:share|have)\s+(?<genre>[^.!?]{1,60}?)\s+as\s+(?:a\s*|your\s+|our\s+)?top\s+genre/i],
    // "17 of your top artists are the same" / "24 of our top artists are the same"
    sharedArtists: [/(?<count>\d{1,3})\s+of\s+(?:your|our|their)\s+top\s+artists\s+are\s+the\s+same/i],
    // "You each played Paper Lanterns by June Harbor more than 49 times"
    song: [/\bplayed\s+(?<title>.{1,80}?)\s+by\s+(?<artist>.{1,60}?)\s+more\s+than\s+(?<plays>\d{1,5})\s+times/i],
    // "Your listening ages are both in the 40s"
    listeningAge: [/\bin\s+(?:the|their|your)\s+(?<decade>\d)0['’]?s\b/i],
  },
};

const italian: CardLanguage = {
  code: "it",
  name: "Italiano",
  tesseract: "ita",
  // "La tua anima gemella musicale si trova nei pressi di"
  locationAnchors: [/\bnei\s+pressi\s+di\b/i],
  // "Il vostro legame" (OCR often reads "Il" as "ll")
  connectionAnchors: [/\bvostro\s+legame\b/i],
  labels: {
    // \b doesn't treat "à" as a letter. No lookbehind: iOS before 16.4 can't parse it.
    age: /(?:^|[^\p{L}])et[aà](?!\p{L})/iu,
    sign: /\bsegno\s+zodiacale\b/i,
    listen: /\bmomento\s+preferito\b/i,
    joined: /\bdata\s+di\s+iscrizione\b/i,
  },
  signs: {
    aries: ["ariete"],
    taurus: ["toro"],
    gemini: ["gemelli"],
    cancer: ["cancro"],
    leo: ["leone"],
    virgo: ["vergine"],
    libra: ["bilancia"],
    scorpio: ["scorpione"],
    sagittarius: ["sagittario"],
    capricorn: ["capricorno"],
    aquarius: ["acquario"],
    pisces: ["pesci"],
  },
  listenTimes: {
    early_morning: ["mattina presto", "prima mattina"],
    morning: ["mattina", "mattino"],
    afternoon: ["pomeriggio"],
    early_evening: ["prima serata", "tardo pomeriggio"],
    evening: ["sera", "serata"],
    night: ["notte"],
    late_night: ["tarda notte", "notte fonda"],
  },
  patterns: {
    // "Voi saltate da A a B senza perdervi neanche una nota."
    artists: [/\bda\s+(?<a>.{1,60}?)\s+a\s+(?<b>.{1,60}?)(?=\s+senza\b)/i],
    // "Condividete Hip Hop italiano come genere più ascoltato."
    genre: [/\bcondividete\s+(?<genre>[^.!?]{1,60}?)\s+come\s+genere\b/i],
    // Italian cards can show these too (each card shows a random-looking two of the four facts),
    // but we haven't seen the wording yet. Until then the review step flags them for the user.
    sharedArtists: [],
    // "Avete riprodotto Ultima Corsa di Lune,Rosse. più di 13 volte." (OCR: "piu", "pil")
    song: [/\bripro\w*\s+(?<title>.{1,80}?)\s+di\s+(?<artist>.{1,60}?)\s+pi\S{0,2}\s+di\s+(?<plays>\d{1,5})\s+volte\b/i],
    listeningAge: [],
  },
};

const turkish: CardLanguage = {
  code: "tr",
  name: "Türkçe",
  tesseract: "tur",
  // "Ses ikizinin yaklaşık konumu:" (English OCR: "yaklasik")
  locationAnchors: [/\byakla\S{0,3}k\s+konumu\b/i],
  // In-app: "Ortak noktalarınız" (English OCR: "noktalarimiz"); a shared image likely says "noktalarımız".
  connectionAnchors: [/\bortak\s+noktalar/i],
  labels: {
    // "Yaş" / "Yas". No lookbehind: iOS before 16.4 can't parse it.
    age: /(?:^|[^\p{L}])ya[sş](?!\p{L})/iu,
    sign: /\bburcu\b/i,
    listen: /\bdinledi\S{0,3}\s+zaman\b/i,
    // "Spotify'a katılma tarihi"
    joined: /\bkat\S{0,3}lma\s+tarihi\b/i,
  },
  signs: {
    aries: ["koç"],
    taurus: ["boğa"],
    gemini: ["ikizler"],
    cancer: ["yengeç"],
    leo: ["aslan"],
    virgo: ["başak"],
    libra: ["terazi"],
    scorpio: ["akrep"],
    sagittarius: ["yay"],
    capricorn: ["oğlak"],
    aquarius: ["kova"],
    pisces: ["balık"],
  },
  // Only "Öğleden sonra" has been seen on a card so far; the rest are the usual
  // Turkish phrases. "Öğleden sonra" often wraps, leaving "Öğleden" on its own line.
  listenTimes: {
    early_morning: ["sabah erken", "erken sabah", "sabahın erken saatleri"],
    morning: ["sabah", "öğleden önce"],
    afternoon: ["öğleden sonra", "öğleden"],
    early_evening: ["akşamüstü", "akşam üstü", "akşam erken", "erken akşam"],
    evening: ["akşam"],
    night: ["gece"],
    late_night: ["gece geç", "geç gece", "gece yarısı", "gece geç saatler"],
  },
  patterns: {
    // "İkiniz de tek ritim bile kaçırmadan A ile B arasında geçiş yapıyorsunuz."
    // (English OCR: "kagirmadan", "arasinda")
    artists: [/\bka\S{0,3}rmadan\s+(?<a>.{1,60}?)\s+ile\s+(?<b>.{1,60}?)\s+aras\S{0,3}nda\b/i],
    // "İkinizin de en çok dinlediği tür Pop Rap." (English OCR: "tir")
    genre: [/\bdinledi\S{0,3}\s+t\S{1,2}r\s+(?<genre>[^.!?]{1,60}?)(?=[.!?]|$)/i],
    // "İkinizin en çok dinlediği 32 sanatçı aynı."
    sharedArtists: [/\bdinledi\S{0,3}\s+(?<count>\d{1,3})\s+sanat/i],
    // Not seen on a Turkish card yet: the review step flags it when a card shows it.
    song: [],
    // Not seen yet either; "40'lı yaşlarda" is how Turkish says "in the 40s".
    listeningAge: [/\b(?<decade>[1-9])0\s?['’]?\s?l[ıiu]\S{0,6}\s+ya[sş]/i],
  },
};

export const CARD_LANGUAGES: readonly CardLanguage[] = [english, italian, turkish];

export const DEFAULT_LANGUAGE = english;

export function getCardLanguage(code: string | null | undefined): CardLanguage {
  return CARD_LANGUAGES.find((lang) => lang.code === code) ?? DEFAULT_LANGUAGE;
}

/**
 * Star-sign names in more languages than we fully support, so the sign and age
 * can still be read from a card whose sentences we can't parse yet.
 */
export const EXTRA_SIGN_NAMES: Record<Sign, string[]> = {
  aries: ["aries", "belier", "widder", "ram"],
  taurus: ["tauro", "touro", "taureau", "stier"],
  gemini: ["geminis", "gemeos", "gemeaux", "zwillinge", "tweelingen"],
  cancer: ["cancer", "krebs", "kreeft"],
  leo: ["leo", "leao", "lion", "lowe", "leeuw"],
  virgo: ["virgo", "virgem", "vierge", "jungfrau", "maagd"],
  libra: ["libra", "balance", "waage", "weegschaal"],
  scorpio: ["escorpio", "escorpiao", "scorpion", "skorpion", "schorpioen"],
  sagittarius: ["sagitario", "sagittaire", "schutze", "boogschutter"],
  capricorn: ["capricornio", "capricorne", "steinbock", "steenbok"],
  aquarius: ["acuario", "aquario", "verseau", "wassermann", "waterman"],
  pisces: ["piscis", "peixes", "poissons", "fische", "vissen"],
};

/** Locales whose month names we recognise in "<month> <year>", via Intl. */
export const MONTH_LOCALES = [
  "en", "it", "es", "pt", "fr", "de", "nl", "tr", "pl", "sv", "da", "nb", "fi", "ro", "cs", "hu", "id", "ms",
];
