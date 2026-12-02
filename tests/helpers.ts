import type { City, SelfDetails, Submission, TwinCard } from "@/lib/types";

export const BRUSSELS: City = { id: 2800866, name: "Brussels", country: "BE", countryName: "Belgium", lat: 50.85045, lng: 4.34878 };
export const LEUVEN: City = { id: 2792482, name: "Leuven", country: "BE", countryName: "Belgium", lat: 50.87959, lng: 4.70093 };
export const ANTWERP: City = { id: 2803138, name: "Antwerpen", country: "BE", countryName: "Belgium", lat: 51.21989, lng: 4.40346 };
export const ISTANBUL: City = { id: 745044, name: "Istanbul", country: "TR", countryName: "Türkiye", lat: 41.01384, lng: 28.94966 };

const shared = {
  artistA: "Paper Moths",
  artistB: "Velvet Coast",
  genre: "Shoegaze",
  listeningAgeDecade: 30,
  sharedArtistCount: null,
  songTitle: null,
  songArtist: null,
  songPlays: null,
  lang: "en",
};

/** "You": lives in Istanbul; Spotify says the twin is a 26 y/o Gemini near Brussels. */
export const youSelf: SelfDetails = {
  age: 25,
  sign: "sagittarius",
  city: ISTANBUL,
  joinYear: 2015,
  joinMonth: 10,
  listenTime: "evening",
};
export const youCard: TwinCard = {
  city: BRUSSELS,
  age: 26,
  sign: "gemini",
  listenTime: "afternoon",
  joinYear: 2019,
  joinMonth: 6,
  ...shared,
};

/** The real twin: exactly what your card describes, and their card describes you. */
export const twinSelf: SelfDetails = {
  age: 26,
  sign: "gemini",
  city: BRUSSELS,
  joinYear: 2019,
  joinMonth: 6,
  listenTime: "afternoon",
};
export const twinCard: TwinCard = {
  city: ISTANBUL,
  age: 25,
  sign: "sagittarius",
  listenTime: "evening",
  joinYear: 2015,
  joinMonth: 10,
  ...shared,
};

let counter = 0;
export function submission(
  self: SelfDetails,
  twin: TwinCard,
  overrides: Partial<Submission> = {},
): Submission {
  counter += 1;
  return {
    id: `sub-${counter}`,
    userId: `user-${counter}`,
    self,
    twin,
    editedFields: [],
    autoReveal: true,
    status: "searching",
    contactNote: null,
    closestOptIn: false,
    selfChanges: 0,
    createdAt: new Date(2026, 11, 1).toISOString(),
    ...overrides,
  };
}
