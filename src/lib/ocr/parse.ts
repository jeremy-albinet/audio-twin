import { FIRST_JOIN_YEAR, MONTHS, WRAPPED_YEAR } from "../constants";
import { normalizeText } from "../text";
import { LISTEN_TIMES, SIGNS, type ListenTime, type Sign, type TwinCard } from "../types";
import { CARD_LANGUAGES, EXTRA_SIGN_NAMES, MONTH_LOCALES, type CardLanguage } from "./languages";

/** Everything we try to read from the two Wrapped twin cards. Null = not found. */
export interface ParsedTwinCard {
  locationText: string | null;
  age: number | null;
  sign: Sign | null;
  listenTime: ListenTime | null;
  joinYear: number | null;
  joinMonth: number | null;
  artistA: string | null;
  artistB: string | null;
  genre: string | null;
  listeningAgeDecade: number | null;
  sharedArtistCount: number | null;
  songTitle: string | null;
  songArtist: string | null;
  songPlays: number | null;
  /** The card language we recognised, or null when no known wording matched. */
  lang: string | null;
}

/** The user-facing fields, used for confidence highlights and edit tracking. */
export const TWIN_FIELDS = [
  "location",
  "age",
  "sign",
  "listenTime",
  "join",
  "artists",
  "genre",
  "sharedArtists",
  "song",
  "listeningAge",
] as const;
export type TwinField = (typeof TWIN_FIELDS)[number];

/**
 * Facts a connection card may or may not show. Which ones appear varies per
 * card, not per language, so a language whose wording we lack for one of them
 * can still show it.
 */
const OPTIONAL_FIELDS: ReadonlySet<TwinField> = new Set(["genre", "sharedArtists", "song", "listeningAge"]);

/** Every connection card seen so far shows the artist hop plus this many optional facts. */
const FACTS_PER_CARD = 2;

/**
 * True when we read the connection card but fewer optional facts than it
 * normally shows: one is probably in wording we don't know yet, or OCR missed it.
 */
export function missedCardFact(parsed: ParsedTwinCard): boolean {
  if (parsed.artistA === null && parsed.artistB === null) return false;
  const found = [parsed.genre, parsed.sharedArtistCount, parsed.songTitle, parsed.listeningAgeDecade].filter(
    (value) => value !== null,
  ).length;
  return found < FACTS_PER_CARD;
}

export type CardKind = "location" | "connection" | "unknown";

// ---------------------------------------------------------------- vocabularies
//
// Values are matched on normalizeText() output: lowercase, no accents, no
// punctuation. So "Età", "Eta" and "ETA" all read the same.

function alternation(words: Iterable<string>): string {
  return [...new Set(words)]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
}

/** Map of normalized word -> value, dropping words that mean different values in different languages. */
function vocabulary<T>(entries: Array<[string, T]>): Map<string, T> {
  const map = new Map<string, T>();
  const ambiguous = new Set<string>();
  for (const [raw, value] of entries) {
    const word = normalizeText(raw);
    if (!word || ambiguous.has(word)) continue;
    const existing = map.get(word);
    if (existing !== undefined && existing !== value) {
      map.delete(word);
      ambiguous.add(word);
    } else {
      map.set(word, value);
    }
  }
  return map;
}

interface Vocab {
  signs: Map<string, Sign>;
  signPattern: RegExp;
  /** "24 leo" on one line: the age and sign sit side by side on the card. */
  ageSignRow: RegExp;
  listen: Map<string, ListenTime>;
  listenPattern: RegExp;
  months: Map<string, number>;
  monthYear: RegExp;
  monthPattern: RegExp;
}

let vocab: Vocab | null = null;

