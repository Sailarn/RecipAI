# Library Map

Task-oriented guide to `lib/` and related source dirs. Answers "which file do I edit to change X?"

---

## AI & parsing

| File | Purpose |
|---|---|
| `lib/ai.ts` | Multi-provider AI client (`@google/genai` for Gemini). Tries the Gemini model chain, then DeepSeek (recipe context only), then OpenAI as last resort. Per-attempt timeouts live here. Model names are defined here — this is the source of truth. Exports `callAiForRecipe`, `callAiForRecipePhoto`, `callAiForIngredient`, and the single-provider calls the daily check uses. |
| `lib/ai-health/route-check.ts` | The daily AI provider check (`bun run ai:route-check`): one minimal call per provider and a Groq transcription of `lib/ai-health/fixtures/recipe-line.mp3`. |
| `lib/ai-health/parse-canary.ts` | The daily live parse canary (`bun run ai:parse-canary`): one real link import of a known recipe page through the scrapers and AI chain, with loose shape checks (title, ingredients, steps). |
| `lib/parse-recipe/index.ts` | Entry point — routes to `web.ts` or `video.ts` based on URL type. |
| `lib/parse-recipe/web.ts` | Web recipe parsing. Scrape → retain Recipe JSON-LD as reference context → `trimChrome` → AI. |
| `lib/parse-recipe/video.ts` | Social recipe parsing for Instagram, TikTok, YouTube, and X/Twitter. Apify → transcript/media/caption/image context → AI. |
| `lib/parse-recipe/photo.ts` | Client-side image compression and API call for photo parsing. |
| `lib/parse-recipe/text.ts` | Pasted-text limits (`MAX_RECIPE_TEXT_CHARS` / `MIN_RECIPE_TEXT_CHARS`) and the client call for text parsing. |
| `lib/parse-recipe/text-extract.ts` | Server side of text import: the `looksLikeRecipeText` pre-check and `extractRecipeFromText` (gate → capped prompt → model), shared by the web route and the bot. |
| `lib/parse-recipe/direct-parse-job.ts` | `runDirectParseJob()` — shared server runner for the synchronous photo/text routes: `parse_jobs` row, completeness check, `parse_pipeline` log, error capture. |
| `lib/hooks/use-direct-parse.ts` | Client side of photo/text imports: runs the parse, saves the recipe into the library, records history + telemetry, and announces it (toast and bell entry when off-screen). |
| `lib/parse-recipe/prompts.ts` | Prompt builders: `buildWebPrompt`, `buildPhotoPrompt`, `buildTextPrompt`, `buildSocialPrompt`. Web, text and social take the detected display language. |
| `lib/parse-recipe/detect-language.ts` | `detectRecipeLanguage()`: Ukrainian or English, judged from the ingredient lines so page chrome in another language can't flip it. |
| `lib/parse-recipe/modifiers.ts` | `PREPARATION_MODIFIERS` curated enum (32 keys) + `modifierLabel`/`modifierPromptList`/`isPreparationModifier`. Source of truth for the additive picker and the parse prompt's key list. |
| `lib/parse-recipe/build-sections.ts` | `buildSectionsFromLabels()` — turns free-form parsed section labels into a `RecipeSection[]` catalog + label→id map, first-appearance order. Shared by save and the legacy-shape migration. |
| `lib/parse-recipe/parsed-recipe-shape.ts` | Shared parsed-label → saved `sections`/`sectionId`/`modifiers[]` mapping used by local and Telegram saves. |
| `lib/parse-recipe/images.ts` | Hero image and step image extraction from HTML. |
| `lib/parse-recipe/parse-history-entry.ts` | Helpers to build `ParseHistoryEntry` from job results. |
| `lib/parse-recipe/friendly-parse-error.ts` | Maps raw errors to user-facing strings. |
| `lib/parse-recipe/normalize-ingredients.ts` | Ingredient normalization: local Fuse.js match → server embed-match batch → provisional creation. |
| `lib/parse-recipe/enrich-ingredient.ts` | Triggers server-side AI enrichment for provisional ingredients. |
| `lib/embed/index.ts` | Server embedding entry point. Parses `EMBED_PROVIDERS`, assembles the ordered hf/local/HTTP chain, and exposes `embed` / `embedLocalOnly`. |
| `lib/embed/chain.ts` | Provider fallback loop and structured success/failure logs. |
| `lib/embed/local-provider.ts` | Lazy in-process e5-small provider (`local` in `EMBED_PROVIDERS`). |
| `lib/embed/hf-provider.ts` | Hugging Face Inference API provider (`hf` in `EMBED_PROVIDERS`): the same e5-small model, fixed in code, with `HF_TOKEN`. |
| `lib/embed/http-provider.ts` | Remote `/api/embed` provider with shared-secret header and per-host timeout. |
| `lib/db/vocab-vector-search.ts` | Exact pgvector top-two search plus similarity threshold and runner-up-gap decision. |
| `lib/parse-recipe/complete-link-parse.ts` | Everything after a finished link import: pull a server-saved recipe via sync or save on the device, record history, announce. Used by the watcher and the parse page's cache hit. |
| `lib/parse-recipe/announce-parse.ts` | `announceSavedParse` / `announceFailedParse` — the bell entry, the plain toast, and the `parse-job-settled` event. |
| `lib/parse-recipe/find-recipe-by-source.ts` | Server-side "has this user already imported this link?" lookup (normalized URL), behind the no-duplicate save. |
| `lib/scrapers/phantomjs.ts` | Primary scraper — JS-rendered HTML via PhantomJsCloud. |
| `lib/scrapers/scrape-do.ts` | Fallback scraper via scrape.do, plus the premium (residential proxy) request used once when the normal one is blocked. |
| `lib/scrapers/bot-check.ts` | Recognizes a bot-protection interstitial (Cloudflare "Just a moment...", PerimeterX, DataDome, Akamai) so both scrapers treat it as a failure. Edit the marker list here. |
| `lib/scrapers/apify.ts` | Social-content scraper via Apify actors for Instagram, TikTok, YouTube, and X/Twitter. |
| `lib/scrapers/apify-item-content.ts` | What a post contributes from one actor item: caption, images, video URL, duration, transcript/subtitles. Edit here when an actor changes its output fields. |
| `lib/scrapers/apify-item-fields.ts` | Typed readers over untyped actor JSON (first usable value among candidate keys). |
| `lib/transcribe/groq.ts` | Groq Whisper transcription for social video/audio when actor transcripts are unavailable. |

