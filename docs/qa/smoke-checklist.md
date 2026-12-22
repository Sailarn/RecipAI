# Smoke Checklist

Two quick passes that answer "is the main flow alive?". Each one covers one test per core flow, not the whole suite.

## Before a push: the automated smoke set

Tests tagged `@smoke` in their title, one per core flow:

```bash
bun run e2e:smoke
```

It runs the same build and data as the full suite (see [Run Tests](../how-to/run-tests.md)), on desktop Chrome and on WebKit at iPhone 15 Pro size, in about 20 seconds against a running server.

| Flow | Test |
|---|---|
| App shell | `navigation.spec.ts`: the recipe list loads and the bottom navigation switches screens |
| Installable PWA | `pwa.spec.ts`: valid manifest and icons; the service worker activates |
| Entry redirects | `redirects.spec.ts`: legacy `/ua`, site root and locale root |
| Recipes | `recipe-detail.spec.ts`: open, edit and reload, delete after confirm, undo a delete |
| Link import | `url-import.spec.ts`: saves to the account without a duplicate |
| Account isolation | `api.spec.ts`: a recipe stays out of another user's reach |
| Sync | `sync.spec.ts`: an edit on one device shows on another |
| Passkey sign-in | `passkey.spec.ts`: add a passkey and sign back in with it (Chrome only) |
| Offline | `offline.spec.ts`: saved recipes open without a connection |
| Language | `language.spec.ts`: switch between English and Ukrainian |

## After a deploy: production, automated

`.github/workflows/prod-smoke.yml` runs `bun run e2e:prod` (`playwright.prod.config.ts`, specs in `e2e/prod/`) against https://recip-ai-wine.vercel.app after every successful Release & Deploy, nightly at 04:30 UTC and on demand, on desktop Chrome and iPhone-sized WebKit. It only reads: production holds real users' data.

| Check | Expected |
|---|---|
| `/api/build` | After a deploy, the first 12 characters of the commit the deploy built (the workflow waits up to 2 minutes for it). Nightly, any 12-character commit id. |
| Recipes, pantry and profile pages | Load with the bottom navigation |
| Manifest, icons, service worker | Load; the worker activates |
| `/api/recipes/sync`, `/api/pantry`, `/api/collections`, `/api/parse-queue/active`, `/api/mcp/connections` | 401 signed out |
| Signed in as the smoke account | The session is the smoke account's, `/api/collections` answers 200, the seeded "Smoke test pancakes" recipe opens from the list |

The signed-in checks need a service account and skip until it exists. It is set up like the connector reviewers' account: email and password sign-in (sign-up stays disabled), one seeded recipe, nothing else. To create it:

1. Pick a password of at least 16 characters and keep it in a password manager.
2. Create the account (the script lives in the owner's gitignored `scripts/local/smoke-account/`; it prints a dry run without `--apply` and touches only that account):
   `DATABASE_URL=<production URL> SMOKE_ACCOUNT_PASSWORD=<password> bun run scripts/local/smoke-account/seed.ts --apply`
3. Add two GitHub Actions secrets: `SMOKE_ACCOUNT_EMAIL` (the address the script prints) and `SMOKE_ACCOUNT_PASSWORD`.
4. Run the workflow by hand once (Actions, Prod smoke, Run workflow) and check that the signed-in checks pass instead of skipping.

The smoke account counts as one user in the database. It sends no product analytics: the test browser never gives telemetry consent.

Run it from a laptop with `bun run e2e:prod` (signed out only, unless the two variables are set). `PROD_URL` points it at another deployment.

## Daily: AI providers

`.github/workflows/ai-route-check.yml` (05:00 UTC and on demand) runs `bun run ai:route-check` (`scripts/ai-route-check.ts`, logic in `lib/ai-health/route-check.ts`). It sends one minimal request to each provider the parse chain relies on, through the app's own call code:

| Provider | Request | Passes when |
|---|---|---|
| Gemini | The lead ingredient model (`gemini-3.5-flash-lite`, the largest free daily quota) | It replies `{"ok": true}` |
| DeepSeek | `deepseek-v4-flash` | It replies `{"ok": true}` |
| OpenAI | `gpt-4o-mini` | It replies `{"ok": true}` |
| Groq | Whisper on `lib/ai-health/fixtures/recipe-line.mp3`, an 8 second macOS `say` clip of "Mix two cups of flour with one egg and a pinch of salt, then bake for twenty minutes." | The transcript contains flour, egg and salt |

The run fails when any provider fails, and writes the table to the run summary. It calls the providers directly (no app server, no database, no PostHog or Axiom event), so it never counts in product statistics, and the prompt says it is a health check. It needs four GitHub Actions secrets. Give it its own keys rather than the app's, so its traffic is easy to tell apart (and revoke) in each provider's console:

1. `AI_CHECK_GEMINI_API_KEY`: a new key in Google AI Studio (API keys, Create API key) on the app's project.
2. `AI_CHECK_DEEPSEEK_API_KEY`: a new key in the DeepSeek platform (API keys).
3. `AI_CHECK_OPENAI_API_KEY`: a new key in the OpenAI dashboard (API keys), named for example "recipai-ai-check".
4. `AI_CHECK_GROQ_API_KEY`: a new key in the Groq console (API Keys).

Then run it once by hand (Actions, AI route check, Run workflow). A missing secret fails that provider with "not configured".

### Live parse canary

The same workflow then runs `bun run ai:parse-canary` (`scripts/ai-parse-canary.ts`, logic in `lib/ai-health/parse-canary.ts`): one real link import of a known Ukrainian recipe page (`DEFAULT_CANARY_URL`, override with `PARSE_CANARY_URL`) through the app's own scrapers (PhantomJsCloud, then scrape.do) and AI model chain, the same code a user's link import runs. It passes when the recipe has a title, at least 3 ingredients and at least 2 steps; model output varies, so the checks stay loose. Like the provider check it skips the app server, the database and analytics, and it writes its row to the run summary.

It reuses the Gemini, DeepSeek and OpenAI secrets above and needs two more. Until both exist the step is skipped with a notice instead of failing:

1. `AI_CHECK_PHANTOMJS_API_KEY`: a PhantomJsCloud key.
2. `AI_CHECK_SCRAPE_DO_TOKEN`: a scrape.do token.

It costs one scrape and one recipe extraction a day, mostly on Gemini's free tier.

The canary only proves the pipeline works for one page once a day. Real users' parse failures are watched in Sentry: a metric monitor (Parse failures spike) emails the owner when 3 or more parse failures arrive within an hour (see [Observability](../explanation/observability.md#sentry-errors)).

## After a deploy: production, by hand

On a phone, signed in to your own account at https://recip-ai-wine.vercel.app. About 4 minutes. Only what neither the suite nor the automated production smoke covers: the real database, the real domain and its service worker, real images and the real AI parse. Navigation, editing, delete and undo, language and offline run in the automated suite on the same code, so it isn't repeated here.

1. Profile shows the new version and build id (the build id is the start of the deployed commit).
2. The recipe list loads with your recipes.
3. A recipe opens with its ingredients, steps and photo.
4. Search finds a recipe by a word from its title (search has no e2e test yet).
5. Import one new recipe link: the live AI parse saves it. Then delete it. This uses AI provider quota, mostly the free tier.
6. The installed app (Home Screen icon) opens on the new version, signed in.
7. Sentry shows no new issues since the deploy.

If a step fails, open a [GitHub issue](https://github.com/Sailarn/RecipAI/issues/new?template=bug_report.yml) and decide on a rollback before anything else.
