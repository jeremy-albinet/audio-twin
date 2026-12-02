// Server-side city lookup backed by GeoNames data (all-the-cities, MIT; and
// other names per city from GeoNames cities15000, CC BY 4.0, see
// scripts/build-city-aliases.mjs). Runs offline: no geocoding API, no cost.
import allTheCities from "all-the-cities";
import cityAliases from "@/data/city-aliases.json";
import { countryCodesFor, countryName } from "./country";
import { editDistance, normalizeText } from "./text";
import type { City } from "./types";

export { countryName };

interface IndexedCity {
  id: number;
  name: string;
  /**
   * Normalised names to match: the full name, each part of a bilingual one, and
   * its names in other languages ("wien", "viena" for Vienna).
   */
  variants: string[];
  /** variants[0..ownNames) are the city's own names; the rest are other languages'. */
  ownNames: number;
  country: string;
  region: string | undefined;
  population: number;
  lat: number;
  lng: number;
}

/** GeoNames region codes are letters in some countries (US "OH", GB "ENG") and numbers in most. Only letters mean anything to people. */
function readableRegion(code: string): string | undefined {
  return /^[A-Z]{2,3}$/.test(code) ? code : undefined;
}

/**
 * GeoNames writes bilingual cities as "Gasteiz / Vitoria" or "Biel/Bienne", and
 * some with a qualifier, "Frankfurt (Oder)". People type either part, or both
 * the other way round ("Vitoria-Gasteiz"), so each is a name of its own.
 */
export function nameVariants(name: string, altName?: string): string[] {
  const variants = new Set<string>();
  const add = (value: string) => {
    const norm = normalizeText(value);
    if (norm) variants.add(norm);
  };
  add(name);
  if (altName) add(altName);
  const bare = name.replace(/\s*\([^)]*\)/g, "");
  add(bare);
  const parts = bare.split("/").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    parts.forEach(add);
    add([...parts].reverse().join(" "));
  }
  return [...variants];
}

const ALIASES: Record<number, string[] | undefined> = cityAliases;

function withAliases(own: string[], aliases: string[] = []) {
  return { variants: [...own, ...aliases], ownNames: own.length };
}

let index: IndexedCity[] | null = null;
let byId: Map<number, IndexedCity> | null = null;

function load(): IndexedCity[] {
  if (index) return index;
  index = allTheCities
    .map((c) => ({
      id: c.cityId,
      name: c.name,
      ...withAliases(nameVariants(c.name, c.altName), ALIASES[c.cityId]),
      country: c.country,
      region: readableRegion(c.adminCode),
      population: c.population,
      lat: c.loc.coordinates[1],
      lng: c.loc.coordinates[0],
    }))
    .sort((a, b) => b.population - a.population);
  byId = new Map(index.map((c) => [c.id, c]));
  return index;
}

function toCity(c: IndexedCity): City {
  return {
    id: c.id,
    name: c.name,
    country: c.country,
    countryName: countryName(c.country),
    ...(c.region ? { region: c.region } : {}),
    lat: c.lat,
    lng: c.lng,
  };
}

export function getCityById(id: number): City | null {
  load();
  const city = byId!.get(id);
  return city ? toCity(city) : null;
}

// "word": a whole-word start ("new york" in "new york city"). A city's own names
// rank above its names in other languages for partial matches, so "Ber" offers
// Berlin before Véroia ("Berrhoia").
type Tier = "exact" | "word" | "prefix" | "aliasWord" | "aliasPrefix";
const PARTIAL_TIERS = ["word", "prefix", "aliasWord", "aliasPrefix"] as const;

/** How `name` fits a city: the same name, or the start of one of its names. */
function tierOf(city: IndexedCity, name: string): Tier | null {
  let best: Tier | null = null;
  const rank = (tier: Tier) => PARTIAL_TIERS.indexOf(tier as (typeof PARTIAL_TIERS)[number]);
  city.variants.forEach((variant, i) => {
    if (best === "exact") return;
    if (variant === name) {
      best = "exact";
      return;
    }
    const own = i < city.ownNames;
    const tier: Tier | null = variant.startsWith(`${name} `)
      ? own ? "word" : "aliasWord"
      : variant.startsWith(name)
        ? own ? "prefix" : "aliasPrefix"
        : null;
    if (tier && (best === null || rank(tier) < rank(best))) best = tier;
  });
  return best;
}

/**
 * Cities called `name`, biggest first, optionally only in `countries`. Ranks
 * exact names, then whole-word starts and close spellings, then the rest.
 */
