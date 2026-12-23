# Parse Pipeline

How RecipAI turns a URL, photo, or pasted text into a structured recipe.

---

## Overview

There are four entry paths:

```mermaid
graph TD
    A[User pastes URL] --> B{Social URL?}
    B -->|Yes - Instagram/TikTok/YouTube/X| C[Social pipeline]
    B -->|No| D[Web pipeline]
    E[User uploads photo] --> F[Photo pipeline]
    T[User pastes recipe text] --> TP[Text pipeline]

    C --> G[Parse job in Supabase]
    D --> G
    G --> H[ParsedRecipe saved to Dexie]
    F --> H
    TP --> H
```

---

## Web pipeline (`lib/parse-recipe/web.ts`)

```mermaid
graph LR
    A[Fetch HTML] --> B{PhantomJsCloud}
    B -->|fail| C{scrape.do}
    C -->|blocked| P[scrape.do premium proxy]
    P --> D
    B -->|ok| D[Extract Recipe JSON-LD context]
    C -->|ok| D
    D --> F[Strip script/style/svg]
    F --> G[Extract images]
    G --> H[trimChrome]
    H --> I{Enough text left?}
    I -->|yes| J[Send trimmed text]
    I -->|no - safety floor| K[Send full text]
    J --> L[AI model chain]
    K --> L
    L --> M[ParsedRecipe]
```

Every URL parse goes through the AI. The former schema.org JSON-LD fast path was removed: a site's structured data can silently omit ingredients (14 of 16 on a real recipe), and a wrong recipe is worse than a slightly slower one. Recipe JSON-LD is retained only as labeled reference context beside the visible page text; it is never accepted directly as the result.

**HTML trimming (`trimChrome`):** walks every `ul`, `ol`, `nav`, `header`, `footer`, and `div`. Blocks larger than 200 chars where more than 60% of the text is link text are removed as site chrome (menus, footers). A safety floor prevents gutting pages where the recipe content itself is link-dense: if the trimmed result is less than 300 chars or less than 10% of the original, the full text is used instead.

**Text limit:** the final text is sliced to 25,000 characters before being sent to the AI.

**A bot-check page counts as a failed scrape.** Sites behind Cloudflare (and PerimeterX, DataDome, Akamai) answer a scraper with a challenge page ("Just a moment...") of about 5 KB, which is past the 1,000-character floor, so it used to go to the AI as if it were the page and come back as "Couldn't extract a recipe" (sallysbakingaddiction.com and theloopywhisk.com, October and November 2026). Both scrapers now check the HTML with `looksLikeBotCheck` (`lib/scrapers/bot-check.ts`) and throw "returned a bot check page": PhantomJsCloud's throw sends the parse to scrape.do, and if scrape.do and its premium retry (below) are blocked too the user sees the retryable "site may block scrapers" message instead of a wrong "not a recipe", without spending an AI call. The markers only match the interstitial itself; a Turnstile widget embedded in a normal page does not count (a first version matched `cf-chl-`, which is also in the rendered widget's `cf-chl-widget-` id, and rejected good klopotenko.com pages on 22 and 23 December 2026). scrape.do is called over HTTPS because its token travels in the query string.

**A blocked scrape.do request gets one premium retry.** When scrape.do throws `ScrapeBlockedError` (a bot-check page, or status 403 or 502), `fetchHtmlWithScrapeDoPremium` asks once more through a residential proxy (`super=true`). It costs 10 credits against 5 for the normal rendered request, and the free plan has 1,000 a month, so other failures (404, spent quota) don't trigger it. It skips browser rendering, which would raise the cost to 25; most recipe sites send the recipe in their HTML. If it fails too, the user sees the original block. Logged as `scrape_do_premium_fallback` and `scrape_do_premium_failed`; a success has `scraper: "scrape-do-premium"` in `parse_pipeline`.