---

## Database (local — Dexie)

| File | Purpose |
|---|---|
| `lib/db/db.ts` | Dexie instance + all version migrations (currently v14). |
| `lib/db/schema.ts` | TypeScript types for all Dexie entities. |
| `lib/db/recipes.ts` | CRUD: `createRecipe`, `updateRecipe`, `deleteRecipe` (returns the removed row and leaves its ImageKit file alone), plus `restoreRecipe` / `discardRecipeImage` for the undo window. |
| `lib/sync/sync-entities.ts` | The per-entity sync primitives: `syncParseHistory`, `syncPantry`, `syncIngredients`, plus the generic server-wins `applyReconcile` and the `parseTimestamps` reviver. |
| `lib/sync/startup-migrations.ts` | `runStartupMigrations()` — the one-shot Dexie upgrades run at boot (renormalize-recipes, migrate-recipe-shape, reconcile-vocab) — and `normalizePulledRecipes()`, run after each reconcile. All lazily imported, unawaited, and reported to Sentry on failure. |
| `hooks/use-category-label.ts` | Display label for a recipe category. The stored value stays English — it's a fixed enum in Dexie/Postgres that the AI parse prompt names — so only the label is localised, and unknown values pass through unchanged. |
| `app/external-auth/intl-provider.tsx` | next-intl context for the `external-auth` tree, which sits outside `app/[locale]` and so never gets a locale from middleware. Each page passes the `?locale=` the app put in the link. |
| `hooks/use-delete-recipe.ts` | The delete users actually trigger: removes the recipe, raises a success toast with a 6 s **Undo**, and only destroys the uploaded image once that window closes. Both delete entry points (detail header, card long-press) go through it. |
| `lib/db/recipe-sections.ts` | `groupBySectionId` (ingredients — catalog order, coalesced), `groupBySectionRuns` (steps — consecutive runs, order preserved), `sectionName`, `shouldShowSections`. Display-side grouping helpers; see [gotchas](../reference/gotchas.md). |
| `lib/db/migrate-recipe-shape.ts` | `migrateLegacyRecipeShapes()` — one-time-per-recipe upgrade from legacy single-`modifier`/string-`section` to `modifiers[]` + structured `sections`/`sectionId`. Run at boot by `runStartupMigrations()` (`lib/sync/startup-migrations.ts`). |
| `lib/db/collections.ts` | CRUD for collections. |
| `lib/db/parsed-recipes.ts` | `createParsedRecipeEntry()` — the save-ready shape of a parse result. |
| `lib/db/parse-notifications.ts` | Writes and dismisses the bell's finished-parse entries (`parseNotifications`). |
| `lib/db/save-leftover-drafts.ts` | Startup migration: saves drafts left in `parsedRecipes` from the old review flow. |
| `lib/db/parse-history.ts` | `recordParseHistory`, `bulkPutParseHistory`, `getParseHistory`, `clearParseHistory`. |
| `lib/db/ingredients.ts` | Resolve a raw ingredient against the local vocabulary or create a deduplicated provisional entry. |
| `lib/db/sync-vocab.ts` | Pull confirmed vocabulary deltas into Dexie, with watermark overlap and version-based full refresh. |
| `lib/db/reconcile-vocab.ts` | Guarded one-time cleanup that clears stale local vocabulary rows, re-pulls, and re-normalizes only the recipes referencing a vanished ingredient id. |
| `lib/db/renormalize-recipes.ts` | Repairs older recipes whose canonical ingredient id array is not index-aligned. |
| `lib/db/normalize-pending-recipes.ts` | `normalizePendingRecipes()` — normalize any local recipe with ingredients but no `canonicalIngredientIds` (e.g. a pulled Telegram bot recipe). Runs on startup and after each sync. |
| `lib/db/pull-own-recipe.ts` | `pullOwnRecipe(id)` — fetch the owner's own recipe from the server into Dexie (with `syncedAt`) when it isn't local yet; used by the recipe-detail deep-link path, then triggers normalization. |
| `lib/db/load-own-recipe.ts` | `loadOwnRecipe(id)`: the recipe from Dexie, else `pullOwnRecipe`. Used by the edit page and edit view, so an edit link opened before the first sync still loads. |
| `lib/db/pantry.ts` | `addPantryItem` (dedups by `ingredientId`, writes dormant `qty`/`unit`/`cat` defaults), `replacePantry` (clear + write in one transaction, used by the login sync) and related pantry ops. |
| `lib/db/supabase-sync.ts` | Fire-and-forget sync on writes: `syncCreate`, `syncUpdate`, `syncDelete`. |
| `lib/db/supabase-sync-collections.ts` | Fire-and-forget create/update/delete sync for collections. |
| `lib/db/sync-queue.ts` | Sends each id's sync requests in call order (recipes, collections, pantry). |
| `lib/db/sync-diff.ts` | Generic diff engine: `computeDiff<T>(local, server)` → server-only / local-only / conflicted / identical buckets. |
| `lib/db/reconcile-plan.ts` | `planReconcile<T>(local, server, opts)` — server-wins planner built on `computeDiff`; returns `{ applyFromServer, pushToServer, deleteLocalIds }` keyed on the `syncedAt` marker. Drives the silent reconciliation in `use-sync-on-login.ts`. |
| `lib/db/save-parsed-recipe.ts` | On-device parse saves: `saveParsedResult()` (skips a link already in the library) and `saveParsedRecipe()` (maps a parse → Dexie recipe + background image upload). |

