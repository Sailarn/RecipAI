# Run Tests

## Commands

```bash
bun run test              # run all tests (Vitest, watch mode)
bun run test --run        # run once and exit (CI mode)
bun run test:ui           # open Vitest browser UI (URL carries an auth token; use the one it prints)
bun run test:coverage     # run with coverage report
```

!!! warning "Use `bun run test`, not `bun test`"
    `bun test` is Bun's native runner and breaks Vitest globals. Always use `bun run test`.

---

## Stack

- **Runner:** Vitest
- **Environment:** Node by default. A test that renders, uses `renderHook`, or touches `window`/`document`/`localStorage` opts into happy-dom with a pragma at the top of the file:

    ```ts
    /**
     * @vitest-environment happy-dom
     */
    ```

    Node-only files skip the DOM setup (`vitest.setup.ts` loads jest-dom and React Testing Library only when `window` exists), which (with the `threads` pool) cut the suite from about 15s to 9s. API route tests run in the same runtime as the routes.
- **Component testing:** React Testing Library
- **IndexedDB:** fake-indexeddb (auto-loaded in `vitest.setup.ts`)
- **Config:** `vitest.config.mjs`

---

## Test file locations

Mirror the source file under `__tests__/` in the same directory:

```
lib/db/recipes.ts
lib/db/__tests__/recipes.test.ts

components/recipe-card/index.tsx
components/recipe-card/__tests__/index.test.tsx

app/api/parse-queue/route.ts
app/api/parse-queue/__tests__/route.test.ts
```

---

## Conventions

- `describe` per component/hook, nested `describe` per scenario group, `it` per case.
- Arrange / Act / Assert with blank lines between sections, no comment headers.
- Assert on observable outcomes (return values, mock call args, call counts), not implementation details.
- When mocking `useNavigate`, always include all three methods:
  ```ts
  vi.mock("@/lib/transitions", () => ({
    useNavigate: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  }));
  ```
- **Copy assertions use translation keys, not English.** `vitest.setup.ts` mocks `next-intl` globally so `useTranslations()` returns the key it was given. Assert `getByText("statusTried")`, never `getByText("Tried ✓")`: the copy changes whenever wording or language does, the key doesn't. A test that genuinely needs real translations can override with a local `vi.mock("next-intl", …)`.
- For `vi.mock` factories that reference module-level constants, use `vi.hoisted`:
  ```ts
  const mockFn = vi.hoisted(() => vi.fn());
  vi.mock("@/lib/something", () => ({ myFn: mockFn }));
  ```
- `vi.mock`, `vi.hoisted` and `vi.unmock` must sit at module top level: Vitest 5 throws when they are called inside a function, `describe` or `it`.
- Mock call history is cleared before every test by default (`clearMocks`, on since Vitest 5), so a `beforeEach(() => vi.clearAllMocks())` is redundant. It only clears history: a `mockReturnValue`/`mockImplementation` set in one test still leaks into the next, so use `mockReset()` or set it per test.
- Tests must pass in any order. `bunx vitest --run --sequence.shuffle` runs them shuffled (it prints the seed; rerun one with `--sequence.seed=<seed>`). The usual culprits are an implementation or `vi.spyOn` left in place (restore spies in `afterEach`) and module-level caches a component writes during render.
- Assertions returning a promise (`expect(…).resolves`/`.rejects`) must be awaited; Vitest 5 fails the test otherwise.

---

## End-to-end tests (Playwright)

The e2e suite in `e2e/` drives a production build of the app in a real browser, against a throwaway Postgres and Redis. It never touches the production database or any paid service.

```bash
bun run e2e:db      # once per session: start the containers, migrate, seed the test accounts
bun run e2e         # build the app with NODE_ENV=test, start it on :3100, run every test
bun run e2e:report  # open the HTML report of the last run
docker compose -f e2e/compose.yaml down   # stop the containers (their data is on tmpfs)
```

