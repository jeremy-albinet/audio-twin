/** Working product name. Must never contain "Spotify" (see PLAN.md §9). */
export const APP_NAME = "TwinFinder";

export const WRAPPED_YEAR = 2026;

/**
 * The age shown on a Wrapped twin card is taken at Wrapped time, so a user's
 * own age is computed at this same date to compare like with like.
 */
export const WRAPPED_REFERENCE_DATE = new Date(Date.UTC(2026, 11, 1));

/** Spotify launched in 2006; nobody can have joined earlier. */
export const FIRST_JOIN_YEAR = 2006;

export const STRONG_MATCH_SCORE = 80;
export const POSSIBLE_MATCH_SCORE = 60;
/** Two top candidates closer than this are ambiguous: wait for more data. */
export const AMBIGUITY_MARGIN = 5;
/** Editing more twin-card fields than this after OCR turns auto-reveal off. */
export const MAX_EDITS_FOR_AUTO_REVEAL = 3;
export const MATCH_EXPIRY_DAYS = 14;
/** How often someone may change their own details in Settings, so nobody fishes with fake birthdays. */
export const MAX_SELF_CHANGES = 3;

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