---

## Auth

| File | Purpose |
|---|---|
| `lib/auth/auth.ts` | better-auth server config (Google, Passkey, Telegram OIDC + Mini App, Drizzle adapter). `onAPIError` forwards auth-endpoint failures to Sentry. |
| `lib/auth/telegram-user.ts` | `miniAppDataToUser()` — maps Telegram Mini App data to a user record with a placeholder email (`user.email` is NOT NULL). |
| `lib/auth/auth-error-report.ts` | `shouldReportAuthError()` — decides which better-auth errors reach Sentry (report 500s / raw throws, skip routine 4xx). |
| `lib/telegram/webapp.ts` | SSR-safe wrapper over `window.Telegram.WebApp` — `isTelegramEnvironment()`, `getTelegramWebApp()`, `loadTelegramSdk()`. |
| `lib/telegram/cloud-storage.ts` | Promise wrapper over the Mini App `CloudStorage` (`getCloudItem`/`setCloudItem`, `CLOUD_PREF_KEYS`) — persists prefs across reopens where localStorage/cookies don't. |
| `lib/telegram/launch-locale.ts` | `resolveLaunchLocale()` (stored choice → else Telegram-language seed) + `localeFromTelegramLanguage()` mapping. |
| `components/telegram-locale-sync/` | Launch effect: restores the Mini App locale (redirects if the URL differs); defers to a deep link. |
| `lib/telegram/recipe-card.ts` | The one recipe-card builder — `recipeCardCaption()`, `recipeCardStats()`, `recipeCardButton()`, `telegramPhotoUrl()` — shared by the share flow and the bot's parse-completion message. |
| `lib/telegram/recipe-inline-result.ts` | `buildRecipeInlineResult()` — wraps the card into a share InlineQueryResult (photo or article). |
| `components/telegram-provider/` | Detects the Telegram WebView, runs SDK lifecycle + auto sign-in (`use-auto-sign-in.ts`); exposes `useTelegram()`. |
| `components/telegram-back-button/`, `components/telegram-deep-link/` | Native BackButton wiring; `start_param` → route (`resolveStartParamHref`). |
| `lib/auth/auth-client.ts` | Client-side auth client (`authClient.useSession()`, etc.). |
| `lib/auth/require-session.ts` | `requireSession()` — gates API routes, returns `{ session }` or `{ response: 401 }`. |
| `lib/auth/session-state.ts` | Module-level `isSignedIn()` flag — updated by `useSyncOnLogin`, read by `syncFetch`. |
| `lib/auth/external-auth-flow.ts` | PWA device-authorization protocol (request/poll device code) + `establishDeviceSession` cookie exchange. |
| `lib/auth/external-browser.ts` | Get the user out to a real browser — open / copy / share a URL, and full-reload after sign-in. |
| `lib/auth/pending-device-auth.ts` | Persist the pending device auth to `localStorage` so it survives the iOS PWA reload-on-foreground. |
| `lib/auth/external-link-plugin.ts` + `external-link-client.ts` | Server + client for the handoff endpoints (`generate`/`redeem`/`device-session`/`cleanup`). Client `pathMethods` are required. |
| `lib/auth/external-auth-config.ts` | External-auth origin/host helpers, `assertSeparateAuthOrigins`. |

