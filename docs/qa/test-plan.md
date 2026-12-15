# Test Plan

How RecipAI is tested: what is covered, at which level, against what environment, and when a change is ready to ship. The test cases live in [Test Cases](test-cases.md), the open findings in [Bug Reports](bug-reports.md), and the commands in [Run Tests](../how-to/run-tests.md).

## Scope

In scope, by risk:

| Area | Why it matters | Level |
|---|---|---|
| Link import (the main way recipes arrive) | Core flow; every saved recipe starts here | E2E (parse cache), unit, manual for live parses |
| Recipe detail, edit, delete, undo | Daily use; data loss risk | E2E, unit |
| Sync between device and server | Server-wins reconcile can overwrite or resurrect data | E2E, unit |
| Offline reading and the PWA shell | The app is installed and used in kitchens with poor signal | E2E |
| Sign-in (passkey, Google, Telegram) and account isolation | Access to a user's library | E2E (passkey, isolation), manual (Google, Telegram) |
| Bilingual UI (English, Ukrainian) | Both are first-class | E2E, unit |
| API contract (auth, validation, status codes) | Used by the app, the Telegram bot and the AI connector | E2E (API), unit |

Out of scope for automation, covered manually before a release that touches them:

- Live AI parsing (Gemini, DeepSeek, OpenAI): billed per call and non-deterministic. E2E uses the parse cache instead.
- Photo and social-post import (Instagram, TikTok, YouTube, X): need paid scraping and transcription services.
- Google OAuth and Telegram sign-in: third-party consent screens.
- Web push and Telegram bot notifications: need real devices and a bot token.
- Maintenance mode: a global switch with a 30-second server cache, which would disturb parallel tests.

Firefox is out of scope: the supported browsers are Chrome, Safari and the Telegram in-app browser.

## Levels

- **Unit and integration (Vitest).** Route handlers, data logic, hooks and components with mocked boundaries. Fast, run on every commit by the pre-commit hook and in CI.
- **End to end (Playwright).** A production build (`next build --webpack`, with the service worker) in real browsers, against a throwaway Postgres (pgvector) and Redis. Specs assert what the user sees and, where it matters, what Postgres stored.
- **Manual.** Exploratory sessions and the manual cases in [Test Cases](test-cases.md), on a real phone for PWA install, push and Telegram.

## Environments

| Environment | Used for | Data |
|---|---|---|
| Local, `bun run e2e` | Writing and debugging tests | Containers from `e2e/compose.yaml` (tmpfs) |
| GitHub Actions, `E2E` workflow | Every push and pull request to main, nightly at 03:00 UTC, on demand | Service containers, fresh each run |
| Production | Manual smoke after a deploy ([Smoke Checklist](smoke-checklist.md)) | Real users; never used by automated tests |

The e2e build runs with `NODE_ENV=test`, so it reads only `.env.test` (throwaway values, no service keys). The seed script and the Redis reset both refuse a non-local host.

Browsers: desktop Chrome (`chromium` project) and WebKit at iPhone 15 Pro size, 393x659 (`mobile-safari` project), in parallel.

## Test data

- Three seeded accounts (`e2e/data/users.ts`): one per browser project, so the projects never share data, and a second user for the isolation test.
- Recipes are created per test through the API and deleted after it (`recipes` fixture).
- Link imports hit finished parses seeded for reserved `.test` URLs, so no test scrapes a page or calls an AI model.
- Rate-limit counters in Redis are cleared at the start of each run.

## Entry and exit criteria

A change is ready to merge when:

- `bun run check:ci`, `bunx tsc --noEmit` and `bun run test` pass (enforced by the pre-commit hook and the CI workflow).
- The E2E workflow passes on both browser projects.
- Any new bug found has a report in [Bug Reports](bug-reports.md) and, where it can be automated, a test marked `test.fail()` with its id.

A test marked `test.fail()` passes while its bug exists. When the bug is fixed the test fails, which is the signal to remove the marker and close the report.

## Defect management

Severity describes the impact; priority describes how soon to fix it.

| Severity | Meaning |
|---|---|
| Critical | Data loss or a security hole for many users; no workaround |
| Major | A main flow is broken or loses data in a realistic case |
| Minor | Wrong or confusing behaviour with a workaround |
| Trivial | Cosmetic, or an API detail no client depends on |

| Priority | Meaning |
|---|---|
| P1 | Fix before the next release |
| P2 | Fix soon, in the next few releases |
| P3 | Fix when the area is next touched |
| P4 | Backlog |

Each report states the environment, steps, expected and actual result, evidence (the test that pins it, or the code path) and a status. Reports are written first and fixed after a decision; a found bug is not fixed silently inside a test change.

## Risks

- **Server-wins sync** can overwrite an offline edit and resurrect an offline delete. This is an accepted tradeoff (see [Local Storage & Sync](../explanation/local-storage-and-sync.md)); a test pins it so a change in behaviour is noticed.
- **Timing.** Sync has a 90-second grace window. Tests that need time to pass move `Date.now()` forward rather than waiting.
- **Shared rate limits.** Every local worker is the same IP; each worker sends its own `X-Forwarded-For` so they don't throttle each other.
