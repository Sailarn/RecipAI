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
- Arrange / Act / Assert with blank lines between sections — no comment headers.
- Assert on observable outcomes (return values, mock call args, call counts) — not implementation details.
- When mocking `useNavigate`, always include all three methods:
  ```ts
  vi.mock("@/lib/transitions", () => ({
    useNavigate: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  }));
  ```
- **Copy assertions use translation keys, not English.** `vitest.setup.ts` mocks `next-intl` globally so `useTranslations()` returns the key it was given. Assert `getByText("statusTried")`, never `getByText("Tried ✓")` — the copy changes whenever wording or language does, the key doesn't. A test that genuinely needs real translations can override with a local `vi.mock("next-intl", …)`.
- For `vi.mock` factories that reference module-level constants, use `vi.hoisted`:
  ```ts
  const mockFn = vi.hoisted(() => vi.fn());
  vi.mock("@/lib/something", () => ({ myFn: mockFn }));
  ```
- `vi.mock`, `vi.hoisted` and `vi.unmock` must sit at module top level — Vitest 5 throws when they are called inside a function, `describe` or `it`.
- Mock call history is cleared before every test by default (`clearMocks`, on since Vitest 5), so a `beforeEach(() => vi.clearAllMocks())` is redundant. It only clears history: a `mockReturnValue`/`mockImplementation` set in one test still leaks into the next — use `mockReset()` or set it per test.
- Tests must pass in any order. `bunx vitest --run --sequence.shuffle` runs them shuffled (it prints the seed; rerun one with `--sequence.seed=<seed>`). The usual culprits are an implementation or `vi.spyOn` left in place (restore spies in `afterEach`) and module-level caches a component writes during render.
- Assertions returning a promise (`expect(…).resolves`/`.rejects`) must be awaited; Vitest 5 fails the test otherwise.

---

## End-to-end tests (Playwright)

The e2e suite in `e2e/` drives a production build of the app in a real browser, against a throwaway Postgres and Redis. It never touches the production database or any paid service.

```bash
bun run e2e:db      # once per session: start the containers, migrate, seed the test user
bun run e2e         # build the app with NODE_ENV=test, start it on :3100, run every test
bun run e2e:report  # open the HTML report of the last run
docker compose -f e2e/compose.yaml down   # stop the containers (their data is on tmpfs)
```

- **Isolation.** `e2e:build` and `e2e:start` run with `NODE_ENV=test`, so Next.js loads the committed `.env.test` and skips `.env.local`. `.env.test` holds only throwaway values for the containers, no service keys. `e2e/seed.ts` also refuses any non-local `DATABASE_URL`.
- **Reuse.** A server already listening on :3100 is reused locally, so `bun run e2e:start` in another terminal skips the ~70 s rebuild between runs. Rebuild after changing app code.
- **Sign-in.** The `setup` project signs the test user in through `POST /api/auth/sign-in/email` and saves the session to `e2e/.auth/user.json` (gitignored). It reuses that session while it is valid, because email sign-in allows 5 attempts a minute.
- **Layout.** `e2e/tests/` holds the specs, `e2e/pages/` the page objects and `e2e/data/` the test values. Routes come from `lib/routes.ts`, as in app code. Tags go in the title: `@smoke` marks the quick checks (`bunx playwright test --grep @smoke`).
- **CI.** `.github/workflows/e2e.yml` runs the suite on pushes and pull requests to main, nightly and on demand, and uploads the HTML report (plus traces on failure). It is a separate workflow from CI on purpose: Release & Deploy runs after a successful CI run, so e2e does not gate or trigger deploys.

---

## Before pushing

```bash
bun run check:ci    # Biome lint + format (warnings = errors)
bunx tsc --noEmit   # TypeScript
bun run test --run  # All tests must be green
```

For a quick local pass, `bun run check:all` (uses `scripts/check.sh`) runs typecheck + lint + tests. Note it runs `biome lint` rather than `biome ci`, so it skips the format check and does not treat warnings as errors — `bun run check:ci` is the authoritative pre-push gate that matches CI.

For documentation changes, install the docs dependencies once and run the strict build:

```bash
pip3 install -r docs-requirements.txt
bun run docs:build
```

The strict build catches invalid MkDocs configuration, missing navigation targets, and broken internal links.
