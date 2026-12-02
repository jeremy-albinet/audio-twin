import type { Sign } from "./types";

/** First day of each sign, in calendar order. Capricorn wraps around the new year. */
const SIGN_STARTS: Array<[month: number, day: number, sign: Sign]> = [
  [1, 20, "aquarius"],
  [2, 19, "pisces"],
  [3, 21, "aries"],
  [4, 20, "taurus"],
  [5, 21, "gemini"],
  [6, 21, "cancer"],
  [7, 23, "leo"],
  [8, 23, "virgo"],
  [9, 23, "libra"],
  [10, 23, "scorpio"],
  [11, 22, "sagittarius"],
  [12, 22, "capricorn"],
];

export function signFromDate(month: number, day: number): Sign {
  let sign: Sign = "capricorn";
  for (const [m, d, s] of SIGN_STARTS) {
    if (month > m || (month === m && day >= d)) sign = s;
  }
  return sign;
}

/** Parses a strict YYYY-MM-DD date. Returns null for impossible dates. */
export function parseBirthDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function ageAt(birth: { year: number; month: number; day: number }, reference: Date): number {
  let age = reference.getUTCFullYear() - birth.year;
  const refMonth = reference.getUTCMonth() + 1;
  const refDay = reference.getUTCDate();
  if (refMonth < birth.month || (refMonth === birth.month && refDay < birth.day)) age -= 1;
  return age;
}
