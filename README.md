# TwinFinder

Find your Spotify Wrapped 2026 **audio twin**. Upload your twin card, add your own details, and when your twin does
the same you're matched. Contacts are only revealed on a mutual match. See [PLAN.md](PLAN.md) for the full design.

> Fan project. Not affiliated with or endorsed by Spotify.

## Run it locally (demo mode, no setup)

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no Supabase keys the app runs in **demo mode**:

- Sign in as a demo person (Alex, Sam or Robin).
- Data lives in server memory and resets when the dev server restarts.
- On the status page, **"Demo: simulate my twin signing up"** creates your twin so you can see the match reveal.
- To test two real people, sign in as Alex in one browser and Sam in a private window.

## Go live with Supabase (free tier)

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in [`supabase/migrations/`](supabase/migrations) in order.
3. **Authentication → Providers → Google**: enable it with a Google OAuth client
   ([guide](https://supabase.com/docs/guides/auth/social-login/auth-google)).
4. **Authentication → URL Configuration**: add `http://localhost:3000/auth/callback` and your production
   `https://<domain>/auth/callback` to the redirect URLs.
5. Copy `.env.example` to `.env.local` and fill in the URL, anon key and service-role key
   (**Project Settings → API**). Never expose the service-role key to the browser.
6. Deploy to Vercel and add the same three env vars there.

## How it works

| Piece | Where |
| --- | --- |
| OCR (in the browser, tesseract.js) | `src/lib/ocr/browser.ts`, `enhance.ts` |
| Twin-card parser | `src/lib/ocr/parse.ts` |
| Matching rules and scoring | `src/lib/matching.ts` |
| City search (offline GeoNames data) | `src/lib/cities.ts`, `src/app/api/cities` |
| City names in other languages ("Wien", "Londres") | `src/data/city-aliases.json`, built by `scripts/build-city-aliases.mjs` |
| Submit, match, reveal, delete | `src/server/service.ts` |
| Storage (memory for demo, Supabase for real) | `src/server/repo/` |
| The 5-step "Find my twin" flow | `src/app/find/FindFlow.tsx` |
| Status and match reveal | `src/app/status/` |

## Tests

```bash
npm test
```

Covers the parser (both card layouts, Italian, Turkish, unknown languages), matching, contacts, cities and full service flows
(auto-reveal, accept, decline, delete). Two real-screenshot OCR suites run only when their images and an
`expected.json` (what each card says) are present. Both folders are gitignored because the screenshots are personal:

- `tests/fixtures/` (`twin-location.webp`, `twin-connection.webp`, `expected.json`)
- `examples/` (`a1.png` … `k2.png` plus `expected.json`: pairs keyed by letter, e.g. `{ "a": { "lang", "country", "card" } }`)

## Contributing

Contributions are welcome! Start with [CONTRIBUTING.md](CONTRIBUTING.md): it runs in demo mode with no keys or
accounts. Please never commit real Wrapped screenshots or card text. Report security or privacy problems privately
([SECURITY.md](SECURITY.md)).

## License

[MIT](LICENSE)

City data comes from [GeoNames](https://www.geonames.org/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)),
via [all-the-cities](https://github.com/zeke/all-the-cities) and `src/data/city-aliases.json`.

## Before launch

- Have the privacy policy and terms (`src/app/privacy`, `src/app/terms`) reviewed, and add a contact address.
- Pick the final name and logo (`APP_NAME` in `src/lib/constants.ts`).
- Check `WRAPPED_REFERENCE_DATE` matches how Wrapped computes the age on the card.
- Wrapped wording is known for English, Italian and Turkish. Other languages still get the age, sign, join date and place
  read on their own, and the rest is typed in. To add one, add an entry to `src/lib/ocr/languages.ts` from a real
  screenshot of each card.
