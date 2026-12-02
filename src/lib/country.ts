import { normalizeText } from "./text";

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
};

let byName: Map<string, string> | null = null;

function names(): Map<string, string> {
  if (byName) return byName;
  byName = new Map();
  const codes: string[] = [];
  for (let a = 65; a <= 90; a += 1) {
    for (let b = 65; b <= 90; b += 1) codes.push(String.fromCharCode(a, b));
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