---

## Upload & images

| File | Purpose |
|---|---|
| `lib/upload/imagekit.ts` | The only `@imagekit/nodejs` client: `uploadToImageKit()` (base64 into `/recipes`, tagged with its owner), `getImageKitFileTags()`, `deleteFromImageKit()`, and `uploadImageServer()` (fetches the source image with `imageFetchHeaders`, then uploads). |
| `lib/upload/image-fetch-headers.ts` | `imageFetchHeaders(url)` — browser-like `User-Agent`/`Accept` (+ `instagram.com` `Referer` for cdninstagram/fbcdn) so hotlink-guarded CDNs serve the image instead of a 403. |
| `lib/upload/images.ts` | Client calls to the image routes: `uploadImage()` and `deleteImage()`. Re-exports `isImageKitUrl()`. |
| `lib/imagekit-url.ts` | `getOptimizedUrl()` — builds the direct ImageKit CDN URL (`?tr=w-…`) that `RecipeImage` renders, bypassing `/_next/image`. Also `isImageKitUrl()` + `HERO_IMAGE_WIDTH`. |
| `lib/prewarm-recipe-images.ts` | `prewarmRecipeImages()` — idle-time warms a capped batch of recipe hero images into the SW cache; `prewarmRecipeImage()` warms one on pointer intent. `selectPrewarmUrls()` is its pure core. |
| `lib/schedule-idle.ts` | `scheduleIdle()` — shared `requestIdleCallback`/`setTimeout` fallback wrapper. Used by the image prewarm above and `BottomNav`'s tab-route prefetch. |
| `components/recipe-image/index.tsx` | Renders a recipe image as a plain `<img>` on a direct ImageKit URL (not `next/image`), so the service worker caches it. |
| `lib/upload/upload-auth.ts` | `requireUploadAuth()` / `requireUploadAuthOrRateLimit()` — resolve the caller (session user or upload token) as `{ caller } \| { response }`. |
| `lib/upload/image-ownership.ts` | Owner tags written on every ImageKit upload (`ownerTagFor`) and read back before a delete (`ownershipFromTags`). Change who may delete an image here. |
| `lib/upload/image-references.ts` | `isImageInUseByOthers()` — the fallback check for untagged (pre-tag) files: a cached parse result or another user's recipe still using the file. |
| `lib/upload/upload-token.ts` | `mintUploadToken()` / `verifyUploadToken()` via Redis (30 min TTL). |
| `lib/upload/upload-image-source.ts` | Resolves multipart, remote-URL, or base64 upload bodies into one validated source shape. |
| `lib/upload/upload-limits.ts` | Upload size and type constraints. |
| `lib/upload/source-image-failure.ts` | `isSourceImageUnavailable()` + the `SOURCE_FETCH_FAILED` / `sourceFetchFailedMessage()` message constants. Separates an unreachable origin CDN (expected — log it) from a genuine upload defect (capture it). |

