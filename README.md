# RecipAI

[![CI](https://github.com/Sailarn/RecipAI/actions/workflows/ci.yml/badge.svg)](https://github.com/Sailarn/RecipAI/actions/workflows/ci.yml)
[![E2E](https://github.com/Sailarn/RecipAI/actions/workflows/e2e.yml/badge.svg)](https://github.com/Sailarn/RecipAI/actions/workflows/e2e.yml)

AI-powered recipe management app. Import from any recipe URL, supported social post, photo, or pasted recipe text — recipes are parsed by AI and saved to your device. No account required; sign in to sync across devices. Claude can also work with your recipe library through the RecipAI connector.

## Features

- **AI import** — paste a URL or upload a photo; the app extracts title, ingredients, steps, and images automatically
- **Text import** - paste recipe text (for example an answer from an AI chat) and the app structures it into a recipe
- **Social imports** — Instagram posts/Reels, TikTok, YouTube videos/Shorts, and X/Twitter posts are parsed through caption, transcript, media, and image context
- **Collections** — organise recipes into named groups
- **Sharing** — publish a recipe with a shareable link or save a copy of someone else's public recipe
- **Ingredient vocabulary** — ingredients are normalised to a shared vocabulary across your recipes
- **Pantry** — track what you have at home
- **AI assistant connector** - RecipAI is a remote MCP server (`/api/mcp`) that AI assistants connect to with OAuth sign-in. It is listed in Claude's connector directory, so Claude can search, read, save, edit and import recipes in your library from a chat. ChatGPT can use it as a custom connector; it is not listed in ChatGPT's app directory
- **Sync** — sign in to back up and access recipes across devices
- **PWA** — installable on iOS and Android, works offline for browsing saved recipes
- **Bilingual** — Ukrainian 🇺🇦 and English 🇬🇧

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS v4, Radix UI, Motion |
| Local storage | Dexie.js (IndexedDB) |
| Database | Supabase Postgres, Drizzle ORM |
| Auth | better-auth (Google, Passkey, Telegram) |
| AI | Gemini + OpenAI fallback |
| Scraping | PhantomJsCloud (primary), scrape.do (fallback) |
| Images | ImageKit |
| Infrastructure | Redis (rate limiting), Sentry, Serwist (PWA) |
| i18n | next-intl |
| Testing | Vitest, React Testing Library, Playwright |

## Getting started

```bash
bun install
cp .env.example .env.local   # fill in required vars
DATABASE_URL="$SUPABASE_MIGRATION_URL" bun run db:migrate
bun run dev
```

Use a direct Supabase connection (port 5432), or its session pooler from an IPv4-only host, for `SUPABASE_MIGRATION_URL`. See [docs/tutorial/getting-started.md](docs/tutorial/getting-started.md) for the full setup guide including required environment variables.

## Commands

```bash
bun run dev           # dev server (Turbopack, localhost:3000)
bun run build         # production build (webpack — required for PWA)
bun run test          # Vitest (watch mode)
bun run test --run    # Vitest (single run, CI)
bun run check:ci      # Biome lint + format check (warnings = errors)
bun run typecheck     # TypeScript without emitting files
bun run docs          # MkDocs preview (localhost:8100)
bun run docs:build    # strict documentation build
```

## Testing

- **Unit and integration:** Vitest and React Testing Library, run by the pre-commit hook and in CI.
- **End to end:** Playwright in desktop Chrome and mobile Safari, against a production build with its service worker and a throwaway Postgres and Redis. The suite covers link import, recipe edit and delete, sync on sign-in and between devices, offline use, passkeys, both languages and the API, and checks stored data with SQL. It runs on pushes and pull requests to main (docs-only pushes skip it) and nightly (`.github/workflows/e2e.yml`).

```bash
bun run e2e:db   # start the test database and Redis, migrate, seed
bun run e2e      # build, start and run the suite
```

The [test plan](docs/qa/test-plan.md) and [test cases](docs/qa/test-cases.md) live with the docs, along with [how AI agents help with QA](docs/qa/test-plan.md#how-ai-is-used-in-qa); [Run Tests](docs/how-to/run-tests.md) has the details. Bugs are tracked as [GitHub issues labelled bug](https://github.com/Sailarn/RecipAI/issues?q=label%3Abug).

## Docs

Developer documentation lives in `docs/` and is viewable with `bun run docs`.
