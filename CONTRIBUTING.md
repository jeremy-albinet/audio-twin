# Contributing to TwinFinder

Thanks for helping! Bug reports, fixes, new Wrapped languages and design ideas are all welcome.

## Get it running (about 2 minutes)

You need [Node.js](https://nodejs.org) 20 or newer. No accounts or keys are needed: without Supabase keys the app
runs in **demo mode**, with fake demo users and data kept in memory.

```bash
git clone https://github.com/HuseyinYeldan/audio-twin.git
cd audio-twin
npm install
npm run dev
```

Open http://localhost:3000, sign in as a demo person (Alex, Sam or Robin), and try the flow. On the status page,
**"Demo: simulate my twin signing up"** shows the match reveal.

## Before you open a pull request

Run the same checks CI runs:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

- Keep pull requests small and about one thing. For a bigger change, open an issue first so we can agree on the approach.
- Add or update tests for behavior changes: parser changes in `tests/parse.test.ts` or `tests/languages.test.ts`,
  matching in `tests/matching.test.ts`, full flows in `tests/service.test.ts`.
- Database changes go in a new numbered file in `supabase/migrations/`. Never edit a migration that already exists.
- Match the existing style: TypeScript, Tailwind, small functions, comments that explain *why*.

## Privacy rules (important)

Wrapped screenshots show real people's age, star sign, city and music taste.

- **Never commit real screenshots** or text copied from someone's card. Use made-up names and values in tests.
- `examples/` and `tests/fixtures/` are gitignored for this reason. Keep your own screenshots there for local OCR tests.
- Don't paste real cards into issues. Blur or retype them with fake values.
- Never commit `.env.local` or any key. Demo mode needs none.

## Adding a Wrapped language

Card wording lives in `src/lib/ocr/languages.ts`. From a screenshot of each card (location and connection), add the
phrases for that language, then add a test in `tests/languages.test.ts` with **retyped, made-up** card text.

## Where things are

See the "How it works" table in the [README](README.md), and [PLAN.md](PLAN.md) for the full design.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE) and that you'll follow
the [Code of Conduct](CODE_OF_CONDUCT.md).
