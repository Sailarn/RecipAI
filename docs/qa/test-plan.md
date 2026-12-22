# Test Plan

How RecipAI is tested: what is covered, at which level, against what environment, and when a change is ready to ship. The test cases live in [Test Cases](test-cases.md), open bugs in [GitHub issues](https://github.com/Sailarn/RecipAI/issues?q=label%3Abug), and the commands in [Run Tests](../how-to/run-tests.md).

## Scope

In scope, by risk:

| Area | Why it matters | Level |
|---|---|---|
| Link import (the main way recipes arrive) | Core flow; every saved recipe starts here | E2E (parse cache), unit, manual for live parses |
| Recipe detail, edit, delete, undo | Daily use; data loss risk | E2E, unit |
| Sync between devices and the server | Each device keeps its own copy of the recipes and syncs it with the server. The installed app, the Telegram Mini App and the browser each count as a separate device, even on one phone, because each keeps its own storage. When copies differ the server wins, which can overwrite an edit or bring back a delete ([#5](https://github.com/Sailarn/RecipAI/issues/5)) | E2E, unit |
| Offline reading and the PWA shell | The app is installed and used in kitchens with poor signal | E2E |
| Sign-in (passkey, Google, Telegram) and account isolation | Access to a user's library | E2E (passkey, isolation), manual (Google, Telegram) |
| Bilingual UI (English, Ukrainian) | Both are first-class | E2E, unit |
| API contract (auth, validation, status codes) | Used by the app, the Telegram bot and the AI connector | E2E (API), unit |

Out of scope for automation, covered manually before a release that touches them:

- Live AI parsing (Gemini, DeepSeek, OpenAI): uses provider quota (mostly the Gemini free tier, with paid DeepSeek and OpenAI fallbacks), and its output varies from run to run. E2E uses the parse cache instead.
- Photo, pasted-text and social-post import (Instagram, TikTok, YouTube, X): photo and text are live AI parses as above; a social post also runs an Apify actor, which spends Apify usage credits, and a video without a transcript is transcribed on Groq, within its rate limits.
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
| GitHub Actions, `E2E` workflow | Every push to main (except docs-only pushes) and pull request to main, nightly at 03:00 UTC, on demand | Service containers, fresh each run |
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
- Any new bug found has a GitHub issue (bug template, with severity and priority labels) and, where it can be automated, a test that pins it with its issue number.

An open bug is pinned by a test marked `test.fail()`, which passes while the bug exists. When the bug is fixed the test fails, which is the signal to remove the marker and close the issue. Where the same test also checks something that works, it asserts today's wrong behaviour instead, with a comment naming the bug ([#7](https://github.com/Sailarn/RecipAI/issues/7)).

### Regression tests

When a bug is fixed, its test stays as a regression test if both are true:

- **The bug could plausibly come back.** It sat in shared code, depended on timing or ordering, came from configuration or a dependency, or was easy to reintroduce with a reasonable-looking change.
- **The test is cheap.** It runs in the normal suite without live services, new fixtures that need upkeep, or long waits.

Most fixed bugs pass both, because the test that pinned the bug is also a plain check of the feature, so keeping it costs nothing. A test that only existed to show the bug (a one-off typo, a removed feature, a case the fix made impossible) is deleted with the fix, or folded into an existing test.

A kept test is marked in two places, so it isn't tidied away later:

- In the spec, a comment above the check: `// Regression test for #8: focus goes back to the Delete button.`
- In [Test Cases](test-cases.md), its row ends with "regression test for" and the issue link.

There is no separate tag or suite: regression tests run with everything else, and `@smoke` stays for the fast production subset.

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
| P2 | Fix soon, or when the area is next touched |
| P3 | Backlog |

Why this scale:

- **Both axes are kept.** Many solo projects keep only one, because the same person rates both. Here they differ often enough to matter: [#5](https://github.com/Sailarn/RecipAI/issues/5) is Major, since a stale copy can stay on a device, but it is still backlog, because few people use the app on more than one device.
- **Severity has four levels**, a common size that needs no trimming.
- **Priority has three levels.** It used to have four, but "fix when the area is next touched" and "backlog" meant the same thing for a single maintainer, and one bug ended up rated one way with a decision that said the other. On 2026-12-16 they were merged, the old P3 became P2 and the old P4 became P3.
- The person who files a bug sets its severity. The maintainer sets its priority and gives a reason when the two don't line up.
- Labels on GitHub match the scale: `severity: critical|major|minor|trivial` and `priority: P1|P2|P3`. They all exist even when no open issue uses one. The svoyak project uses the same levels and labels, with severity meanings written for a live game.

Each bug is a GitHub issue filed through the bug form (`.github/ISSUE_TEMPLATE/bug_report.yml`; blank issues are off), which asks for the app version, device, sign-in method, steps, expected and actual result, evidence (the test that pins it, or the code path) and the reporter's severity. The maintainer sets the severity and priority labels and adds the cause and decision at triage. Issues are written first and fixed after a decision; a found bug is not fixed silently inside a test change.

## How AI is used in QA

The suite uses the [Playwright Test Agents](https://playwright.dev/docs/test-agents), set up with `playwright init-agents --loop claude`. Their definitions live in `.claude/agents/` and talk to the browser through the Playwright test MCP server (`.mcp.json`). Every agent starts from `e2e/tests/seed.spec.ts`, which leaves a signed-in test account on its recipe list with one fresh recipe.

| Agent | What it does | Used here |
|---|---|---|
| Planner | Explores the running app and writes a plan of scenarios | Explored delete and undo on the phone layout and wrote [Plan: Delete and Undo](plans/delete-and-undo.md). On the way it found four bugs, now issues [#6](https://github.com/Sailarn/RecipAI/issues/6) to [#9](https://github.com/Sailarn/RecipAI/issues/9) |
| Generator | Records Playwright tests from a plan, step by step in a live browser | Wrote the three new delete scenarios now in `recipe-detail.spec.ts` |
| Healer | Runs failing tests, debugs them and proposes fixes | Set up, not used yet. The failures so far were diagnosed by hand |

A person reviews everything an agent produces before it is committed:

- **Findings are checked against the code.** A bug is filed only after its cause is found in the source, and each report names that cause (for example, the server-side page title for [#6](https://github.com/Sailarn/RecipAI/issues/6) and the focus that went nowhere after the delete dialog for [#8](https://github.com/Sailarn/RecipAI/issues/8)).
- **Generated tests are adapted, not pasted.** The generator's tests were moved into the existing spec and rewritten in its style: a touch tap became a mouse click so desktop Chrome can run them too, and Postgres checks were added to match the other delete tests. The generated folder was then deleted.
- **A failing test is not assumed to be an app bug.** When the passkey test failed, the cause was a stale saved session in the test setup, so the setup was fixed and no bug was filed.

Limits the agents work within:

- They only use the local e2e build and its throwaway database. Production is never touched.
- They never trigger a live AI parse. Link imports use the parse cache for reserved `.test` URLs.
- Access to the production database is read-only. Any change to it is a script a person reviews and runs.
- Each agent closes its browser when it finishes, also when it stops early on an error.

## Risks

- **Server-wins sync** can overwrite an offline edit and resurrect an offline delete. This is an accepted tradeoff (see [Local Storage & Sync](../explanation/local-storage-and-sync.md)); a test pins it so a change in behaviour is noticed.
- **Timing.** Sync has a 90-second grace window. Tests that need time to pass move `Date.now()` forward rather than waiting.
- **Shared rate limits.** Every local worker is the same IP; each worker sends its own `X-Forwarded-For` so they don't throttle each other.
