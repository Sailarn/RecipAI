# Observability

RecipAI uses a thin vendor-agnostic facade (`lib/telemetry/`) for product events, structured logs, identity, and most manual error capture. The PostHog and Axiom integrations live under `lib/telemetry/`, with PostHog initialized from `instrumentation-client.ts`. Sentry also has framework-required entry points (`next.config.ts`, `instrumentation.ts`, `instrumentation-client.ts`, the Sentry config files, and `app/global-error.tsx`); `lib/sync-fetch.ts` imports it directly to report unexpected sync status codes. All three vendors are optional: omit their env keys and they no-op silently.

**Production only.** PostHog and Axiom initialize only when `NODE_ENV === "production"`, so local development and tests never send data — even with the keys present in `.env.local`. The gate lives at each vendor's SDK boundary (`initPostHogClient`, the PostHog-node `getClient`, and Axiom's `getClient`) via `lib/telemetry/environment.ts`, mirroring the `NODE_ENV` check in the Sentry config files.

To verify the pipeline locally without a production build, set the escape-hatch vars in `.env.local`: `TELEMETRY_DEV=1` (server-side: Axiom, PostHog-node) and/or `NEXT_PUBLIC_TELEMETRY_DEV=1` (client-side: PostHog browser SDK). Restart the dev server after changing them — `NEXT_PUBLIC_*` vars are inlined at startup, and server modules don't always hot-reload. Leave both unset for normal local work.

## Three vendors, three jobs

| Vendor | Job | Env key |
|---|---|---|
| **Sentry** | Error capture | `NEXT_PUBLIC_SENTRY_DSN` |
| **PostHog Cloud EU** | Product analytics (events + session replay) | `NEXT_PUBLIC_POSTHOG_KEY` |
| **Axiom** | Structured server logs (AI cost, pipeline perf) | `AXIOM_TOKEN` |

## What each tool captures

The routing rule: **PostHog** answers *what/who* — top-N lists, funnels, trends sliced by user or time (product questions). **Axiom** answers *how/how-long/how-much* — per-event server detail with numeric fields, queried for performance, cost, and debugging (operational questions). **Sentry** answers *what broke*.

