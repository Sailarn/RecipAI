# API Routes

All routes live under `app/api/`. These routes are the server-sync layer — parsing, local save, and browsing all work without a session. `requireSession()` gates routes that read from or write to Postgres on behalf of the signed-in user; upload routes use `requireUploadAuth()` (session OR short-lived upload token minted at parse-job creation).

---

## Maintenance mode

`proxy.ts` (Next.js middleware) gates every `/api/*` request except `/api/auth/*` and `/api/manifest` behind a DB-backed kill switch, before any route handler runs. `ensureAppAvailable()` (`lib/maintenance.ts`) reads the single-row `app_config` Postgres table (see [data model](data-model.md#app_config)); if `maintenance_enabled` is true the request is short-circuited with `503 { error, code: "MAINTENANCE_MODE" }` and a `Retry-After: 30` header.

The read is **cached in module memory for 30 s** and single-flighted, so this guard costs one query per instance per window rather than a Postgres round-trip on every API call. The practical consequence: toggling maintenance takes up to 30 s to reach an already-warm server instance.

It **fails open**, like the rate limiter below — if the config read throws, the last successfully-read value is used (so a real maintenance window survives a transient blip) and the request is allowed when no value has ever been read. The failure is reported to Sentry with `source: "maintenance-config"`. Failing open matters because this guard also fronts routes that never touch Postgres (image upload, photo parse, embeds); a blip on one small read must not 503 the entire API.

The client detects this via `maintenanceErrorFromResponse` (`lib/api/api-fetch.ts`) — `status === 503` and `body.code === MAINTENANCE_MODE_CODE` — and surfaces the server-supplied message as a toast (`MaintenanceListener`). `syncFetch` swallows it without reporting to Sentry (see [gotchas](gotchas.md)). Toggle via the Supabase dashboard directly — no admin UI yet.

---

## Parse queue

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/parse-queue` | Rate-limited (anon: 15/hr, user: 60/hr) | Create a parse job. Body `{ url, pushEndpoint?, telegramNotify? }`. Returns `{ jobId, uploadToken }`. On a **cache hit** (same normalized URL already parsed by the current `PARSER_VERSION`) the job is inserted already `done` with the cloned result and the response also carries `{ cached: true, result }`. When `telegramNotify` is set and the signed-in user has a linked Telegram account, the job is stamped with their `telegramChatId` and the response echoes `{ telegramNotify: true }` — see the Telegram-notify hand-off below. |
| `GET` | `/api/parse-queue` | Session required | List the signed-in user's parse jobs. |
| `GET` | `/api/parse-queue/[id]` | None | Poll a job's status and result. A job still `pending`/`processing` 10 minutes after its last update is marked `failed` ("Parsing timed out — the job never finished.") and answered as such. |
| `GET` | `/api/parse-queue/active` | Session required | The caller's unfinished jobs (`pending`/`processing`) from any device or the bot, as `{ jobs: [{ id }] }`. Marks the caller's stuck jobs failed first. |
| `POST` | `/api/parse-queue/process` | None (internal) | Process a queued job. Idempotent — skips if job is `done` or `processing` within 90 s. `maxDuration: 60`. |
| `POST` | `/api/parse-queue/claim` | Session required | Adopt anonymous jobs (by id array) into the signed-in user's account. Used on login to link pre-login history. |

**Rate limiting** is enforced on the `POST /api/parse-queue`, `POST /api/parse-recipe/photo` and `POST /api/parse-recipe/text` routes via `enforceParseRateLimit()` from `lib/rate-limit.ts`. The limit is shared across all three endpoints per caller (IP for anonymous, user id for signed-in). Fails open if Redis is unreachable. Signed-out text parses additionally pass `enforceAnonTextParseRateLimit()` (`TEXT_PARSE_RATE_LIMIT.ANON`, 5/hour per IP). Every limiter answers `429 { error, limit, windowSeconds }` with a `Retry-After` header, taken from its config in `lib/api-limits.ts`; the import page builds its message from them ("the limit of 15 imports per hour… try again at 14:20", `lib/parse-recipe/enqueue-failure.ts`), so changing a limit needs no copy change.

---

## Photo & text parse

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/parse-recipe/photo` | Rate-limited (session optional) | Parse a recipe from a base64-encoded image. Body: `{ imageBase64, mimeType, jobId? }`. The current client supplies `jobId` so the synchronous photo result is recorded in `parse_jobs` under the same ID as local history; omitted IDs are generated server-side for compatibility with older clients. One image per request. `mimeType` must be JPEG, PNG, WebP or GIF (400 otherwise, before any model call). |
| `POST` | `/api/parse-recipe/text` | Rate-limited (session optional) | Parse a recipe from pasted text (typically an AI-chat answer). Body: `{ text, jobId? }`. `400` when the trimmed text is shorter than 20 chars; text past 25,000 chars is cut before the model sees it, and text that fails the `looksLikeRecipeText` pre-check fails as not-a-recipe without a model call. Same synchronous `parse_jobs` recording as photo (`url: null`). |

---

## Recipes

These routes back the Postgres copy of local data. Session is only needed to sync; local (IndexedDB) operations bypass them entirely.

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/recipes` | Session required | Create a recipe in Postgres. `400` naming the field when `id`, `title`, `createdAt` or `updatedAt` is missing or invalid, or `ingredients`/`instructions` isn't a list. |
| `GET` | `/api/recipes/[id]` | Session required | Fetch one of the owner's own recipes (any visibility) as `{ recipe }`; `404` if not theirs. Lets a device pull a recipe not yet in local Dexie — e.g. a Telegram bot deep link opened before the full sync. |
| `GET` | `/api/recipes/[id]/public` | None (public by design) | Client-fetchable counterpart to `getPublicRecipe()`, same isPublic-only scope. `403` (no recipe data) when the recipe exists but isn't public, `404` when it doesn't exist, so the app can say "private" or "not found". Recipe ids are random UUIDs, so the 403 reveals nothing guessable. This is now **the** way a shared recipe is resolved: `RecipeDetail` calls it whenever a recipe isn't on the device and isn't the signed-in user's own. The recipe page no longer server-fetches a `publicRecipe` prop — blocking the shell on Supabase made every deep link pay for the rare share case, when the common one (your own recipe, already in Dexie) needs no server data at all. `getPublicRecipe()` is still used in `generateMetadata` for OpenGraph tags. |
| `PATCH` | `/api/recipes/[id]` | Session required | Update a recipe (partial). Sets `updatedAt` from the body, or the server time when absent, except for a body of only the ingredient links (`canonicalIngredientIds`, `unrecognizedIngredients`), which keeps the row's `updatedAt` (a re-link is not an edit; see Issue #5 in the sync doc). Scoped to the signed-in user; `404` when none of theirs has that id. |
| `PUT` | `/api/recipes/[id]/visibility` | Session required | Publish the current owned recipe snapshot or synchronously revoke public access. Normal create/update/sync routes cannot change visibility. |
| `DELETE` | `/api/recipes/[id]` | Session required | Delete a recipe. Scoped to the signed-in user; `404` when none of theirs has that id. The app's sync treats that `404` as already done (`lib/sync-fetch.ts`). |
| `POST` | `/api/recipes/sync` | Session required | Bulk-upsert recipes from the client (max 200). Used by `useSyncOnLogin`. |
| `GET` | `/api/recipes/sync` | Session required | Pull all of the user's recipes from Postgres. |

---

## Collections

These routes back the Postgres copy of local data. Session is only needed to sync; local (IndexedDB) operations bypass them entirely.

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/collections` | Session required | List the user's collections. |
| `POST` | `/api/collections` | Session required | Create a collection. |
| `PATCH` | `/api/collections/[id]` | Session required | Update a collection. |
| `DELETE` | `/api/collections/[id]` | Session required | Delete a collection. |
| `POST` | `/api/collections/sync` | Session required | Bulk-upsert collections (max 200). |

---

## Images

Both routes accept a valid session **or** a short-lived upload token (minted by `POST /api/parse-queue` and stored in Redis for 30 minutes). `upload` additionally allows requests with neither, since a recipe edit outside the parse flow (e.g. anonymous) has no token — those instead go through a per-IP rate limit rather than being rejected outright.

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/images/upload` | Session or upload token, else IP rate-limited | Upload an image to ImageKit. Accepts multipart file data or JSON containing a remote `url` or base64 `file`; the 10 MB cap applies to every source. Multipart and fetched images must be JPEG, PNG, WebP, or GIF. Returns `{ url, fileId }`. Every upload is tagged with its owner (the session user, else a hash of the upload token, else anonymous) for the delete ownership check. Without a session/token the request still proceeds but is capped at `UPLOAD_RATE_LIMIT.ANON` (30/hour per IP, `lib/api-limits.ts`). |
| `DELETE` | `/api/images/delete` | Session or upload token | Delete an image from ImageKit by `fileId`, **only if the caller owns it** — otherwise `403`. Ownership comes from the file's owner tag; parse-cache and anonymous uploads are never deletable on request; files uploaded before tags existed are deletable unless a cached parse or another user's recipe still uses them. A file that is already gone answers `{ success: true }`. Stays hard-gated (no rate-limit fallback) — deletion is already best-effort cleanup on every caller, so a rejected request just orphans a file rather than losing data. |

---

## Ingredients

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/ingredients` | None (public) | Fetch confirmed vocabulary names, aliases, categories, and statuses. Vectors are server-only and omitted. Supports `?since=<ISO>` for delta sync. Returns `{ ingredients, serverMaxUpdatedAt }`; the watermark is the newest returned row's `updatedAt`, or `""` when nothing changed (the client then keeps its own). |
| `POST` | `/api/ingredients` | Session required | Create a provisional vocabulary entry (`{ id, en, ua?, category? }`). Conflict-safe (`onConflictDoNothing`). |
| `POST` | `/api/ingredients/embed-match` | Rate-limited public | Batch-match `{ items: [{ item, en?, ua? }] }` through the embedding provider chain and pgvector. Returns `{ matches, degraded }`; provider exhaustion is HTTP 200 with null matches and `degraded: true`. |
| `POST` | `/api/ingredients/enrich` | Session required | Enrich and confirm a provisional ingredient via AI, then best-effort compute its server-side `passage:` vector. Embedding failure leaves a detectable null vector without blocking enrichment. |
| `POST` | `/api/embed` | `x-embed-secret` | Raw e5-small compute endpoint used between embedding hosts. Accepts `{ texts, prefix? }` and returns `{ vectors }`; it does not query or store application data. |

For anonymous users, the client skips provisional persistence and enrichment (`POST /api/ingredients` and `/api/ingredients/enrich`), so new entries stay in local Dexie. The public embed-match route remains available. See [Local storage & sync](../explanation/local-storage-and-sync.md#ingredient-vocabulary-stays-local-for-anonymous-users).

The public embed-match route accepts 1–64 items with strings up to 200 characters and is limited to 120 requests/minute per anonymous IP or 600 requests/minute per signed-in user. Like parse limiting, it fails open if Redis is unavailable. The shared-secret `/api/embed` endpoint uses the same batch and text bounds but is not publicly rate-limited.

---

## Pantry

These routes back the Postgres copy of local data. Session is only needed to sync; local (IndexedDB) operations bypass them entirely.

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/pantry` | Session required | Fetch the user's pantry items with resolved ingredient names. |
| `POST` | `/api/pantry` | Session required | Upsert one pantry item. Updates the existing `(user, ingredient)` row in place if present (no duplicate), inserts otherwise. Upserts the ingredient first when `ingredientData` is supplied, to avoid FK violations. |
| `DELETE` | `/api/pantry` | Session required | Delete a pantry item by id. |

---

## Web Push

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/push/subscribe` | None (session optional) | Upsert a push subscription (`{ endpoint, keys: { p256dh, auth } }`). If a session is present the subscription is linked to the user. |
| `DELETE` | `/api/push/subscribe` | None | Remove a push subscription by `{ endpoint }`. |

The server sends a push notification via VAPID when a parse job finishes (`POST /api/parse-queue/process`): success sends the recipe title with "Saved to your recipes — tap to open" (signed in) or "Your recipe is ready — tap to open" (anonymous; the device saves it when the app next runs), and failure sends a parse-failed notification with the translated reason. The copy (`lib/push/parse-push.ts`, the `push` locale namespace) is in the language of the device that called `process`, read from its `NEXT_LOCALE` cookie; a call without one (a server-side trigger) gets the default, Ukrainian. Telegram bot messages stay English. The client passes its subscription endpoint when creating a job, but at completion a **signed-in** job is delivered to *all* of the user's current subscriptions — resolved by `userId` at send time, so a device that subscribed after (or instead of) the enqueue-time endpoint still gets the push. Anonymous jobs fall back to the single enqueue-time endpoint. Expired endpoints (`404`/`410`) are pruned per send.

**Telegram-notify hand-off.** Web push is dead inside the Telegram WebView (service workers are unregistered on launch), so a parse started **inside** the Mini App gets its completion from the bot instead. When the client sends `telegramNotify: true` (Mini App, or a web user with a linked Telegram account and the "Telegram notifications" toggle on — `lib/hooks/use-telegram-notify.ts`), `POST /api/parse-queue` resolves the user's chat id (`resolveTelegramChatId`), stamps the job's `telegramChatId`, and kicks `process` off server-side. `process` saves the recipe as for any signed-in job, and also sends the recipe card with the deep-link button. The response echoes `telegramNotify: true` so the client skips its own `/process` call. If the user has no resolvable Telegram connection the response is `{ telegramNotify: false }` and the client starts `/process` as usual.

**Saving.** A signed-in link import is saved into the user's library server-side: by `process` before it marks the job `DONE`, or right away in `POST /api/parse-queue` for a cache hit. That response then carries `serverSaves: true`, `savedRecipeId`, and `alreadySaved`. A link the user already imported is not saved again; the existing recipe's id is returned. `GET /api/parse-queue/[id]` answers a finished signed-in job with `savedRecipeId`. Anonymous imports are saved by the client.

`sendTelegramMessage` (`lib/telegram-bot.ts`) checks the Telegram API response and reports a non-2xx (bad chat id, HTML parse error, rate limit) to Sentry instead of swallowing it — a dropped completion notification is otherwise invisible.

---

## Auth

`/api/auth/[...all]` is the better-auth catch-all (sessions, OAuth callbacks, passkey, Telegram OIDC). Notable plugin routes used by the PWA external-browser sign-in and linking flows:

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/device/code` | Client id | Start a device-authorization grant for PWA Google sign-in. |
| `GET` | `/api/auth/device` | None | Verify a `user_code`'s status. |
| `POST` | `/api/auth/device/approve`, `/device/deny` | Session | Approve/deny a device code (run in the user's real browser). |
| `POST` | `/api/auth/device/token` | None | Poll the grant; once approved returns a session token (no cookie). |
| `POST` | `/api/auth/external-link/device-session` | Token | Exchange the device session token for a real session cookie. |
| `POST` | `/api/auth/external-link/generate` | Session | Issue a one-time account-link handoff token. |
| `POST` | `/api/auth/external-link/redeem` | None | Redeem the handoff token → temporary session cookie. |
| `POST` | `/api/auth/external-link/cleanup` | Session | Delete the temporary linking session. |

See [Auth & Sync](../explanation/auth-and-sync.md) for the full flows. Custom client calls **must** declare their method in the client plugin's `pathMethods` — a body-less call otherwise defaults to GET and POST-only routes 404 (see gotchas).

---

## AI connector (MCP)

A remote [MCP](https://modelcontextprotocol.io) server that AI chat apps (Claude, ChatGPT) connect to as a connector. See the [spec](../specs/ai-connector.md) and [how to test it](../how-to/test-ai-connector.md).

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET`, `POST`, `DELETE` | `/api/mcp` | OAuth bearer token (mcp plugin) | Stateless Streamable HTTP MCP endpoint with JSON responses. No or bad token → `401` with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/mcp"`. Tools act only on the token's user. |
| `GET` | `/.well-known/oauth-protected-resource[/…]` | None | RFC 9728 metadata: resource `<origin>/api/mcp`, authorization server `<origin>`. |
| `GET` | `/.well-known/oauth-authorization-server[/…]` | None | RFC 8414 metadata pointing at the mcp plugin's endpoints. Built in `lib/mcp/metadata.ts` because the plugin's own helper needs a string `baseURL`. |
| `POST` | `/api/auth/mcp/register` | None | Dynamic client registration (better-auth `mcp` plugin). |
| `GET` | `/api/auth/mcp/authorize` | Session (else → sign-in page) | Always goes to the consent page (`forceMcpConsent`). |
| `POST` | `/api/auth/oauth2/consent` | Session | Consent page decision `{ accept, consent_code }` → `{ redirectURI }`. |
| `POST` | `/api/auth/mcp/token` | Client (PKCE for public clients) | Code and refresh grants. Codes still awaiting consent are refused (`rejectUnconsentedCode`). Access tokens last 1 h, refresh tokens 30 days. |
| `GET`, `DELETE` | `/api/mcp/connections` | Session required | The user's connected AI app clients (`{ connections: [{ clientId, name, app, connectedAt, lastActiveAt }] }`), and disconnect with body `{ clientIds }` (deletes their tokens and consents). |

**Tools** (all scoped to the token's user):

| Tool | Kind | Notes |
|---|---|---|
| `search` | read | `{ query }`, ChatGPT's shape plus extra fields. Every word must match the title, description, an ingredient name or a collection name; an empty query lists the newest. Up to 50 results: `{ results: [{ id, title, url, category, servings, totalTimeMinutes, tried }] }`. |
| `fetch` | read | `{ id }` → `{ id, title, text, url, metadata }`: `text` is the readable recipe, `metadata` the full structured recipe (sections inlined as names, numbered steps, collections). |
| `create_recipe` | write | The main way recipes arrive: the chat parses text, photos or pages itself. Structured ingredients and steps with optional sections and step images. `sourceUrl` is stored without tracking parameters and dedupes. Optional `imageUrl` is copied to ImageKit (public https hosts only); returns `warnings` if it couldn't be. |
| `update_recipe` | write | Partial; `null` clears; lists are replaced whole. Replacing ingredients resets vocabulary ids (device re-normalizes). `imageUrl` sets or (with `null`) removes the main photo and resets its crop. Returns `{ recipe, warnings? }`. |
| `delete_recipe` | write, destructive | Image left in ImageKit (may be shared via the parse cache). |
| `import_recipe` | write | For social posts (Instagram, TikTok, YouTube, X) and pages the chat can't open. Through the parse queue with the link cleaned of tracking parameters; shares the hourly AI parse budget. Failures return a hint to fall back to `create_recipe`. |
| `get_import_status` | read | Returns the saved recipe once done. |
| `list_collections`, `create_collection`, `add_to_collection`, `remove_from_collection` | read / write | Owner checks on both recipe and collection. |

Every tool has a `title` and either `readOnlyHint: true` (search, fetch, get_import_status, list_collections) or `destructiveHint: true` (all writes), as Claude's directory requires; a test enforces it.

**Public pages and review access** (outside the locale tree, excluded from the locale middleware):

| Route | Purpose |
|---|---|
| `/privacy` | Privacy policy (linked from Profile and the directory listing). |
| `/connector` | Connector docs: setup, tools, three example prompts. |
| `/external-auth/review` | Hidden, unlinked, unindexed reviewer sign-in (email + password; sign-up disabled). Account seeded by `bun run seed:review-account`. |

Refresh tokens rotate: after a successful refresh grant the used refresh token's row is deleted (`rotateRefreshToken`), so it can't be replayed.

Rate limits: 120 reads and 30 writes per minute per user (`MCP_RATE_LIMIT`), failing open without Redis.

---

## Telegram bot

| Method | Route | Auth | Description |
|---|---|---|---|
| `POST` | `/api/telegram-bot` | Webhook secret (optional) | Receives Telegram messages. Extracts URLs and enqueues parse jobs linked to the user's Telegram account; `/parse_text` parses pasted recipe text (see below). |
| `POST` | `/api/telegram/share-recipe` | Session | Body `{ recipeId }`. For a **public** recipe, mints a prepared inline message (Bot API `savePreparedInlineMessage`) and returns `{ preparedMessageId }` for the Mini App's `WebApp.shareMessage`. See [Telegram Mini App](../explanation/telegram-mini-app.md). |

The webhook secret (`TELEGRAM_WEBHOOK_SECRET`) is verified if set; if not set the route accepts all requests. Only one instance should own the webhook. On parse completion the bot sends the **unified recipe card** (`lib/telegram/recipe-card.ts`) — a native photo card (`sendTelegramPhoto`) with a `✅ Saved to RecipAI` header and a `🍳 Open recipe` button deep-linking (`startapp=recipe_<id>`) into the Mini App, the same card the share flow sends.

**`/parse_text`** (underscore — Telegram command names allow only `[a-z0-9_]`). Text is never auto-detected; only the command routes to text parsing (`lib/telegram/parse-text-command.ts`):

- `/parse_text <recipe>` — parses the text after the command (multi-line is fine).
- bare `/parse_text` — the bot replies with a `force_reply` prompt; a reply **to that prompt** is parsed. Stateless: the reply's `reply_to_message` identifies it, no conversation state is stored. A reply wins over URL detection, so a recipe that cites its source link still parses as text.

The webhook answers immediately and runs the parse in `after()`: `executeDirectParseJob` (a `parse_jobs` row with `url: null` and the chat id) → `saveAndSendRecipe` (`lib/telegram/save-and-send-recipe.ts`, the same save + recipe-card path queued Telegram jobs use) → or a `classifyParseError` message on failure. Telegram caps a message at 4096 chars, so a longer recipe must be trimmed by the user — the client splits it and only the first part is the reply.

Register the command in the bot menu once with Bot API `setMyCommands` (or @BotFather → Edit Commands): `parse_text — Parse a recipe from text`.

---

## PWA manifest

| Method | Route | Auth | Description |
|---|---|---|---|
| `GET` | `/api/manifest` | None (public) | Serves the web app manifest (`application/manifest+json`, `Cache-Control: no-cache`). `start_url` is `/pwa-launch.html` — a zero-CSS static shell that paints dark instantly and JS-redirects to the real app, giving PWA cold launches a native-feeling dark splash instead of a white flash. Referenced from root `app/layout.tsx` metadata. |
| `GET` | `/api/build` | None (public by design) | Returns `{ buildId }` — the build the **server** is serving right now, `force-dynamic` + `Cache-Control: no-store`. `reportBuildFreshness()` (`lib/pwa/build-freshness.ts`) compares it against the id compiled into the running bundle to detect a document left over from a previous deploy, emitting `stale_document_detected` and pulling a fresh service worker. It must be asked over HTTP rather than read locally: any value baked into the bundle would be as stale as the bundle itself. The service worker routes `/api/*` through `NetworkOnly`, so the answer is never cached. Unauthenticated on purpose — staleness is a property of the document, not the user, and has to be answerable before anything else resolves. Maintenance mode does gate it like any other `/api/*` route; the caller treats a non-OK response as "no answer" rather than as staleness. |