---

## Public recipe sharing

| File | Purpose |
|---|---|
| `lib/public-recipes/server.ts` | Fetches public recipe snapshots and sanitizes persisted JSON before rendering. |
| `lib/public-recipes/visibility-client.ts` | Publishes or revokes an owned recipe through the dedicated visibility route. |
| `lib/public-recipes/clone.ts` | Converts a public snapshot into a new private local recipe with fresh row ids. |
| `lib/public-recipes/types.ts` | Public recipe and owner shapes shared by the public page and clone flow. |

---

## Observability / Telemetry

| Task | File |
|---|---|
| Add or change an analytics event | `lib/telemetry/events.ts` |
| Change the telemetry mode (consent gating) | `lib/telemetry/consent.ts` |
| Wire PostHog client (browser SDK) | `lib/telemetry/posthog-client.ts` |
| Wire PostHog server (Node SDK) | `lib/telemetry/posthog-server.ts` |
| Wire Axiom structured logs | `lib/telemetry/axiom.ts` |
| Call an event or log in app code | `lib/telemetry/index.ts` (`trackEvent`, `log`) |

---

## Infrastructure

| File | Purpose |
|---|---|
| `lib/rate-limit.ts` | Redis fixed-window counter plus fail-open parse and embed-match enforcement. |
| `lib/api-limits.ts` | Shared parse/embed rate and request limits plus collection/sync batch sizes. |
| `lib/api-errors.ts` | `ApiError` — typed error responses (`unauthorized`, `badRequest`, `notFound`, `rateLimited`, `internal`, `maintenance`). |
| `lib/redis.ts` | ioredis client singleton (lazy connect). |
| `lib/sync-fetch.ts` | `syncFetch()` — fire-and-forget fetch gated on `isSignedIn()`. Captures unexpected HTTP errors to Sentry; swallows maintenance 503s and transient 502/503/504 blips without reporting. |
| `lib/logger.ts` | `logger.debug/info/warn/error` — prints in dev, silent in production. |
| `proxy.ts` | Next.js middleware (root-level, matches `/api/:path*` + non-API pages). Runs the maintenance-mode gate (`ensureAppAvailable()`) before every `/api/*` request except `/api/auth` and `/api/manifest`, then hands non-API requests to `next-intl`'s locale middleware, whose `NEXT_LOCALE` cookie lasts a year. |
| `app/[locale]/recipes/components/offline-fallback-route/` | Offline fallback: when the service worker served the list for a page it couldn't load, put the list at its own address and open the linked recipe from the device. |
| `i18n/locale-cookie.ts` | `rememberLocale()`: the profile's language switch stores the choice in `NEXT_LOCALE` (a client-side navigation never reaches the middleware), so `/` opens in that language next time. |
| `lib/maintenance.ts` | `ensureAppAvailable()` — reads the single-row `app_config` Postgres table (cached 30 s in module memory, single-flighted); returns a 503 when `maintenance_enabled` is true. Fails open on a DB error, falling back to the last read value. |
| `lib/maintenance-constants.ts` | Client-safe constants shared between the server gate and browser code: `MAINTENANCE_MODE_CODE`, `DEFAULT_MAINTENANCE_MESSAGE`. |
| `lib/api/api-fetch.ts` | `apiFetch()` / `announceIfMaintenance()` / `maintenanceErrorFromResponse()` — client-side detection of a maintenance 503, dispatches a `window` event so `MaintenanceListener` can toast the message anywhere. |