function getVocab(): Vocab {
  if (vocab) return vocab;

  const signs = vocabulary<Sign>([
    ...CARD_LANGUAGES.flatMap((lang) =>
      SIGNS.flatMap((sign) => lang.signs[sign].map((word) => [word, sign] as [string, Sign])),
    ),
    ...SIGNS.flatMap((sign) => EXTRA_SIGN_NAMES[sign].map((word) => [word, sign] as [string, Sign])),
  ]);
  const signWords = alternation(signs.keys());

  const listen = vocabulary<ListenTime>(
    CARD_LANGUAGES.flatMap((lang) =>
      LISTEN_TIMES.flatMap((time) => (lang.listenTimes[time] ?? []).map((p) => [p, time] as [string, ListenTime])),
    ),
  );

  const monthEntries: Array<[string, number]> = [];
  const locales = new Set([...MONTH_LOCALES, ...CARD_LANGUAGES.map((l) => l.code)]);
  for (const locale of locales) {
    for (const style of ["long", "short"] as const) {
      const format = new Intl.DateTimeFormat(locale, { month: style, timeZone: "UTC" });
      for (let m = 0; m < 12; m += 1) monthEntries.push([format.format(Date.UTC(2020, m, 15)), m + 1]);
    }
  }
  // English abbreviations people (and OCR) use, like "Sept".
  MONTHS.forEach((name, i) => monthEntries.push([name.slice(0, 3), i + 1], [name.slice(0, 4), i + 1]));
  const months = vocabulary(monthEntries.filter(([word]) => normalizeText(word).length >= 3));
  const monthWords = alternation(months.keys());

  vocab = {
    signs,
    signPattern: new RegExp(`(?:^| )(${signWords})(?= |$)`),
    ageSignRow: new RegExp(`(?:^| )(\\d{2}) (${signWords})(?= |$)`),
    listen,
    listenPattern: new RegExp(`(?:^| )(${alternation(listen.keys())})(?= |$)`),
    months,
    monthYear: new RegExp(`(?:^| )(${monthWords}) ((?:19|20)\\d{2})(?= |$)`),
    monthPattern: new RegExp(`(?:^| )(${monthWords})(?= |$)`),
  };
  return vocab;
}

// ---------------------------------------------------------------- language

/** How strongly the text looks like each language's cards. */
function languageScore(lang: CardLanguage, lines: string[], flat: string): number {
  const has = (pattern: RegExp) => lines.some((line) => pattern.test(line));
  let score = 0;
  for (const pattern of [...lang.locationAnchors, ...lang.connectionAnchors]) if (has(pattern)) score += 2;
  for (const pattern of Object.values(lang.labels)) if (has(pattern)) score += 1;
  for (const list of Object.values(lang.patterns)) if (list.some((p: RegExp) => p.test(flat))) score += 2;
  return score;
}

/** The registered language whose wording the text uses, or null. Ties go to `preferred`. */
export function detectLanguage(text: string, preferred?: string | null): string | null {
  const { lines, flat } = split(text);
  let best: { code: string; score: number } | null = null;
  for (const lang of ordered(preferred)) {
    const score = languageScore(lang, lines, flat);
    if (score > 0 && (!best || score > best.score)) best = { code: lang.code, score };
  }
  return best?.code ?? null;
}

function ordered(preferred?: string | null): CardLanguage[] {
  const first = CARD_LANGUAGES.find((l) => l.code === preferred);
  return first ? [first, ...CARD_LANGUAGES.filter((l) => l !== first)] : [...CARD_LANGUAGES];
}

function split(text: string): { lines: string[]; flat: string } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return { lines, flat: lines.join(" ").replace(/\s+/g, " ") };
}

// ---------------------------------------------------------------- card kind

export function detectCardKind(text: string): CardKind {
  const { lines, flat } = split(text);
  const has = (pattern: RegExp) => lines.some((line) => pattern.test(line));
  const v = getVocab();

  for (const lang of CARD_LANGUAGES) {
    const labelHits = Object.values(lang.labels).filter(has).length;
    if (lang.locationAnchors.some(has) || labelHits >= 2) return "location";
  }
  if (lines.some((line) => v.ageSignRow.test(normalizeText(line)))) return "location";

  for (const lang of CARD_LANGUAGES) {
    if (lang.connectionAnchors.some(has)) return "connection";
    const { artists, genre, sharedArtists, song } = lang.patterns;
    if ([...artists, ...genre, ...sharedArtists, ...song].some((p) => p.test(flat))) return "connection";
  }
  return "unknown";
}

