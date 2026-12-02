// Server-side city lookup backed by GeoNames data (all-the-cities, MIT).
// Runs offline: no geocoding API, no cost.
import allTheCities from "all-the-cities";
import { countryCodeFromName, countryName } from "./country";
import { normalizeText } from "./text";
import type { City } from "./types";

export { countryName };

interface IndexedCity {
  id: number;
  name: string;
  norm: string;
  altNorm: string;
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

let index: IndexedCity[] | null = null;
let byId: Map<number, IndexedCity> | null = null;

function load(): IndexedCity[] {
  if (index) return index;
  index = allTheCities
    .map((c) => ({
      id: c.cityId,
      name: c.name,
      norm: normalizeText(c.name),
      altNorm: c.altName ? normalizeText(c.altName) : "",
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

/** Levenshtein distance, giving up once it exceeds `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, current[j]);
    }
    if (best > max) return max + 1;
    previous = current;
  }
  return previous[b.length];
}

interface ParsedQuery {
  name: string;
  /** Country text after the comma, if any. */
  countryText: string;
  /** Its ISO code, when we recognise it in any language. */
  countryCode: string | null;
}

function parseQuery(query: string): ParsedQuery {
  const [rawName, ...rest] = query.split(",");
  const countryText = rest.join(" ").trim();
  return {
    name: normalizeText(rawName ?? ""),
    countryText,
    countryCode: countryText ? countryCodeFromName(countryText) : null,
  };
}

function search({ name, countryCode }: ParsedQuery, limit: number): IndexedCity[] {
  const cities = load();
  const exact: IndexedCity[] = [];
  const prefix: IndexedCity[] = [];
  for (const city of cities) {
    if (countryCode && city.country !== countryCode) continue;
    if (city.norm === name || city.altNorm === name) exact.push(city);
    else if (city.norm.startsWith(name) || (city.altNorm && city.altNorm.startsWith(name))) prefix.push(city);
    if (exact.length >= limit) break;
  }
  if (exact.length > 0 || !countryCode) return [...exact, ...prefix].slice(0, limit);

  // No exact name in that country: Wrapped may use a translated name ("Lucerna"
  // or "Lucerne" for Luzern, "Milano" for Milan). Close spellings there rank
  // above prefix matches, so "Milano" finds Milan before "Milano Marittima".
  const close = closeSpellings(cities, name, countryCode);
  const seen = new Set(close.map((c) => c.id));
  return [...close, ...prefix.filter((c) => !seen.has(c.id))].slice(0, limit);
}

/** Cities in `country` within a small edit distance of `name`, closest then biggest first. */
function closeSpellings(cities: IndexedCity[], name: string, country: string): IndexedCity[] {
  const max = name.length >= 7 ? 2 : name.length >= 4 ? 1 : 0;
  if (max === 0) return [];
  const close: Array<{ city: IndexedCity; distance: number }> = [];
  for (const city of cities) {
    if (city.country !== country) continue;
    const distance = editDistance(name, city.norm, max);
    if (distance <= max) close.push({ city, distance });
  }
  return close
    .sort((a, b) => a.distance - b.distance || b.city.population - a.city.population)
    .map((c) => c.city);
}

/**
 * Autocomplete. Accepts "Bru", "Brussels" or "Brussels, Belgium", with the
 * country in any language. Exact name matches first, then prefix matches,
 * each by population.
 */
export function searchCities(query: string, limit = 8): City[] {
  const parsed = parseQuery(query);
  if (parsed.name.length < 2) return [];
  return search(parsed, limit).map(toCity);
}

/**
 * Best guess for a Wrapped location string like "Brussels, Belgium". Stricter
 * than autocomplete: if the country isn't one we recognise, it returns null so
 * the user picks, instead of silently choosing a same-named town elsewhere.
 */
export function resolveCity(locationText: string): City | null {
  const parsed = parseQuery(locationText);
  if (parsed.name.length < 2) return null;
  if (parsed.countryText && !parsed.countryCode) return null;
  const [best] = search(parsed, 1);
  return best ? toCity(best) : null;
}