---

## Navigation & routing

| File | Purpose |
|---|---|
| `lib/routes.ts` | Shared UI and app-client route/API URL constants. Use these at feature call sites; framework and internal-only endpoints are not all exported. |
| `lib/transitions.ts` | `useNavigate()` — wraps `router.push` and the navigation stack. |
| `lib/navigation-stack.tsx` | Navigation stack context (iOS-style page overlays). Rebuilds the pages beneath a page reached without the stack; `useIsRebuiltPage()`. |
| `lib/stack-routes.ts` | `StackRoute` declarations and `ancestorChain()`: which page sits beneath which. |
| `components/client-shell/stack-routes.tsx` | The app's stacked pages and their parents. Add a stacked page here. |
| `lib/hooks/use-resume-location.ts`, `lib/resume/last-location.ts` | "Open where I left off": save the page and scroll, reopen them on a cold start, the Profile switch's storage. |

---

## Misc

| File | Purpose |
|---|---|
| `lib/video-url.ts` | `isSocialUrl()`, `getSocialPlatform()`, `isInstagramUrl()` — social URL type detection. |
| `lib/pwa.ts` | Installed-PWA and iOS environment detection. |
| `lib/telegram-bot.ts` | `sendTelegramMessage()`, `sendTelegramPhoto()`, `miniAppDeepLink()`, `savePreparedInlineMessage()`, `extractUrl()`. |
| `lib/web-push.ts` | `sendPushNotification()` via VAPID (`web-push`). No-op when VAPID env vars are missing. |
| `lib/push/parse-push.ts` | Translated push copy for a finished or failed parse (`parseDonePush`, `parseFailedPush`) and `requestLocale()`, which reads the caller's `NEXT_LOCALE` cookie. |
| `lib/parse-job-storage.ts` | localStorage tracking of in-flight parse job ids and their upload tokens. |
| `lib/parse-job-completion.ts` | Race-free guard so only one poller (inline page vs global watcher) runs a parse job's completion side effects. |
| `lib/parse-job-events.ts` | Browser events that hand completed parse-job rows from the global watcher back to the parse page. |
| `lib/units.ts` | `MEASUREMENT_UNITS` (canonical code → `en`/`uk` label: g, kg, ml, l, tsp, tbsp, pcs, pinch) + `unitLabel()` / `toMeasurementUnit()` / `canonicalUnit()`. Localizes the stored unit code for display, and `canonicalUnit()` normalizes a parsed unit on save (`buildSavedRecipeShape`), via an alias table covering en/ua/ru/fr spelling variants. Add a new unit here and to the prompt's `METRIC_UNITS_RULE`. |
| `lib/categories.ts` | Recipe category constants. |
| `lib/category-styles.ts` | Category badge colors (`getCategoryStyle()`) — single source of truth. |
| `lib/url.ts` | `isValidUrl()` (absolute http/https, any host) and `extractFirstUrl()` (pulls the link out of pasted share-sheet text). Shared by the import field's paste action and `useUrlParse`'s submit guard. |
| `lib/utils.ts` | `generateId()` and other small utilities. |
| `lib/theme.ts` | Theme helpers. |
| `lib/recipes-prefetch.ts` | Prefetch helpers for recipe lists. |
| `lib/greeting.ts` | Time-based greeting strings. |

