# Audio Twin Finder: Plan

> Working name. The final name must not contain "Spotify" (see [Branding](#9-branding--legal)).

## 1. What it is

Spotify Wrapped 2026 shows each user an anonymous **audio twin**: a city, an age, a star sign, a listening time, a join date, a shared artist path, and two of: a shared genre, how many top artists they share, a song they both played, and their listening age. This app lets people upload that twin card, add their own details, and get matched with their real twin when that person signs up too. Both twins have to agree before either one sees the other's contact details.

**Principles**
- **$0 to run** at launch: OCR runs in the browser, there are no emails, and everything uses free tiers.
- **Privacy first:** users never browse or search other users. The only thing ever shown is a chosen contact, and only to a confirmed match.
- **Mobile first:** people arrive from their Wrapped story on their phone.

---

## 2. User flow

```
Landing → Sign in (Google) → 1 Upload twin card → 2 Review twin details
→ 3 About you → 4 How your twin can reach you → 5 Consent & submit
→ Status page ("Still searching…") → Match page
```

| Step | What happens |
|---|---|
| **Landing** | Explains the idea in one story-style screen, then "Find my twin". |
| **Sign in** | Google sign-in only. Free, gives a verified account, and needs no emails. |
| **1. Upload** | The user uploads both Wrapped twin screenshots (the location card and "How you're connected"). OCR runs in the browser. |
| **2. Review twin details** | The parsed fields sit next to the screenshot. Fields OCR wasn't sure of are outlined in yellow. Editing a field shows: *"Make sure this matches your screenshot exactly. Wrong details mean we can't find your twin."* |
| **3. About you** | Birthday (gives age and star sign; only the derived values are stored), city (autocomplete), Spotify join month and year, usual listening time. "Not sure" is allowed for join date and listening time. |
| **4. Reach me** | One or more contacts: Instagram, TikTok, X, Snapchat, Discord, Telegram, Spotify profile, Other. One is marked preferred. Optional short note. Phone or WhatsApp shows a visibility warning. |
| **5. Consent** | A checkbox that isn't pre-ticked: *"Show my contacts to a strong mutual match automatically."* Links to the privacy policy. Then Submit. |
| **Status** | "Still searching…", plus a shareable "Looking for my audio twin" card to bring more people in. |
| **Match** | Shows why it matched, the twin's contacts, a match code and a ready-made first message (see §5). |

---

## 3. Data captured

### From the twin card (OCR, editable)
| Field | Example | Type |
|---|---|---|
| Location | "Brussels, Belgium" | city id plus lat/lng (resolved from the city dataset) |
| Age | 24 | int |
| Star sign | Leo | enum (12) |
| Usually listens | Early evening | enum: early_morning / morning / afternoon / early_evening / evening / night / late_night (neighbours get half credit) |
| Joined Spotify | June 2019 | year plus month |
| Artist path | Paper Moths → Velvet Coast | two strings, normalised |
| Listening age | 40s | decade int |
| Shared genre | Shoegaze | string, normalised; only compared between cards in the same language |
| Top artists in common | 17 | int |
| Song you both played | Paper Lanterns by June Harbor, 49+ times | title, artist, play count |
| Card language | it | ISO 639-1 |

### About you (self-reported)
Age and star sign (derived from the birthday, which is then **discarded**), city, join year and month (nullable), listening time (nullable).

### Contacts
Platform, handle, preferred flag, optional note.

---

## 4. OCR pipeline (client-side, free)

1. **Library:** `tesseract.js`, running in a Web Worker so the UI stays responsive.
2. **Preprocessing** on a canvas: crop to the text area, upscale ×2, grayscale, **invert** (the lime-on-dark text becomes dark-on-light), then threshold.
3. **Card detection:** use the text anchors to tell which screenshot is which. There are two layouts: the in-app story and the image from "Share this story".
   - `"Your audio twin is close to"` / `"Located close to:"` means the location card.
   - `"How you're connected"` / `"How We're Connected"` means the connection card.
4. **Field parsing** with anchors and regex:
   - Location: the line after "close to".
   - Age, Star sign, Usually listens, Joined Spotify: the value under each label.
   - `hop|jump from (.+) to (.+) without` gives the artists.
   - `ages are both in the (\d0)s` gives the listening age.
   - `share|have (.+) as a top genre` gives the genre.
   - `(\d+) of your|our top artists are the same` gives the shared-artist count.
   - `played (.+) by (.+) more than (\d+) times` gives the shared song.
5. **Confidence:** Tesseract's per-word confidence below a threshold marks that field yellow.
6. **Fallback:** if parsing fails, the form is still shown, empty, for manual entry.
7. **Stored with the submission:** the parsed values plus an `edited_fields` list. **Screenshots never leave the device.**

**Languages:** each Wrapped language has an entry in `src/lib/ocr/languages.ts` (labels, star signs, listening times, sentence patterns) and its own Tesseract model, picked in the upload step. English, Italian and Turkish are in. For any other language the parser still reads the values on their own: a 2-digit age next to a star sign (names in ~10 languages), "month year" (month names for ~20 locales from `Intl`), and the "City, Country" line (country names in ~30 locales from `Intl`). The rest is typed in. Adding a language needs one real screenshot of each card.

---

## 5. Matching

Runs on the server **every time a submission is created or changed**, against all waiting submissions.

### Directions
For a new submission **N** and a waiting submission **W**:
- **Forward:** does N's "about you" fit W's twin card?
- **Backward:** does W's "about you" fit N's twin card?
- **Shared fields:** the artist pair (order ignored), genre and listening age should be the same on both twin cards.

### Hard filters (must match exactly when both sides know the value)
- Age
- Star sign
- Join year and month (skipped if either side said "Not sure")

The candidate query narrows by these first, using indexed columns.

### Soft score (0–100)
| Signal | Weight | Rule |
|---|---|---|
| Location | 30 | ≤ 25 km: full, ≤ 100 km: half, more: 0 |
| Artist pair | 30 | same pair on both cards |
| Genre | 15 | same on both cards |
| Listening time | 15 | same, or skipped if unknown (weights re-normalised) |
| Listening age decade | 10 | same on both cards |

- **Mutual score** = min(forward, backward).
- **Strong match** = mutual, hard filters pass, score ≥ 80.
- If several candidates are within 5 points of each other, nobody is notified; wait for more data.

### Reveal rules
| Case | Result |
|---|---|
| Strong mutual match **and** both ticked auto-reveal | Revealed immediately to both |
| Strong mutual match, one or neither ticked auto-reveal | Pending: each person accepts on their status page |
| One-way, or score 60–79 | Pending, shown as a "possible match", needs both to accept |
| Score < 60 | Not a match |
| Pending for 14 days | Expires and both go back to searching. The other side is never told "they declined". |

### Match page shows
- ✅ The checks built from **the viewer's own twin card** (nothing new is revealed), plus the confidence %.
- The twin's contacts (preferred first, as tappable links).
- A **match code** like `TWIN-4821`, the same for both people.
- A ready-made first message with a copy button:
  > Hey! I think we're Spotify audio twins 🎧 Paper Moths → Velvet Coast, Shoegaze. Match code TWIN-4821.
- Buttons: "Not my twin / report", "Unmatch", and "Was this really your twin?" (yes/no feedback for tuning).

---

## 6. Privacy & safety

- **No browsing or search.** The API never returns another user's data except through a revealed match.
- **Database Row Level Security:** users read only their own rows. Contacts are readable only through a security-definer function that checks for a `revealed` match.
- **Data minimisation:** no screenshots, no birthday (only age and sign), no email beyond the auth account.
- **Fake card defence:**
  - Auto-reveal is **mutual only**. A stalker can't fake the target's own twin card.
  - If more than 3 twin-card fields were edited after OCR, auto-reveal is turned off for that submission.
  - One active submission per account, and a limited number of resubmits.
- **Reports:** "Not my twin / report" hides the contact and flags the account.
- **Delete my data:** one button that removes the submission, contacts and matches.
- **GDPR:** explicit consent checkbox (not pre-ticked), a clear privacy policy page, and deletion on request.

---

## 7. Tech stack (all free tiers)

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js (App Router) + TypeScript** | One codebase for UI and server actions |
| Styling | **Tailwind CSS** + CSS for grain and gradients | Fast iteration on the Wrapped-style look |
| Animation | **Framer Motion** | Story transitions and reveal moments |
| Auth + DB | **Supabase** (Postgres, Google auth, RLS) | Free tier, RLS built in |
| OCR | **tesseract.js** (Web Worker) | Runs in the browser, $0 |
| Cities | **GeoNames `cities15000`** bundled as JSON | Offline autocomplete and lat/lng, no API costs |
| Share images | **`next/og` (Satori)** | Generates 9:16 share cards |
| Hosting | **Vercel** (Hobby) | Free, made for Next.js |
| Tests | **Vitest** | Parser and matcher unit tests |

---

## 8. Data model (Postgres)

```sql
profiles      (id uuid pk = auth.users.id, created_at)

submissions   (id, user_id unique,
               -- about you
               self_age, self_sign, self_city_id, self_lat, self_lng,
               self_join_year?, self_join_month?, self_listen_time?,
               -- twin card
               twin_city_id, twin_lat, twin_lng, twin_age, twin_sign,
               twin_listen_time?, twin_join_year?, twin_join_month?,
               artist_a, artist_b, genre, listening_age_decade,
               -- meta
               ocr_raw jsonb, edited_fields text[], auto_reveal bool,
               status ('searching' | 'matched'), created_at, updated_at)

contacts      (id, user_id, platform, handle, is_preferred, note)

matches       (id, sub_a, sub_b, score, kind ('mutual' | 'one_way'),
               code, status ('pending' | 'revealed' | 'expired' | 'reported'),
               a_accepted, b_accepted, created_at, expires_at)

reports       (id, match_id, reporter_id, reason, created_at)
feedback      (match_id, user_id, was_twin bool)
```

Indexes: `(twin_age, twin_sign)` and `(self_age, self_sign)` for the candidate query.

---

## 9. Branding & legal

- **Not affiliated with Spotify.** No Spotify logo, wordmark, the official twin icon, or "Spotify" in the app name or domain. Footer: *"Not affiliated with or endorsed by Spotify."*
- Uses its own name and logo (TBD).
- Users upload their own screenshots. The app doesn't store or redistribute them.

---

## 10. Design direction

**Mood:** inspired by **Wrapped 2026** and the Spotify app, but with its own identity. Dark, grainy, glowing and story-paced.

### Look
- **Background:** near-black `#0E0E0E` with an animated **film-grain** overlay (an SVG noise filter at low opacity).
- **Holographic blobs:** large blurred radial gradients in coral `#FF5A5F`, pink `#F28AB2`, lilac `#B9A6FF`, cyan `#5EE6E0` and green `#3E8E41` that drift slowly behind content, like the thermal-map globe in Wrapped.
- **Accent:** lime `#D7F57A` for headings and key values (as in "Brussels, Belgium" on the card).
- **Glow rings:** avatars and the match visual sit in circular rings with a coral, lilac and cyan glow.
- **Surfaces:** Spotify-style dark cards `#181818` / `#242424`, 8–12 px radius.
- **Buttons:** white pill as the primary ("Find my twin"), outline pill as the secondary, both full-width on mobile.

### Type (free fonts)
- **Display:** a wide, bold geometric sans such as **Unbounded** or **Familjen Grotesk**, for big lime headlines.
- **Body / UI:** **DM Sans** or **Inter**.
- Label/value pairs like the card: a small white label above a bold lime value ("Age / **24**").

### Layout & motion
- **Story format:** each step is a full-height 9:16 screen with a progress bar at the top, a "Next ↓" affordance and swipe or tap to advance.
- **Reveal moment:** when a match is found, two glow rings slide together and merge, the confidence counts up, then the contacts fade in.
- **Respects `prefers-reduced-motion`.**

### Screens to design
1. Landing (story intro)
2. Sign in
3. Upload (dropzone with sample screenshot hints)
4. Review twin details (screenshot preview beside the editable label/value grid)
5. About you
6. Reach me (platform chips and handle inputs)
7. Consent & submit
8. Status: searching (pulsing ring, share button)
9. Match reveal (animated) and match details
10. Settings (edit contacts, delete data), Privacy, Terms
11. Share cards (9:16): "Looking for my audio twin" and "I found my audio twin"

---

## 11. Build milestones

| # | Milestone | Done when |
|---|---|---|
| **M0** | Project setup | Next.js, Tailwind and Supabase connected, deployed to Vercel |
| **M1** | Design system | Colours, fonts, grain, gradient blobs, pill buttons, story layout component |
| **M2** | Auth + DB | Google sign-in, schema, RLS policies |
| **M3** | OCR + review | Upload, worker OCR, parser (unit-tested on the sample screenshots), review screen with confidence highlights |
| **M4** | About you + contacts + consent | All forms validated, submission saved |
| **M5** | Matching | Candidate query, scoring, reveal rules, expiry job; unit tests for the scoring cases |
| **M6** | Status + match pages | Searching state, reveal animation, contacts, match code, message template, report and unmatch |
| **M7** | Share cards + polish | OG image cards, empty and error states, reduced motion, accessibility pass |
| **M8** | Launch prep | Privacy policy, terms, delete-my-data, rate limits, seed test data, final QA |

---

## 12. Open questions

- App name and logo.
- Which Wrapped languages to add next (needs one real screenshot of each card per language).
- The reference date for "age" on the card (Wrapped release date) so self-age is computed the same way.
- Whether Spotify's twin relationship is symmetric. Watch the feedback data and tune the one-way rules.