**Scraper fallback is logged, not silent.** `parseWebRecipe` accepts an optional third `htmlFetcher` parameter (defaults to the PhantomJsCloud→scrape.do chain above), mirroring the `aiCaller` seam on the AI model chain below. No production caller passes one; it exists so `scripts/local/model-eval/` (gitignored) can substitute a local Playwright render instead of spending scraper credits on every provider it tests. When PhantomJsCloud fails and the chain falls through to scrape.do, the underlying PhantomJS error is logged (`log("warn", "phantomjs_fallback", { url, error })`) rather than discarded. A prior version swallowed it silently, which made a real PhantomJsCloud "out of credits" (402) failure indistinguishable from any other cause once scrape.do's own error was all that surfaced.

---

## Social pipeline (`lib/parse-recipe/video.ts`)

Supports Instagram posts/Reels, TikTok videos, YouTube videos/Shorts, and X/Twitter status posts.

```mermaid
graph LR
    A[Social URL] --> B[Apify actor for platform]
    B --> L{Duration <= 30 min?}
    L -->|no| X[Fail permanent]
    L -->|yes/unknown| C{Transcript available?}
    C -->|yes| F[Build social prompt]
    C -->|no + video URL| D[Fetch media buffer]
    D --> E[Groq Whisper transcription]
    E --> F
    C -->|no video| G[Use caption/images]
    E -->|transcript too short| G
    G --> F
    F --> H[AI model chain]
    H --> I[ParsedRecipe]
```

Requires `APIFY_TOKEN`. `GROQ_API_KEY` is only required when a social actor returns downloadable video/audio without a transcript. Static posts can parse from caption and image context. Social videos with actor-reported duration over 30 minutes fail before transcription or AI; downloadable media with `Content-Length` over 24 MB fails before buffering. If a post has no caption, transcript, images, or video media, parsing fails.

---

## Photo pipeline (`app/api/parse-recipe/photo/route.ts`)

Photos bypass queue processing — parsing is synchronous — but the route records the outcome in `parse_jobs` for history sync.

```mermaid
graph LR
    A[Client compresses image] --> B[POST /api/parse-recipe/photo]
    B --> C[Rate limit check]
    C -->|ok| D[Create processing history row]
    D --> E[Build photo prompt]
    E --> F[AI model chain - multimodal]
    F --> G[Complete server history row]
    G --> H[ParsedRecipe]
    H --> I[Saved to Dexie locally]
```