// ---------------------------------------------------------------- parsing

/**
 * Parses OCR text from one or both Wrapped twin cards (concatenated, any order).
 * Tries the preferred language's wording first, then every other language we
 * know, then falls back to recognising values on their own (a 2-digit age next
 * to a star sign, a month next to a year), which works for most languages.
 */
export function parseTwinCardText(text: string, preferred?: string | null): ParsedTwinCard {
  const { lines, flat } = split(text);
  const lang = detectLanguage(text, preferred);
  const langs = ordered(lang ?? preferred);
  const { age, sign, row } = parseAgeSign(lines, langs);

  return {
    locationText: parseLocation(lines, langs, row),
    age,
    sign,
    listenTime: parseListenTime(lines, langs),
    ...parseJoin(lines, flat, langs),
    ...parseConnection(flat, langs),
    lang,
  };
}

function findLine(lines: string[], pattern: RegExp): number {
  return lines.findIndex((line) => pattern.test(line));
}

/** The text of the anchor line after the anchor, plus the next `extra` lines. */
function windowAfter(lines: string[], index: number, anchor: RegExp, extra = 2): string[] {
  if (index < 0) return [];
  const first = lines[index].split(anchor).slice(1).join(" ");
  return [first, ...lines.slice(index + 1, index + 1 + extra)];
}

function isLabelLine(line: string): boolean {
  return CARD_LANGUAGES.some((lang) => Object.values(lang.labels).some((label) => label.test(line)));
}