### Sentry: errors
- Request instrumentation via `onRequestError`, route errors via `ApiError.capture` / `ApiError.internal`, the root client error boundary, and handled exceptions explicitly passed to `captureError`.
- **Auth endpoints** (`/api/auth/*`) are served by better-auth's own handler, so they bypass `ApiError`. `auth.onAPIError.onError` forwards their failures to `captureError` (tag `source: "better-auth"`), filtered by `shouldReportAuthError` (`lib/auth/auth-error-report.ts`) so routine 4xx — denied logins, rate limits — don't flood Sentry while genuine 500s do. This was a blind spot: a new Mini App user failing to insert (NOT NULL email) left the user stuck with **no** Sentry event.
- **Client best-effort paths that swallow to stay offline-tolerant** still report genuine failures when `navigator.onLine`: the sync reconciliation catch (`use-sync-on-login`, tag `sync-on-login`) and the parse-job watcher (`use-parse-job-watcher`, tag `parse-job-watcher`) — so a reconcile bug or a completed parse that fails to save locally is visible instead of silently lost.
- **Parse failures** carry the tag `flow: "parse"` (`PARSE_FAILURE_TAGS` in `lib/parse-recipe/parse-failure-tags.ts`) on both paths that report them: the parse queue (`reportParseFailure`, once retries are exhausted and only for failures nothing explains) and the direct photo and text parses (`runDirectParseJob`, through `ApiError.capture`'s third `tags` argument). The Sentry metric monitor "Parse failures spike" counts error events with `flow:parse` per hour and fires at 3 or more; its Alert "Email on parse failures spike" emails the owner, at most once an hour. The 30 days before it was set up (2026-12-23) had no parse failures at all, so 3 in an hour is a real spike; a single failure still opens an issue. The org is in Sentry's EU region (events go to `ingest.de.sentry.io`); pass that region (`https://de.sentry.io`) to API and MCP queries.
- `syncFetch` reports non-transient, non-maintenance HTTP failures directly; expected offline errors and 502/503/504 availability blips remain silent.
- No performance tracing: `tracesSampleRate` is not set in any Sentry config, and `excludeTracing` in `next.config.ts` strips tracing from the client bundle. Web vitals come from Vercel Speed Insights.
- Production only (`NODE_ENV === "production"`).
- `ignoreErrors` (`instrumentation-client.ts`) filters non-actionable noise from `@serwist/next`'s auto-injected service-worker registration (`"Rejected"`, `reading 'waiting'`), which only fails for crawlers/headless browsers that never run a service worker. Separately, `syncFetch` (`lib/sync-fetch.ts`) never reports maintenance 503s or transient 502/503/504 upstream blips — see [Auth & Sync](auth-and-sync.md#fire-and-forget-sync-on-writes-libdbsupabase-syncts).

### PostHog — product analytics
- **Autocapture:** pageviews (`$pageview`, SPA-aware), `$pageleave` (time on page), click autocapture, **session replay** (inputs masked).
- **Identity:** `identifyUser` on login attaches `email` / `name` / `image` (when the provider supplies them) and `locale`; `resetIdentity` on logout. `useTelemetryIdentity` is mounted twice — in `ClientShell` for the app, and in `app/external-auth/layout.tsx` for the auth host. The auth pages are served from a **different origin** (`NEXT_PUBLIC_EXTERNAL_AUTH_URL`) and PostHog persistence is per-origin, so they start with their own anonymous distinct id; without an `identify` there it never merged, and every trip through account-linking or device sign-in became a separate person. Since account-linking is exactly where someone connects an extra account, that is what made one user with several connected accounts look like several users. The cross-origin part needs no solving: PostHog merges on the server by distinct id, so identifying the auth host's anonymous id as the same user id folds the two together retroactively. Note `locale` is only set when the first path segment actually is one — under `/external-auth` it is not, and writing it anyway would overwrite a real locale with `"external-auth"`.
- **Named events** (the full taxonomy lives in `lib/telemetry/events.ts`): auth (`login`, `logout`, `account_linked`), the parse funnel (`parse_started` with `source`+`domain`, `parse_succeeded`, `parse_failed`, `recipe_saved` (`source`: `auto` or `edit`), `ingredients_normalized`), recipe lifecycle (`recipe_viewed`, `recipe_deleted`, `recipe_tried_toggled`, `step_images_viewed`, `servings_adjusted`), engagement (`search_performed`, `filter_applied`, collections, pantry, `theme_changed`, `language_changed`), and lifecycle signals (`embed_match`, `push_subscribed`, `push_unsubscribed`, `pwa_installed`, `parse_history_viewed`).
- This is where you build "top parsed domains," the parse conversion funnel, retention, and DAU/WAU. Insights are computed retroactively over stored events, so they can be built at any time without losing prior data.

### Build identity — `build_id`

Every event carries the build it came from. `lib/build-id.ts` reads `NEXT_PUBLIC_BUILD_ID`, resolved once in `next.config.ts` (`resolveBuildId`: Vercel commit SHA → `git rev-parse` → package version, [never a clock](../reference/gotchas.md)) and inlined at build time.

| Surface | How it is attached |
|---|---|
| PostHog browser | `posthog.register({ build_id })` at init — a super-property on every subsequent event |
| PostHog node | Merged into `properties` per event; posthog-node has no super-property equivalent |
| Sentry (all three runtimes) | `initialScope.tags.build_id` |
| Profile screen | Shown next to the version as `v2.26.0 · abc1234`, so a support question pins the exact deploy |

It is a Sentry **tag**, deliberately not `release`: `withSentryConfig` detects its own release name and uploads source maps under it, so overriding `release` with our truncated id would orphan those maps and leave every stack trace minified.

Why it earns its place: the package version only moves on a release, which cannot distinguish "running the current deploy" from "pinned to old cached code by a stale service-worker cache". With `build_id`, events arriving with an id that is no longer the deployed one *are* the symptom — one filter instead of an investigation. That is the signal that was missing when an Android user's recipes silently failed to load; see the service-worker entry in [Gotchas](../reference/gotchas.md).

### App delivery — is the client running the code we shipped?

Two events, both fired from `instrumentation-client.ts` at idle via `lib/pwa/build-freshness.ts`:

| Event | Meaning |
|---|---|
| `stale_document_detected` | The bundle's `build_id` disagrees with `/api/build`. The document came from a previous deploy. Carries `document_build_id` and `server_build_id`. |
| `sw_controller_changed` | A service worker took control of an already-open page. `skipWaiting` + `clientsClaim` swap the worker under live tabs on deploy, leaving the page running the old build's JS against the new build's caches — the shape of "it broke, then fixed itself", which a reload repairs without a trace. |

On detecting staleness the client calls `registration.update()` rather than forcing a reload: the new worker's install precaches the current build and its activate sweeps older page caches, so the next navigation is clean — without yanking the page out from under someone mid-edit, and without risking a reload loop against a rolling deploy that is still serving both builds.

Versioning the page cache should make `stale_document_detected` unreachable, so it is a regression alarm rather than routine traffic. A cluster of them on one device means the cache fix has a hole; a scatter across devices at one timestamp is just a mid-session deploy.

### Page zoom in an installed PWA — `display_zoom_detected`

A standalone window fills the screen and the app is portrait-locked in the manifest, so `window.innerWidth` should equal `screen.width`. Page zoom re-lays-out the page at a wider CSS viewport, so any deviation *is* the zoom factor: a 393px screen reporting a 462px viewport is 85% zoom (393 / 462 = 0.85, one of iOS's presets). `lib/pwa/display-scale.ts` reports `zoom`, `viewport_width` and `screen_width` whenever the ratio is more than 5% off 1.

Two deliberate choices:

- **Standalone only.** A browser window is legitimately not the size of the display it sits on, so the comparison is meaningless in a tab.
- **Layout viewport, not `visualViewport`.** Pinch-zoom scales the *visual* viewport and leaves layout alone, so reading `innerWidth` catches only persisted page zoom and stays quiet during a pinch the user is actively holding.

**This cannot be prevented from the page, and the event is the entire remedy.** Page zoom is an accessibility control with no override API. `user-scalable=no` and `maximum-scale=1` target pinch-zoom — a different mechanism — and iOS has ignored both since iOS 10 regardless. Counteracting it with an inverse CSS `zoom` would override a user's accessibility setting, break `position: fixed`, and blur text; don't. The failure mode this exists for is a real one: an installed PWA silently rendering at 85% looks like an app bug, reproduces nowhere else (Safari and the Telegram WebView keep their own zoom state for the same origin), and otherwise leaves no trace at all.

### Recipe detail — how a view resolved

`recipe_viewed` only fires for a recipe found in Dexie. That left the share path emitting **nothing**: a public recipe that rendered perfectly and one that hung on a skeleton forever produced identical telemetry — a `$pageview` and silence. Since a share link is the one URL that is never a local recipe, the entire shared-recipe experience was invisible.

`components/recipe-detail/use-resolution-outcome.ts` closes it with two events:

| Event | Properties | Meaning |
|---|---|---|
| `recipe_detail_resolved` | `outcome`, `duration_ms`, `was_stuck` | A terminal state was reached. `outcome` is `local` (Dexie), `shared` (someone else's public recipe), or `not_found` (private guard). |
| `recipe_detail_stuck` | `after_ms` | 8s elapsed with the view still on a skeleton. |

Two events rather than one terminal event on purpose: "stuck, then resolved after 20s" (slow) and "stuck, never resolved" (broken) are different bugs, and a single event would collapse them. A `recipe_detail_stuck` with no matching `recipe_detail_resolved` in the session is the hard failure.

`resolveOutcome()` is a pure function mirroring `RecipeDetail`'s render branches, kept beside the hook and tested directly — it is the part that silently drifts when the render changes.

`recipe_viewed` complements this with *where the user came from* rather than how it resolved. Its `via` was hardcoded to `"list"` at the single call site, so every view — deep links, search results, collections — reported the same value and any "how do people reach recipes" analysis was meaningless. It is now a real `RecipeViewSource`, threaded from the entry point:

| Source | Set by |
|---|---|
| `list` / `search` / `collection` | `browseSource()` on the recipes page → `RecipeVirtualList` → `RecipeCard` |
| `shared_save` | The replace after saving someone else's shared recipe |
| `deep_link` | The default — every other source pushes the view deliberately, so an unstated one means the URL was opened directly |

Threaded as a prop rather than via context because `navigate.push` renders the detail view in the shell's navigation stack, **outside** the page's tree — a provider on the recipes page would never reach it. Searching within a collection counts as `search`: the query is what surfaced the recipe.

### Saving a shared recipe

`shared_recipe_save_started` → `shared_recipe_save_succeeded` (`duration_ms`) / `shared_recipe_save_failed`, from `components/shared-recipe-detail/use-save-shared-copy.ts`.

`started` fires **before** the write, which is the whole point: a save that hangs — neither resolving nor rejecting — shows up only as a `started` with no matching outcome. That is the signature of the reported "saving a shared recipe was broken for a while, then fixed itself".

The failure path also re-throws now. It previously ended in a bare `catch {}` that showed a toast and nothing else, so a failed Dexie write reached no reporting anywhere. The save lives in a hook rather than the view so the re-throw is directly assertable — driving it through a click handler makes the rejection unhandled by construction, which a test cannot observe without leaking it into the whole run.

### IndexedDB health

Every read goes through Dexie, so storage trouble presents to the user as "the app is stuck on skeletons" — indistinguishable from a hang. `hooks/use-database-lifecycle.ts` emits:

| Event | Meaning |
|---|---|
| `db_open_failed` | The database would not open. `reason` is the error **name** (`QuotaExceededError`, `UnknownError` for Safari private mode, `DatabaseClosedError`) — messages are skipped: they add nothing to grouping and can carry user data. |
| `db_open_slow` | The open succeeded but took ≥3s, long enough that the user calls it broken. |
| `db_closed_by_other_tab` | Another tab opened a newer schema; Dexie closed this connection and every subsequent query on this page fails. |
| `db_upgrade_blocked` | This tab is holding an old version open while another waits to upgrade. |

A failed open already reached Sentry via `captureError`, but only as an error — with no way to line it up against what the user was doing. These put storage health on the same timeline as the rest of the session, which is what "recipes just don't load for this one user" actually needs.

### Axiom — server logs
See [Server logs in Axiom](#server-logs-in-axiom) below for the structured-record table (AI cost, rate limits, and the parse-pipeline performance record).

## The facade

`lib/telemetry/index.ts` is the **only** file the rest of the app may import. Five functions:

| Function | What it does |
|---|---|
| `trackEvent(name, properties?)` | Fire a product analytics event. Client → PostHog JS; server → PostHog Node. |
| `identifyUser(userId, personProperties?)` | Link future events to a known user. Client-only. |
| `resetIdentity()` | Unlink on logout. Client-only. |
| `captureError(error, context?)` | Send an exception to Sentry with optional tags/extra. |
| `log(level, message, fields?)` | Dev console + server → Axiom (when `AXIOM_TOKEN` is set). |

**Never-throw guarantee.** Every function wraps its work in `safely()` — a sync/async error swallow. A vendor outage costs data, never a render or a request.

`instrumentation-client.ts` imports `initPostHogClient` from `lib/telemetry/posthog-client` directly. The import is deferred until the browser is idle, so it never competes with first paint; events fired before it loads are queued and replayed. The Sentry integration points named above are the other intentional vendor imports; ordinary feature code should use the facade.

## Events

All event names and property shapes live in `lib/telemetry/events.ts`. Adding an event means adding an entry there — inline event-name strings at call sites are forbidden.

`signup` has no reliable client-side trigger (better-auth doesn't flag "newly created" in the social redirect flow). PostHog's person first-seen date covers acquisition until a server-side hook is added.

## How to add an event

1. Add an entry to `TelemetryEvents` in `lib/telemetry/events.ts`.
2. Call `trackEvent("my_event", { ...props })` in the handler that owns the user's decision. Never call it in render bodies.
3. Add a key-flow assertion in the relevant test file.

## PostHog proxy

Events are sent to `/ingest/...` (a Next.js rewrite in `next.config.ts`) which forwards to `eu.i.posthog.com`. This bypasses adblockers without requiring a separate proxy service.

## Session replay

PostHog session replay is on with `maskAllInputs: true`. Replay starts when `instrumentation-client.ts` initializes PostHog, once the browser is idle after page load.

Sampling is 100%, deliberately. The user base is small, PostHog's free tier covers 5,000 recordings a month, and current volume is roughly ten a day, so there is no reason to sample. At this size a replay answers "what actually happened to this user" faster than any query.

`capture_performance: true` records network **timing** — request URLs and status codes, no headers and no bodies, so nothing carries a token or user content. This is what makes a broken page load legible: a document left over from an old build shows up as 404s on `/_next/static/chunks/*` right there in the replay. Nothing else can see that failure, because the app's own JS never runs and so reports nothing.

## Server logs in Axiom

`log()` calls on the server emit structured JSON rows to the `recipai` dataset (configurable via `AXIOM_DATASET`). Current instrumented signals:

| Message | Fields |
|---|---|
| `ai_call` | `model`, `context` (recipe/ingredient/photo), `duration_ms`, `success`, `fallback_index` |
| `parse_pipeline` | Common: `source` (url/photo/text), `path` (always `ai`), `total_ms`, counts, `success`. Web parses also include `domain`, `scraper`, and `scrape_ms`. |
| `parse_incomplete` | `source` (page/social/photo/text), `reason`, source `url` when available, optional `jobId`; under-extractions also include title, counts, and the partial `result` |
| `social_parse_pipeline` | `source` (social), `platform`, `path` (actor_transcript/media_transcription/caption_image), `duration_seconds`, `has_caption`, `has_transcript`, `has_video`, `image_count`, `ingredient_count`, `step_count`, `total_ms`, `success` |
| `social_parse_failed` | `platform`, `url`, `reason` (duration_limit/media_too_large/unsupported_platform/restricted/not_found/no_content/unexpected), `duration_seconds`, `total_ms`, `error_message` |
| `rate_limit_hit` | `caller_type` (user/anon) |
| `embed_provider_served` / `embed_provider_failed` | `provider`, fallback `depth`, `ms`; success adds `count`, failure adds `error` |
| `embed_match_served` / `embed_match_degraded` | `count`, `ms`; success also includes `matched` |
| `embed_raw_served` | `count`, `ms` |
| `ingredient_created` | `ingredientId`, `userId` |
| `enrich_merged` | `provisionalId`, `canonicalId`, `userId` |
| `enrich_completed` | `ingredientId`, `userId` |
| `enrich_embed_skipped` / `enrich_embed_persist_failed` | `ingredientId` |

`parse_pipeline` is logged once per successful web, photo, or text parse (in `lib/parse-recipe/web.ts` for URLs, `executeDirectParseJob` in `lib/parse-recipe/direct-parse-job.ts` for photo and text). `parse_incomplete` records every rejected AI extraction, including social results, before the error propagates. `social_parse_pipeline` is the successful social record, and `social_parse_failed` classifies the outer platform/transcription failure. These records answer the operational questions PostHog can't: scraper fallback rate, social platform/path mix, per-step latency (`scrape_ms` / `total_ms`; AI time is in `ai_call`), and which domains/platforms are slow or need AI. `domain` is the hostname only for web parses; social logs include the source URL because social URLs are the reproducible media key.

The embedding records separate provider fallback health from matcher outcomes: `embed_provider_*` describes each host attempt, `embed_match_*` describes the public pgvector request, and `embed_raw_served` describes successful shared-secret model-host requests. Ingredient lifecycle records make provisional creation, canonical merging, confirmation, and best-effort vector gaps queryable.

On Vercel, Axiom flushes per call (frozen functions can't batch). Outside Vercel (for example a local production build), the client batches normally. The client's `onError` routes ingest failures to the dev/server logger so a bad token or dataset isn't silently dropped.
