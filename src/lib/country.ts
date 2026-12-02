import { editDistance, normalizeText } from "./text";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** "BE" -> "Belgium". Falls back to the code. */
export function countryName(code: string): string {
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/**
 * Languages whose country names we recognise. Wrapped prints the country in
 * the app's language ("Lucerna, Svizzera"), and Intl knows every country's
 * name in every locale, offline.
 */
const COUNTRY_LOCALES = [
  "en", "it", "es", "pt", "fr", "de", "nl", "tr", "pl", "sv", "da", "nb", "fi", "ro", "cs", "hu", "id", "ms",
  "el", "ru", "uk", "ja", "ko", "zh", "ar", "he", "hi", "th", "vi",
];

/** What Wrapped (and people) write that Intl doesn't produce. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US",
  us: "US",
  "united states of america": "US",
  eeuu: "US",
  "ee uu": "US",
  eua: "US",
  uk: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  "northern ireland": "GB",
  inghilterra: "GB",
  scozia: "GB",
  galles: "GB",
  inglaterra: "GB",
  escocia: "GB",
  angleterre: "GB",
  ecosse: "GB",
  ingiltere: "GB",
  turkey: "TR",
  holland: "NL",
  "czech republic": "CZ",
  russia: "RU",
  korea: "KR",
  uae: "AE",
  "u a e": "AE",
  emirates: "AE",
  bosnia: "BA",
  "bosnia herzegovina": "BA",
  "viet nam": "VN",
  slovenija: "SI",
  srbija: "RS",
  hrvatska: "HR",
  "republic of ireland": "IE",
  palestine: "PS",
  // OCR reads the U of "US" as a V.
  vs: "US",
};

/**
 * Retired ISO codes that Intl still names ("DD" is "Germany", "BU" is
 * "Myanmar"). They sort before the live codes and would shadow them.
 */
const RETIRED_CODES = new Set(["AN", "BU", "CS", "DD", "DY", "FX", "HV", "NH", "NT", "RH", "SU", "TP", "VD", "YD", "YU", "ZR"]);

let byName: Map<string, string> | null = null;

function names(): Map<string, string> {
  if (byName) return byName;
  byName = new Map();
  const codes: string[] = [];
  for (let a = 65; a <= 90; a += 1) {
    for (let b = 65; b <= 90; b += 1) {
      const code = String.fromCharCode(a, b);
      if (!RETIRED_CODES.has(code)) codes.push(code);
    }
  }
  for (const locale of COUNTRY_LOCALES) {
    const display = new Intl.DisplayNames([locale], { type: "region", fallback: "none" });
    for (const code of codes) {
      let name: string | undefined;
      try {
        name = display.of(code);
      } catch {
        continue;
      }
      const key = name ? normalizeText(name) : "";
      if (key && !byName.has(key)) byName.set(key, code);
    }
  }
  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) byName.set(alias, code);
  return byName;
}

/** "Svizzera", "Switzerland", "Schweiz" or "CH" -> "CH". Null if it isn't a country we know. */
export function countryCodeFromName(value: string): string | null {
  const key = normalizeText(value);
  if (!key) return null;
  if (/^[a-z]{2}$/.test(key) && !COUNTRY_ALIASES[key]) {
    const code = key.toUpperCase();
    return countryName(code) !== code ? code : null;
  }
  return names().get(key) ?? null;
}

/**
 * Countries a possibly damaged country text could mean, for reading a card.
 * `sure` when the name (minus trailing junk like "Spain T P") is one we know.
 * Otherwise a guess: names one or two OCR slips away ("Netheriands") plus every
 * country whose name starts with it, because the card wraps long names and OCR
 * keeps only the first line ("New" for New Zealand, "Viet" for Viet Nam).
 */
export function countryCodesFor(value: string): { codes: string[]; sure: boolean } {
  const exact = countryCodeFromName(value);
  if (exact) return { codes: [exact], sure: true };
  const key = normalizeText(value);
  if (key.length < 2) return { codes: [], sure: false };

  const words = key.split(" ");
  for (let n = words.length - 1; n >= 1; n -= 1) {
    const head = words.slice(0, n).join(" ");
    const code = head.length >= 4 ? countryCodeFromName(head) : null;
    if (code) return { codes: [code], sure: true };
  }

  const guesses = new Set<string>();
  const max = key.length >= 8 ? 2 : key.length >= 5 ? 1 : 0;
  for (const [name, code] of names()) {
    if (name.startsWith(key.length >= 3 ? key : `${key} `)) guesses.add(code);
    else if (max > 0 && editDistance(key, name, max) <= max) guesses.add(code);
  }
  return { codes: [...guesses], sure: false };
}