function search(name: string, countries: string[] | null, limit: number, exactOnly = false): IndexedCity[] {
  const cities = load();
  const tiers: Record<Tier, IndexedCity[]> = { exact: [], word: [], prefix: [], aliasWord: [], aliasPrefix: [] };
  for (const city of cities) {
    if (countries && !countries.includes(city.country)) continue;
    const tier = tierOf(city, name);
    if (tier) tiers[tier].push(city);
    if (tiers.exact.length >= limit) break;
  }
  if (exactOnly) return tiers.exact.slice(0, limit);
  // Whole-word starts only lead when resolving card text (below); typing "Lo"
  // should offer London before Lo Prado, so here they merge by size.
  const bySize = (a: IndexedCity, b: IndexedCity) => b.population - a.population;
  const partial = [
    ...[...tiers.word, ...tiers.prefix].sort(bySize),
    ...[...tiers.aliasWord, ...tiers.aliasPrefix].sort(bySize),
  ];
  if (tiers.exact.length > 0 || !countries) return [...tiers.exact, ...partial].slice(0, limit);

  // No exact name in that country: Wrapped may use a translated name ("Lucerna"
  // or "Lucerne" for Luzern, "Milano" for Milan), or OCR misread a letter. A
  // one-letter slip ranks with whole-word starts, by size, so "Milano" finds
  // Milan before "Milano Marittima" and "New York" finds New York City, not New Dorp.
  const close = closeSpellings(cities, name, countries);
  const near = [...close.filter((c) => c.distance <= 1).map((c) => c.city), ...tiers.word, ...tiers.aliasWord].sort(
    (a, b) => b.population - a.population,
  );
  const ranked = [...near, ...close.filter((c) => c.distance > 1).map((c) => c.city), ...tiers.prefix, ...tiers.aliasPrefix];
  return [...new Map(ranked.map((c) => [c.id, c])).values()].slice(0, limit);
}

/** Cities in `countries` within a small edit distance of `name`, closest then biggest first. */
function closeSpellings(cities: IndexedCity[], name: string, countries: string[]) {
  const max = name.length >= 7 ? 2 : name.length >= 4 ? 1 : 0;
  if (max === 0) return [];
  const close: Array<{ city: IndexedCity; distance: number }> = [];
  for (const city of cities) {
    if (!countries.includes(city.country)) continue;
    const distance = Math.min(...city.variants.map((v) => editDistance(name, v, max)));
    if (distance <= max) close.push({ city, distance });
  }
  return close.sort((a, b) => a.distance - b.distance || b.city.population - a.city.population);
}

/**
 * Autocomplete. Accepts "Bru", "Brussels" or "Brussels, Belgium", with the
 * country in any language. Exact name matches first, then prefix matches,
 * each by population.
 */
export function searchCities(query: string, limit = 8): City[] {
  const [rawName, ...rest] = query.split(",");
  const name = normalizeText(rawName ?? "");
  if (name.length < 2) return [];
  const countryText = rest.join(" ").trim();
  const { codes } = countryText ? countryCodesFor(countryText) : { codes: [] };
  return search(name, codes.length > 0 ? codes : null, limit).map(toCity);
}

/**
 * Best guess for a Wrapped location string like "Brussels, Belgium". Stricter
 * than autocomplete: when the country can't be read, only an exact city name
 * counts, so it never silently picks a same-named town elsewhere.
 *
 * OCR splits long names at line breaks ("Kuwait, City, Kuwait",
 * "San Pedro, Sula, Honduras") and cuts the country short ("Auckland, New"),
 * so it tries the readings in order of how likely they are.
 */
export function resolveCity(locationText: string): City | null {
  const parts = locationText
    .split(",")
    .map((part) => normalizeText(part))
    .filter(Boolean);
  if (parts.length === 0 || parts.join(" ").length < 2) return null;
  if (parts.length === 1) {
    const [best] = search(parts[0], null, 1);
    return best ? toCity(best) : null;
  }

  const { codes, sure } = countryCodesFor(parts[parts.length - 1]);
  if (codes.length > 0) {
    const before = parts.slice(0, -1);
    const names = [before.join(" "), before[0], before.slice(1).join(" ")].flatMap((n) =>
      // "Ormoc City" is "Ormoc" in GeoNames.
      n.endsWith(" city") ? [n, n.slice(0, -5)] : [n],
    );
    const tries = [...new Set(names)].filter((n) => n.length >= 2);
    for (const name of tries) {
      const [best] = search(name, codes, 1, true);
      if (best) return toCity(best);
    }
    // A guessed country plus a loose spelling is too much guessing ("Cayenne, Frans"
    // must not become Mayenne, France), so only a country we're sure of allows it.
    if (sure) {
      for (const name of tries) {
        const [best] = search(name, codes, 1);
        if (best) return toCity(best);
      }
    }
  }
  // No country we can read: the comma may sit inside the name ("Santiago de los, Caballeros").
  const [whole] = search(parts.join(" "), null, 1, true);
  return whole ? toCity(whole) : null;
}