function cleanPlace(value: string): string {
  return value
    .replace(/[^\p{L}\p{M}\s,.'’-]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.'’-]+|[\s,.'’-]+$/g, "")
    .trim();
}

const letters = (value: string) => value.replace(/[^\p{L}]/gu, "").length;

function parseLocation(lines: string[], langs: CardLanguage[], ageSignRow: number): string | null {
  for (const lang of langs) {
    for (const anchor of lang.locationAnchors) {
      const index = findLine(lines, anchor);
      if (index < 0) continue;
      const place = placeAt(lines, cleanPlace(lines[index].split(anchor).slice(1).join(" ")), index + 1);
      if (place) return place;
    }
  }
  // Unknown wording: the place is the "City, Country" line just above the grid labels.
  if (ageSignRow > 0) {
    for (let i = ageSignRow - 2; i >= Math.max(0, ageSignRow - 4); i -= 1) {
      const place = cleanPlace(lines[i]);
      if (place.includes(",") && letters(place) >= 4) return place;
    }
  }
  return null;
}

/** Reads the place starting from the anchor line's tail, joining a wrapped "City," / "Country". */
function placeAt(lines: string[], sameLine: string, next: number): string | null {
  let place = sameLine;
  if (letters(place) < 2) {
    place = cleanPlace(lines[next] ?? "");
    next += 1;
  }
  const following = lines[next];
  if (place && !place.includes(",") && following && !isLabelLine(following)) {
    const country = cleanPlace(following);
    if (country && country.split(" ").length <= 3) place = `${place}, ${country}`;
  }
  return letters(place) >= 2 ? place : null;
}

function parseAgeSign(
  lines: string[],
  langs: CardLanguage[],
): { age: number | null; sign: Sign | null; row: number } {
  const v = getVocab();
  const validAge = (n: number) => (n >= 13 && n <= 99 ? n : null);

  // The grid row usually OCRs as one line: "26 Gemini", "34 Toro".
  for (const [index, line] of lines.entries()) {
    const match = v.ageSignRow.exec(normalizeText(line));
    const age = match ? validAge(Number(match[1])) : null;
    if (match && age !== null) return { age, sign: v.signs.get(match[2]) ?? null, row: index };
  }

  let age: number | null = null;
  let sign: Sign | null = null;
  for (const lang of langs) {
    if (age === null) {
      for (const chunk of windowAfter(lines, findLine(lines, lang.labels.age), lang.labels.age)) {
        const match = /\b(\d{2})\b/.exec(chunk);
        age = match ? validAge(Number(match[1])) : null;
        if (age !== null) break;
      }
    }
    if (sign === null) {
      for (const chunk of windowAfter(lines, findLine(lines, lang.labels.sign), lang.labels.sign)) {
        const match = v.signPattern.exec(normalizeText(chunk));
        if (match) {
          sign = v.signs.get(match[1]) ?? null;
          break;
        }
      }
    }
  }
  return { age, sign, row: -1 };
}

function parseListenTime(lines: string[], langs: CardLanguage[]): ListenTime | null {
  const v = getVocab();
  for (const lang of langs) {
    const index = findLine(lines, lang.labels.listen);
    for (const chunk of windowAfter(lines, index, lang.labels.listen)) {
      const match = v.listenPattern.exec(normalizeText(chunk));
      if (match) return v.listen.get(match[1]) ?? null;
    }
  }
  // Unknown wording: the listening time shares a line with the join month ("Afternoon June 2019").
  for (const line of lines) {
    const norm = normalizeText(line);
    const month = v.monthPattern.exec(norm);
    if (!month) continue;
    const match = v.listenPattern.exec(norm.slice(0, month.index));
    if (match) return v.listen.get(match[1]) ?? null;
  }
  return null;
}

function parseJoin(
  lines: string[],
  flat: string,
  langs: CardLanguage[],
): { joinYear: number | null; joinMonth: number | null } {
  const v = getVocab();
  const windows = langs.map((lang) =>
    windowAfter(lines, findLine(lines, lang.labels.joined), lang.labels.joined, 3).join(" "),
  );
  // A long month wraps the year onto the next line ("September" / "2014"), so search joined text.
  for (const chunk of [...windows, flat]) {
    const match = v.monthYear.exec(normalizeText(chunk));
    const year = match ? Number(match[2]) : 0;
    if (match && year >= FIRST_JOIN_YEAR && year <= WRAPPED_YEAR) {
      return { joinMonth: v.months.get(match[1]) ?? null, joinYear: year };
    }
  }
  return { joinYear: null, joinMonth: null };
}

function cleanPhrase(value: string | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/^["'“”‘’\s]+|["'“”‘’\s.,!]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 && cleaned.length <= 100 ? cleaned : null;
}

function firstMatch(patterns: RegExp[], text: string): Record<string, string> | null {
  for (const pattern of patterns) {
    const groups = pattern.exec(text)?.groups;
    if (groups) return groups;
  }
  return null;
}

function parseConnection(flat: string, langs: CardLanguage[]) {
  const pick = (key: keyof CardLanguage["patterns"]) => {
    for (const lang of langs) {
      const groups = firstMatch(lang.patterns[key], flat);
      if (groups) return groups;
    }
    return null;
  };
  const inRange = (value: string | undefined, min: number, max: number) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };

  const artists = pick("artists");
  const genre = pick("genre");
  const shared = pick("sharedArtists");
  const song = pick("song");
  const decade = inRange(pick("listeningAge")?.decade, 1, 9);

  return {
    artistA: cleanPhrase(artists?.a),
    artistB: cleanPhrase(artists?.b),
    genre: cleanPhrase(genre?.genre),
    listeningAgeDecade: decade === null ? null : decade * 10,
    sharedArtistCount: inRange(shared?.count, 1, 100),
    songTitle: cleanPhrase(song?.title),
    songArtist: cleanPhrase(song?.artist),
    songPlays: inRange(song?.plays, 1, 100_000),
  };
}

// ---------------------------------------------------------------- confidence and edits

export interface OcrWord {
  text: string;
  confidence: number;
}

/** Lowest OCR confidence (0-100) among the words that make up `value`, or null if none were found. */
export function fieldConfidence(value: string | number | null, words: OcrWord[]): number | null {
  if (value === null || value === "") return null;
  const tokens = new Set(normalizeText(String(value)).split(" ").filter(Boolean));
  let lowest: number | null = null;
  for (const word of words) {
    if (tokens.has(normalizeText(word.text))) {
      lowest = lowest === null ? word.confidence : Math.min(lowest, word.confidence);
    }
  }
  return lowest;
}

function fieldValues(parsed: ParsedTwinCard): Record<TwinField, Array<string | number | null>> {
  return {
    location: [parsed.locationText],
    age: [parsed.age],
    sign: [parsed.sign],
    listenTime: [parsed.listenTime],
    join: [parsed.joinMonth ? MONTHS[parsed.joinMonth - 1] : null, parsed.joinYear],
    artists: [parsed.artistA, parsed.artistB],
    genre: [parsed.genre],
    sharedArtists: [parsed.sharedArtistCount],
    song: parsed.songTitle ? [parsed.songTitle, parsed.songArtist, parsed.songPlays] : [null],
    listeningAge: [parsed.listeningAgeDecade],
  };
}

/**
 * Fields the UI should ask the user to double-check: core fields OCR missed,
 * and anything read with low confidence. Empty optional facts are flagged only
 * when the card seems to show one we didn't read.
 */
export function uncertainFields(parsed: ParsedTwinCard, words: OcrWord[], threshold = 70): TwinField[] {
  const values = fieldValues(parsed);
  const missed = missedCardFact(parsed);
  return TWIN_FIELDS.filter((field) => {
    const list = values[field];
    if (list.every((value) => value === null)) return !OPTIONAL_FIELDS.has(field) || missed;
    return list.some((value) => {
      if (value === null) return !OPTIONAL_FIELDS.has(field);
      const confidence = fieldConfidence(value, words);
      return confidence !== null && confidence < threshold;
    });
  });
}

/**
 * Twin-card fields whose final value wasn't read from the screenshots: the
 * user changed it, or typed a value OCR didn't find. A field left empty that
 * OCR also didn't find isn't counted. `ocrCityId` is the city the OCR'd place
 * name resolved to, so "Lucerna, Svizzera" -> Luzern still counts as read.
 */
export function computeEditedFields(parsed: ParsedTwinCard, twin: TwinCard, ocrCityId?: number | null): TwinField[] {
  const text = (a: string | null, b: string | null) => normalizeText(a ?? "") === normalizeText(b ?? "");
  const parsedCity = parsed.locationText ? parsed.locationText.split(",")[0] : null;

  const confirmed: Record<TwinField, boolean> = {
    location:
      (ocrCityId !== undefined && ocrCityId !== null && ocrCityId === twin.city.id) ||
      (parsedCity !== null && text(parsedCity, twin.city.name)),
    age: parsed.age === twin.age,
    sign: parsed.sign === twin.sign,
    listenTime: parsed.listenTime === twin.listenTime,
    join: parsed.joinYear === twin.joinYear && parsed.joinMonth === twin.joinMonth,
    artists: text(parsed.artistA, twin.artistA) && text(parsed.artistB, twin.artistB),
    genre: text(parsed.genre, twin.genre),
    sharedArtists: parsed.sharedArtistCount === twin.sharedArtistCount,
    song:
      text(parsed.songTitle, twin.songTitle) &&
      text(parsed.songArtist, twin.songArtist) &&
      parsed.songPlays === twin.songPlays,
    listeningAge: parsed.listeningAgeDecade === twin.listeningAgeDecade,
  };
  return TWIN_FIELDS.filter((field) => !confirmed[field]);
}