- **Isolation.** `e2e:build` and `e2e:start` run with `NODE_ENV=test`, so Next.js loads the committed `.env.test` and skips `.env.local`. `.env.test` holds only throwaway values for the containers, no service keys. `e2e/seed.ts` also refuses any non-local `DATABASE_URL`.
- **Reuse.** A server already listening on :3100 is reused locally, so `bun run e2e:start` in another terminal skips the ~70 s rebuild between runs. Rebuild after changing app code.
- **Browsers.** Two projects run side by side: `chromium` (desktop Chrome) and `mobile-safari` (WebKit at iPhone 15 Pro size). Passkey tests run only in Chromium, because the virtual authenticator is a Chrome DevTools feature. Run one browser with `--project=chromium`.
- **Accounts.** `e2e/seed.ts` creates six accounts in `e2e/data/users.ts`: one per browser project, so parallel projects never share recipes, imports or passkeys; a second user for the owner-isolation API test; and a pair (one per project) that only the ingredient re-link sync test opens, since any other device of the same account that starts meanwhile would re-link its recipe first; and the volume account below. A test that needs its own account sets `account` and `storageState` with `test.use`, as `sync.spec.ts` does. A spec reads the current project's account from the `account` fixture in `e2e/fixtures.ts`.
- **Sign-in.** The `setup` project signs each account in through `POST /api/auth/sign-in/email` and saves the session to `e2e/.auth/<account id>.json` (gitignored). It reuses a saved session while it is under 12 hours old, because email sign-in allows 5 attempts a minute; an older one is renewed, since better-auth lets only a session younger than a day add a passkey.
- **Rate limits.** The auth server limits each client IP to 100 requests per 10 seconds, and every local worker is 127.0.0.1, so the fixtures give each worker its own `X-Forwarded-For` address. The setup project also flushes the e2e Redis, which holds the app's own import limits.
- **Test data.** `recipes.create()` (the `recipes` fixture) saves a recipe through the API and deletes it after the test. Link imports hit the parse cache: the seed stores finished parses for a few reserved `.test` URLs, so no import scrapes a page or calls an AI model. Ingredient enrichment (`POST /api/ingredients/enrich`) runs the real route and database writes, but `E2E_FAKE_AI=true` in `.env.test` swaps the model call for a fake (`lib/e2e/fake-ai.ts`) that confirms the ingredient under its own lowercased name; without it every list load logged a 500 for each provisional ingredient. Specs check stored data in Postgres through `e2e/support/database.ts`.
- **Known bugs.** A test for a reported bug is marked `test.fail()` with its GitHub issue number. It passes while the bug exists and fails once the bug is fixed, as a reminder to drop the marker. When the test also checks behaviour that works, it asserts the wrong behaviour instead, with a comment naming the bug.
- **AI agents.** The Playwright Test Agents (planner, generator, healer) live in `.claude/agents/` and start from `e2e/tests/seed.spec.ts`. How they are used and reviewed is in the [Test Plan](../qa/test-plan.md#how-ai-is-used-in-qa).
- **Layout.** `e2e/tests/` holds the specs, `e2e/pages/` the page objects, `e2e/support/` the helpers (SQL checks, recipe factory, virtual authenticator, time shift) and `e2e/data/` the test values. Routes come from `lib/routes.ts`, as in app code. Tags go in the title: `@smoke` marks one test per core flow (`bun run e2e:smoke`; see the [Smoke Checklist](../qa/smoke-checklist.md)).
- **WebKit on Linux.** CI runs WebKit on Linux, where it has no GPU and draws `backdrop-filter` in software. The app's frosted-glass bars then cost seconds per frame, so clicks never find a stable element. The fixtures switch the blur off in WebKit (`e2e/support/backdrop-blur.ts`); no test checks it, and a real iPhone draws it on the GPU. To reproduce CI's browsers on a Mac, run the Playwright server in Docker and point the tests at it:

    ```bash
    docker run --rm -p 3333:3333 --ipc=host mcr.microsoft.com/playwright:v1.64.1-noble npx -y playwright@1.64.1 run-server --port 3333 --host 0.0.0.0
    PW_TEST_CONNECT_WS_ENDPOINT=ws://localhost:3333/ PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>' bunx playwright test --workers=2
    ```

- **CI.** `.github/workflows/e2e.yml` runs the suite on pushes to main (except pushes that change only `docs/` or the changelog), on pull requests to main, nightly at 03:00 UTC and on demand. In CI a failed test is retried twice, with a trace recorded on the first retry, and the run uploads the HTML report (plus the traces when it fails). It is a separate workflow from CI on purpose: Release & Deploy runs after a successful CI run, so e2e does not gate or trigger deploys. Browsers are installed by the shared action `.github/actions/install-playwright`: when the runner's Ubuntu mirror is too slow, it stops after 3 minutes and tries Ubuntu's main archive for up to 5. A second, read-only set runs against production: `bun run e2e:prod`, see the [smoke checklist](../qa/smoke-checklist.md).

---

## Before pushing

```bash
bun run check:ci    # Biome lint + format (warnings = errors), then the doc quote check
bunx tsc --noEmit   # TypeScript
bun run test --run  # All tests must be green
```

For a quick local pass, `bun run check:all` (uses `scripts/check.sh`) runs typecheck + lint + tests. Note it runs `biome lint` rather than `biome ci`, so it skips the format check and does not treat warnings as errors. `bun run check:ci` is the authoritative pre-push gate that matches CI.

`bun run check:doc-quotes` (part of `check:ci`, and its own CI step) checks UI text quoted in `docs/qa/`: every quote that starts with a capital letter must appear in `locales/en.json` (a `{placeholder}` matches any text, curly and straight apostrophes are the same). Rename a button and forget the test case that quotes it, and the check names the file. Quoted text that is not the web app's (test data, Telegram bot replies, the toast library's label) goes in `NOT_LOCALE_TEXT` in `scripts/check-doc-quotes.ts`, with where it comes from.

For documentation changes, install the docs dependencies once and run the strict build:

```bash
pip3 install -r docs-requirements.txt
bun run docs:build
```

The strict build catches invalid MkDocs configuration, missing navigation targets, and broken internal links.

### Production-sized data and slow networks

The seeded accounts hold a handful of recipes, while real accounts hold hundreds. `bun run e2e:volume` seeds 600 recipes (`VOLUME_RECIPES` changes the count) for the volume account and runs `e2e/tests/volume.spec.ts`, which skips in a normal run. The recipes come from a deterministic generator (`e2e/data/volume.ts`): English and Ukrainian titles, 6 to 19 sectioned ingredients, 4 to 11 long steps, one a day going back. Each run also writes them to the gitignored `e2e/.data/volume-recipes.json`. The spec checks that a fresh device pulls the whole list, that search finds a recipe far down it, and that an edit reaches the server. `withApiLatency(page, ms)` (`e2e/support/latency.ts`) delays every `/api/` response; the pull and the edit run at 800 ms, like a slow mobile connection. Use it in any sync or save test that should not rely on a localhost that answers in milliseconds.

### Running a spec with `--repeat-each`

`--repeat-each` runs the copies of a test side by side, on the same account. Tests that reset or check account-wide state (the pantry spec, the sign-in sync spec) then trip over each other. Add `--workers=1` when repeating them to hunt a flake.
