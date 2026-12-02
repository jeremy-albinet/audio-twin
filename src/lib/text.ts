import { MONTHS } from "./constants";
import type { ListenTime, Sign } from "./types";

// Letters that don't decompose into a base letter + accent, so NFKD leaves them alone.
const FOLD: Record<string, string> = { ı: "i", ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe" };

/** Lowercase, strip accents and punctuation, collapse whitespace. Keeps any script (e.g. Cyrillic). */
export function normalizeText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ıłøđßæœ]/g, (c) => FOLD[c])
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function signLabel(sign: Sign): string {
  return capitalize(sign);
}

export function listenTimeLabel(time: ListenTime): string {
  return capitalize(time.replace("_", " "));
}

export function joinLabel(year: number | null, month: number | null): string | null {
  if (!year || !month) return null;
  return `${MONTHS[month - 1]} ${year}`;
}

/** "Porto, Portugal", or "Lisbon, OH, United States" when the region tells towns apart. */
export function cityLabel(city: { name: string; countryName: string; region?: string }): string {
  return city.region ? `${city.name}, ${city.region}, ${city.countryName}` : `${city.name}, ${city.countryName}`;
}

/** Levenshtein distance, giving up once it exceeds `max`. */
export function editDistance(a: string, b: string, max: number): number {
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