---

## Hooks

| File | Purpose |
|---|---|
| `hooks/use-sync-on-login.ts` | Owns single-flight reconciliation on sign-in, foreground return, and manual refresh: diffs recipes/collections and syncs ingredients, pantry, and parse history. Mounted app-lifetime via `lib/sync-context.tsx`, not per-page. |
| `lib/sync-context.tsx` | `SyncProvider` (mounts `useSyncOnLogin` once in `ClientShell`) + `useTriggerSync()` (pull-to-refresh consumes this, not the hook directly). |
| `hooks/use-parse-job-watcher.ts` | Polls every parse job this device started (and, signed in, the server's unfinished link imports) until done/failed, then completes it via `completeLinkParse`. |
| `hooks/` (rest) | UI hooks: long press, pull to refresh, recipe filter/matcher, recipes page state, live-query transition. |
| `lib/hooks/use-clipboard-link.ts` | Clipboard support for the import field: `pasteLink()` (gesture-driven, Telegram SDK then browser API) and an opportunistic `suggestion` of a copied link, read silently only where `clipboard-read` is already granted. |
| `lib/hooks/` | PWA install/push, telemetry identity, public vocabulary sync, startup normalization, clipboard link, and URL-parse hooks. |

---

## Drizzle / Postgres

| File | Purpose |
|---|---|
| `db/schema/recipes.ts` | Recipes table schema. |
| `db/schema/collections.ts` | Collections table schema. |
| `db/schema/parse-jobs.ts` | Parse jobs table schema. |
| `db/schema/ingredients.ts` | Vocabulary ingredients table schema. |
| `db/schema/pantry.ts` | Pantry table schema. |
| `db/schema/auth.ts` | better-auth tables (do not edit manually). |
| `db/migrations/` | Drizzle migration files. |
| `drizzle.config.ts` | Drizzle config. |

---

## AI connector

| File | Purpose |
|---|---|
| `lib/mcp/config.ts` | Connector constants (paths, token lifetimes, scopes) and `appOrigin()` / `mcpResourceUrl()`. |
| `lib/mcp/metadata.ts` | OAuth discovery documents and the `resource_metadata` URL. |
| `lib/mcp/auth.ts` | `authenticateMcpRequest()` (bearer token → `McpCaller`) and the 401 challenge. |
| `lib/mcp/server.ts` | `createRecipaiMcpServer()`: a per-request MCP server bound to the caller. |
| `lib/mcp/context.ts` | `McpCaller` / `McpToolContext`, plus `instrumentTool()` (telemetry and error capture). |
| `lib/mcp/tools/` | Tool definitions, one file per area. |
| `lib/mcp/clients.ts` | `findOAuthClientName()`: the registered AI app's display name. |
| `lib/auth/mcp-consent.ts` | Consent hardening hooks for the better-auth `mcp` plugin. |
| `lib/recipes/queries.ts` | Owner-scoped recipe reads and search for the connector. |
| `lib/recipes/view.ts` | The recipe shape AI clients see (`toRecipeView`, `recipeAsText`). |