The image is sent as a base64-encoded string alongside a text prompt. Both Gemini (via `inlineData`) and OpenAI (via `image_url` with a data URI) support this format. Photo history is recorded locally in Dexie and server-side in `parse_jobs` without a `url`; the image itself is not retained. One image per parse — the route takes a single `imageBase64`, and the client downscales it to 1024px JPEG first (multiple photos would also run into Vercel's 4.5 MB request body limit).

---

## Text pipeline (`app/api/parse-recipe/text/route.ts`)

The "Text" tab takes a pasted recipe — usually an AI chat's answer or a copied message. Like photos it parses synchronously, through the same `runDirectParseJob` runner (`lib/parse-recipe/direct-parse-job.ts`) that records the `parse_jobs` row, validates completeness and logs `parse_pipeline`. If recording a successful parse in `parse_jobs` fails, the error goes to Sentry and the recipe is still returned. `buildTextPrompt` tells the model to ignore conversational filler and markdown and to take only the first recipe when several are present. Text is capped at 25,000 chars (`MAX_RECIPE_TEXT_CHARS`, `lib/parse-recipe/text.ts`) — the same budget as a scraped page, and the single knob for the limit. Measured on saved recipes, title + ingredients + steps average ~870 characters (longest ~4.6k); the rest of the budget is room for blog prose or a chat answer's preamble.

Pasted text is the cheapest input to abuse, so it has two guards beyond the shared parse limit. **A cheap pre-check** (`looksLikeRecipeText`, `lib/parse-recipe/text-extract.ts`) answers not-a-recipe *without calling the model* for a bare link, text that is mostly symbols, or a single line with no digits and no list lines. It is deliberately lenient — the model's own not-a-recipe rule catches the subtler cases — and a rejection is logged as `parse_text_rejected`. **Signed-out callers** also get `TEXT_PARSE_RATE_LIMIT.ANON` (5/hour per IP, `lib/api-limits.ts`) on top of the shared limit. The web route and the bot's `/parse_text` both go through `extractRecipeFromText`. On the client, photo and text share `useDirectParse` (`lib/hooks/use-direct-parse.ts`): the save into the library, history, telemetry and the announcement — see "Every finished parse is saved automatically" below.

---

## AI model chain (`lib/ai.ts`)

All four pipelines funnel through the same `generateJson` in `lib/ai.ts` (via the `callAiForRecipe` / `callAiForRecipePhoto` wrappers). Recipe and photo extraction walk `EXTRACTION_MODEL_CHAIN`: `gemini-2.5-flash` → `gemini-3-flash-preview` → `gemini-3.6-flash` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-2.5-flash-lite`. Ingredient enrichment (`callAiForIngredient`) walks the shorter `INGREDIENT_MODEL_CHAIN`, Lite models first: `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-2.5-flash-lite` → `gemini-2.5-flash`.

```mermaid
graph LR
    A[generateJson] --> B[gemini-2.5-flash]
    B -->|fail| C[… newer Flash models …]
    C -->|fail| D[Flash-Lite models]
    D -->|fail| DS{context=recipe AND<br/>DEEPSEEK_API_KEY set?}
    DS -->|yes| DM[deepseek-v4-flash]
    DS -->|no| E{OPENAI_API_KEY set?}
    DM -->|fail| E
    E -->|yes| F[gpt-4o-mini]
    E -->|no| G[Throw last error]
    F -->|fail| G
    B -->|ok| H[ParsedRecipe]
    C -->|ok| H
    D -->|ok| H
    DM -->|ok| H
    F -->|ok| H
```

All Gemini models are called through `@google/genai` with `responseMimeType: "application/json"` and a **45s per-attempt timeout** (`GEMINI_TIMEOUT_MS`) — successful calls peak just under 30s, so a hung attempt falls through to the next model instead of stalling the parse. A response with no text (a blocked prompt, no candidates) also counts as a failed attempt. Every prompt asks for one JSON object: a reply that wraps it in a one-item list is unwrapped, and any other shape (an empty list, several recipes) counts as a failed attempt too. DeepSeek and OpenAI both use `response_format: { type: "json_object" }` via a shared `callOpenAiCompatibleJson` helper (same request shape, different base URL/model/key), with a 90s timeout on each — neither had an explicit timeout before, and DeepSeek's heavier `deepseek-v4-pro` tier was observed hanging past 2 minutes in side-by-side model testing (`scripts/local/model-eval`), which is why production uses the faster `deepseek-v4-flash` specifically.

**Free-tier limits.** Google no longer publishes per-model numbers; the project's limits are on the "Rate limits by model" page in Google AI Studio, applied per project and reset at midnight Pacific time. As of October 2026 every Flash model in the chain gets **5 RPM / 20 RPD** and the 3.x Flash-Lite models **15 RPM / 500 RPD**, each in its own bucket — so 20 parses a day exhaust `gemini-2.5-flash`, and the chain's length is what keeps parses on the free tier. A quota-exhausted model answers 429 in milliseconds, so walking past it costs almost nothing. Enrichment leads with the Lite models because it runs once per new ingredient and used to burn the Flash RPM in bursts. Not every listed model is free: `gemini-3.5-flash` (no Lite), `gemini-3.7-flash` and the Pro models show 0 / 0 on the free tier, and `gemini-2.0-flash` was retired. Before adding a model, check both `GET /v1beta/models` and the AI Studio page.

DeepSeek is skipped entirely for `context: "photo"` (its chat API has no image input) and whenever `DEEPSEEK_API_KEY` is unset — the chain falls straight through to the OpenAI check in either case. The OpenAI fallback is only active when `OPENAI_API_KEY` is set — without either optional key, the chain ends at its last Gemini model.

`parseWebRecipe`, `parseVideoRecipe`, and `parseRecipeFromUrl` all accept an optional second `aiCaller` parameter (defaults to `callAiForRecipe`). No production caller passes one — it exists solely so the local model-comparison harness (`scripts/local/model-eval/`, gitignored) can run the exact same scrape/trim/prompt/validate pipeline against a different provider without duplicating that logic.

---

## Parse queue (`app/api/parse-queue/`)

URL and social parses go through a job queue backed by Supabase `parse_jobs`.

```mermaid
sequenceDiagram
    participant Client
    participant Queue as POST /parse-queue
    participant Process as POST /parse-queue/process
    participant Poll as GET /parse-queue/[id]

    Client->>Queue: { url }
    Queue->>Queue: Rate limit check
    Queue->>Queue: Cache lookup (normalized_url + PARSER_VERSION)
    Queue-->>Client: { jobId, uploadToken } (+ cached, result on hit)
    Client->>Process: { jobId } (fire-and-forget)
    Client->>Poll: polling, 3s backing off to 30s
    Process->>Process: Idempotency check (skip if done/in-flight)
    Process->>Process: Parse recipe + attempt ImageKit upload
    Process-->>Poll: status: done, result: ParsedRecipe
    Poll-->>Client: recipe ready
```

**Result cache.** Before enqueuing, `POST /parse-queue` normalizes the URL (`normalizeSourceUrl` — strips tracking params, collapses Instagram `reel`/`reels`/`p`/`tv` to one media id) and looks for a prior `done` job with that `normalized_url`, the current `PARSER_VERSION`, at least one ingredient, and at least one instruction. On a hit it inserts the new job **already `done`** with the cloned result and returns `{ cached: true, result }`, so the client persists it into `parsedRecipes` immediately and the fire-and-forget `process` call no-ops. Bump `PARSER_VERSION` (`lib/parse-recipe/parser-version.ts`) to invalidate the cache after a prompt/model change.

**Image durability.** The process route attempts to upload the recipe image to ImageKit at parse time, while the source URL is fresh, and stores the stable URL in `result` when that succeeds. Source CDN URLs — Instagram's especially — expire within hours, so without this a cached parse can render a broken image. The upload runs server-side for signed-in and anonymous jobs alike, but it is best-effort: on failure the process keeps the original source URL and still completes the parse — but it now **reports that failure to Sentry** (`ApiError.capture`) instead of swallowing it, because a swallowed failure silently persists an expiring URL. The server fetch (`uploadImageServer`, and the client-save path's `resolveFromUrl`) sends **browser-like headers** (`imageFetchHeaders`) — a real `User-Agent`, an image `Accept`, and an `instagram.com` `Referer` for `cdninstagram.com`/`fbcdn.net` hosts — because Instagram's CDN answers a bare Node fetch with a 403 or an HTML block page, which was leaving recent recipes stuck on the expiring source URL.

**Non-recipes and incomplete extractions fail.** Every AI prompt first asks the model to return only `{"notRecipe": true}` when the input is not a recipe. The server also validates every URL, social, photo, and text result: a recipe must contain at least one ingredient **and** at least one instruction. Invalid results are treated as failures and are never cached or announced as "recipe ready." Queued URL/social failures send a failure push when the enqueueing client supplied a push endpoint; the synchronous photo and text routes return their error directly and do not send push. Each rejection emits a `parse_incomplete` log (Axiom, server-side, consent-independent) carrying `source` (`page` / `social` / `photo` / `text`), `reason` (`not_recipe` / `no_ingredients` / `no_instructions`), the source URL when one exists, and an optional `jobId`. Under-extractions also include the title, ingredient/instruction counts, and the full partial `result` the model returned; a failed job never persists its result, so this log is the only record of it. These failures remain **retriable** in parse history: an under-extraction can succeed on a second pass.

**Idempotency:** if a job's `updatedAt` is less than 90 seconds old and its status is `processing`, a new `process` call is silently skipped. This prevents duplicate AI calls from repeated requests.

**Failures reach Sentry once, after retries.** `process` runs the parser through `parseWithRetry` (`app/api/parse-queue/process/helpers.ts`): two attempts, 4 s apart, skipping the retry for permanent failures (`isRetryable`). Each failed social attempt still logs `social_parse_failed` to Axiom and tracks it in PostHog with its `reason`, but `video.ts` no longer reports to Sentry itself — it throws a `SocialParseError` (`lib/parse-recipe/social-parse-error.ts`) that keeps the original message and carries `platform`, `reason`, and `durationSeconds`, with the original error as `cause`. Only the route's final `catch` reports, through `reportParseFailure`, so a transient failure the retry recovers from (e.g. a DNS blip fetching Instagram's video CDN) is never a Sentry issue. It reports only failures nothing explains — a social `reason` of `unexpected`, or any other error `classifyParseError` maps to the generic message — and attaches the job's `userId` as the Sentry user, plus `jobId`, `url`, `retried`, and `source` (`telegram` / `app`), and the social context when present. This also covers non-social failures inside the `try` (web parses, server-side save), which were previously recorded only on the job row.

**Poll cadence and the give-up deadline.** `use-parse-job-watcher` starts at 3 s and multiplies the gap by 1.5 after each `processing` response, capped at 30 s — most parses land in the first few polls, and a long-running job gains nothing from being asked every 3 s (each poll is a server round-trip, and through the proxy a maintenance-config read). A job the server still reports as `processing` **15 minutes** after the watcher picked it up is abandoned: the watcher claims the completion, drops the saved job id, writes a `failed` parse-history entry with reason "Parsing timed out — the job never finished," and surfaces an error toast, so a stuck parse leaves a record instead of polling for the lifetime of the tab. Network errors are exempt — offline is a normal state here, so they keep retrying every 5 s and never count towards the deadline.

**Stuck jobs are cleaned up on read.** There is no scheduler. A job still `pending` or `processing` 10 minutes after its last update (`lib/parse-recipe/stale-parse-jobs.ts`) was never kicked off, or its server died mid-parse, so nothing will finish it. The status route and `GET /api/parse-queue/active` mark such jobs `failed` whenever they read them, so a stuck job resolves the next time anyone looks at it. The watcher's own 15-minute deadline stays as a backstop for when the server can't be reached.

**"Parse another" lets go of a running job without dropping it.** The parse page stops following the job, but the job id stays registered, so the global watcher still finishes it, including after a reload.

**Every finished parse is saved automatically.** There is no review step: a parse that completes goes straight into the library, and the user gets a plain toast (the title and "Added to your recipes", no actions) plus an entry in the notifications bell. They edit the recipe afterwards if they want to.

- **Signed-in link imports are saved server-side.** `process` calls `saveParsedRecipeForUser` *before* marking the job `DONE`, and the enqueue route does the same for a cache hit (returning `savedRecipeId`). The status route answers a finished signed-in job with `savedRecipeId`. The client then triggers a sync to pull the recipe in, and can open it by id straight away, since recipe detail fetches an owned recipe that isn't local yet. Saving on the server means two open devices can't each save a copy, and a parse finishes into the library even if every tab is closed.
- **Anonymous link imports are saved on the device.** There is no server library, so the client saves the result (`saveParsedResult`, `lib/db/save-parsed-recipe.ts`) when it learns the job finished.
- **Photo and text imports are saved on the device** by `useDirectParse`, for everyone. They complete inline on the device that started them, and the save syncs up as usual. A link the model echoed from the text is dropped, so these recipes have no source.
- **The same link is never saved twice in one library.** Both saves first look for a recipe imported from the same link (compared through `normalizeSourceUrl`): `findRecipeIdBySource` on the server, scoped to the user, and `findLocalRecipeIdBySource` on the device. When one exists, nothing new is written; the existing recipe is opened, and the toast and card say it was already there. Imports without a link (photo, text) are never de-duplicated. The Telegram bot follows the same rule, and its card then reads "📚 Already in RecipAI".

**One completion, wherever it is noticed.** `use-parse-job-watcher` (mounted globally in `client-shell`) polls every job this device started, plus, for a signed-in user, every unfinished link import the server lists in `GET /api/parse-queue/active` (other devices, the bot), on launch and on every return to the foreground. On `done` it calls `completeLinkParse` (`lib/parse-recipe/complete-link-parse.ts`): the server-side or on-device save described above, the history entry, then `announceSavedParse` (bell entry, toast, and a `parse-job-settled` window event). The parse page (`use-url-parse`) doesn't poll at all. It follows one job, shows the background banner, and renders the saved card (`components/parse-saved-card`: Open recipe · Parse another) or the error when that job's `parse-job-settled` event arrives. The only completion the page runs itself is an instant cache hit, which never reaches the watcher. `claimJobCompletion(jobId)` (`lib/parse-job-completion.ts`) still guarantees exactly one completion per job id.

**The bell lists finished parses.** `components/parse-notifications-sheet` reads Dexie `parseNotifications` (v13), keyed by job id so a job announced twice stays one row. A saved entry opens its recipe; a failed one opens import history. Either way the entry is then removed, and ✕ dismisses it without opening. The old `parsedRecipes` drafts table stays only so a startup migration (`saveLeftoverParseDrafts`) can save drafts left over from the review flow. It skips any whose link is already saved.

**Anonymous jobs:** jobs created without a session have `user_id = null`. On login, `POST /api/parse-queue/claim` adopts them into the user's account so they appear in the server-side history.

**Telegram-notify hand-off.** A parse started **inside** the Mini App can't rely on web push (dead in the Telegram WebView — service workers are unregistered on launch), so the bot sends the completion instead. When the "Telegram notifications" toggle is on (`lib/hooks/use-telegram-notify.ts` — default on for Telegram-connected users, per-device localStorage), the client sends `telegramNotify: true`; the enqueue route resolves the user's `telegramChatId` (`resolveTelegramChatId`) and stamps the job with it. `process` then saves through `saveAndSendRecipe`, which is the same server-side save plus the recipe card in the chat. Such a job is also kicked off server-side (`triggerParseProcess`), so it completes even if the Mini App closes right after enqueuing. The client sees the echoed `telegramNotify: true` and skips its own `/process` call, which would race the server for the job. Every other part of the completion is the normal signed-in path. Other parses are started by the client on purpose: the server trigger goes through `NEXT_PUBLIC_BETTER_AUTH_URL` (the Vercel host, with a 60s function cap), while the client reaches `/process` on the app's own host. `sendTelegramMessage` reports a non-2xx from the Telegram API to Sentry, so a dropped notification is diagnosable rather than silent.

---

## Rate limiting (`lib/rate-limit.ts`)

AI parse requests (URL, photo, and text) share a single Redis fixed-window counter per caller:

| Caller | Limit |
|---|---|
| Anonymous (by IP) | 15 requests / hour |
| Signed-in (by user id) | 60 requests / hour |

The counter uses Redis `INCR` + `EXPIRE`. Rate limiting **fails open** — if Redis is unreachable the request proceeds and the error is captured by Sentry.

---

## Parse history (`lib/db/parse-history.ts`)

Every finished parse (done or failed) is recorded locally in Dexie `parseHistory`. The table is capped at 100 entries (oldest pruned). On login, the client syncs its local history with the server via the claim + pull flow in `useSyncOnLogin`.

Failed URL entries expose a **Retry** action. It creates a new queue job and hands it to the existing background watcher; the original failed entry remains as history. Retry is hidden for **permanent** failures — private/restricted accounts, unsupported platforms, and videos with no extractable content (classified by `isRetriableFailure` in `friendly-parse-error.ts`) — because re-running the same URL cannot succeed. Photo entries never expose Retry because the source image is not retained.

Photo parsing remains synchronous, but each request also creates and completes a `parse_jobs` row with `url = null`. The client-generated job ID is reused for the local history entry, so anonymous photo parses can be claimed on login and later pulled on other devices just like URL/video history.

---

## Display language

A recipe is written in one language: Ukrainian when the source is Ukrainian or Russian, English for anything else. The ingredient `original` field always keeps the verbatim source text.

The language is decided in code, not by the model. `detectRecipeLanguage()` (`lib/parse-recipe/detect-language.ts`) counts Cyrillic against Latin letters around the ingredient lines (an amount followed by a unit, such as `250 г` or `200 g`), so site chrome in another language does not count. The prompt then says which language to write in. This fixed a Ukrainian recipe from a ChatGPT share page that came out in English: the page chrome ("Log in", "Report conversation", "ChatGPT is AI and can make mistakes") is English, and the model judged the page by it.

- **Web, text and social** imports detect the language from the page text, the pasted text, or the caption plus transcript. Web detection ignores the JSON-LD block, whose keys are English whatever the recipe's language.
- **Photo** imports have no text before the model call, so the photo prompt keeps the older rule and the model judges the source itself. The same rule applies when the text has too few letters to tell.

## Modifier & section extraction

All four prompts (`lib/parse-recipe/prompts.ts`) share one ingredient/instruction schema block and extract two display-only annotations alongside the recipe:

- **Modifiers.** The prompt lists the curated `PREPARATION_MODIFIERS` keys (`lib/parse-recipe/modifiers.ts`, injected via `modifierPromptList()` so prompt and enum never drift). The model chooses zero or one key, moves that preparation/state phrase out of `item`, and keeps the verbatim source in `original`. Saved ingredients use `modifiers[]`; users may add more keys in the edit form.
- **Sections.** The model emits short free-form labels (`"For the base"`, `"Sauce"`) with exact label reuse across ingredients and steps. `buildSavedRecipeShape()` converts those labels once into `Recipe.sections` and row-level `sectionId` references. Server-side saves and on-device parse saves use the same helper.

Both are metadata for rendering only and are excluded from search, pantry, and vocabulary matching. Ingredient and step metadata lives in their existing JSON arrays, while the structured catalog uses the `recipes.sections` jsonb column added by migration `0023`. All parse paths produce the annotations in their single extraction call. Bump `PARSER_VERSION` (`parser-version.ts`) whenever the prompt changes so the result cache invalidates.

## After parsing: ingredient normalization

A `ParsedRecipe` is not the end of the line. When it is saved, each ingredient is matched against the canonical vocabulary to populate `canonicalIngredientIds`:

```mermaid
graph LR
    A[Parsed ingredient] --> B{Client Fuse text match}
    B -->|hit| C[Canonical ingredient id]
    B -->|miss| D[POST /api/ingredients/embed-match]
    D --> E[Embedding provider chain]
    E --> F[Postgres pgvector top-2 search]
    F -->|confident match| C
    F -->|no match or degraded| G[Create provisional]
    G --> H[AI enrichment]
    H --> I[Server passage embedding]
    I --> J[Store vector in Postgres]
```

Fuse matching remains client-side against the confirmed names and aliases stored in Dexie. Only Fuse misses are sent to `POST /api/ingredients/embed-match`, where the server embeds the query through the configured provider chain and searches Postgres with pgvector. If every embedding provider is unavailable, the route returns a normal degraded response and the client continues through provisional creation instead of failing the recipe save. This is the current state on Vercel: its `EMBED_PROVIDERS` points only at the abandoned Pi, so embedding matching never succeeds there.

AI enrichment also computes the confirmed canonical name's `passage:` embedding server-side. The former on-device model, worker, download consent, and local cosine scan have been removed. See [Ingredient Vocabulary](ingredient-vocabulary.md) for the full matching and enrichment flow.

**Normalization is client-side, so server-created recipes need catching up.** Server-side saves (every signed-in link import, and the Telegram bot) write the parsed recipe straight into Postgres (`parse-queue/process`) with **no** `canonicalIngredientIds` — normalization runs in the browser, not the queue worker. Any recipe pulled to a device without canonical ids is normalized there: `normalizePendingRecipes()` (`lib/db/normalize-pending-recipes.ts`) runs on startup (`useNormalizeOnStartup`) **and after every sync**, and the deep-link owner-pull (`pullOwnRecipe`) kicks it off for the one recipe it fetches. The result is written back to Dexie and pushed to the server, so other devices pull the already-normalized copy. `normalizeRecipeIngredients` guards against two of these passes running for the same recipe at once (which would create duplicate provisionals).
