# CLAUDE.md

Working guide for Claude Code (and humans) in this repo. This file holds the essentials; the detailed rules live in `.claude/guides/` and are pulled in below.

## Project

RecipAI: a recipe PWA with local storage and sync. Next.js 16 App Router, Dexie.js (IndexedDB) on the device, Supabase Postgres on the server, AI recipe parsing through a Gemini model chain (led by `gemini-2.5-flash`, with DeepSeek and OpenAI fallbacks; see `lib/ai.ts`). Hosted on Vercel.

## Commands

```
bun run dev          # start dev server (Turbopack)
bun run test         # run Vitest - NOT "bun test" (Bun's native runner, breaks Vitest globals)
bun run test --run   # single Vitest pass (what the pre-commit hook runs)
bun run typecheck    # tsc --noEmit
bun run check:ci     # Biome lint + format check + doc quote check - warnings = errors in CI, always run before pushing
bun run build        # production build (webpack, required for @serwist/next)
bun run docs         # preview the MkDocs site
```

## Before considering work complete

1. `bun run check:ci` - must be clean (warnings = errors)
2. `bun run typecheck` - clean
3. `bun run test` - all tests green
4. If UI changed - verify in the browser, test the golden path
5. Clean code check - run the `clean-functions`, `clean-names` and `clean-general` skills against any new or modified files
6. Docs sync - if the change touches anything documented under `docs/`, update the relevant page in the same unit of work (see the docs guide)

## Most critical rules

- **Navigation:** always use `useNavigate()` from `lib/transitions.ts`, never `router.push` directly. Never hardcode route strings; import them from `lib/routes.ts`. Close stack-pushed views with `navigate.back(...)`, never `navigate.replace(...)` (details in the patterns guide).
- **Never swallow Promise rejections.** If you `.catch()` to set error state, re-throw.
- **API routes:** gate with `requireSession()` from `@/lib/auth/require-session` and answer errors with `ApiError` from `@/lib/api-errors`.
- **No `any`, no `!` non-null assertions, no direct `console.*`** (use `logger` from `@/lib/logger`).
- **Every component lives in its own folder with an `index.tsx`.**
- **Never commit or push without an explicit instruction from the user.**
- **The database is read-only for AI.** Inspect it through the MCP; any mutation is a reviewed script the user runs.

## Guides

| Guide | Purpose |
|---|---|
| `.claude/guides/patterns.md` | Navigation stack, critical runtime patterns, API route conventions, telemetry |
| `.claude/guides/code-style.md` | Things to avoid: types, logging, inline styles, icons, naming, imports |
| `.claude/guides/components.md` | Component folder structure, design tokens and Tailwind v4 gotchas |
| `.claude/guides/testing.md` | Test layout, mocking rules and conventions |
| `.claude/guides/git-and-tasks.md` | Commits, hooks, scripts folder and task tracking |
| `.claude/guides/docs.md` | The published `docs/` site and which page covers what |
| `.claude/guides/tools.md` | MCP servers, skills and graphify |
| `.claude/guides/refactor-playbook.md` | TEMPORARY: step-by-step playbook for the current `components/` cleanup pass |

@.claude/guides/patterns.md
@.claude/guides/code-style.md
@.claude/guides/components.md
@.claude/guides/testing.md
@.claude/guides/git-and-tasks.md
@.claude/guides/docs.md
@.claude/guides/tools.md
@.claude/guides/refactor-playbook.md
