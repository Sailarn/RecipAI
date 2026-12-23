# Architecture Decisions

Key choices made and why. Alternatives considered are noted where relevant.

---

## Next.js 16 App Router

Chosen for the file-based API routes, server components, and Vercel deployment target. The App Router's `maxDuration` per-route setting is critical for the parse route which needs up to 60 s for AI calls.

Turbopack is used for local dev (`bun run dev`). The production build uses webpack (`bun run build` runs `next build --webpack`) because `@serwist/next` does not yet support Turbopack.

---

## Dexie.js for local storage

IndexedDB via Dexie gives a typed, async API with full offline capability. Alternatives like SQLite WASM were considered but added complexity with no meaningful benefit for the data shapes here (JSON documents, not relational queries).

Dexie is the **local working store** — the recipe UI reads and writes through it exclusively, so it never waits on the network. The server-backed recipe and collection copies are read during reconciliation (initial sign-in, manual pull-to-refresh, and when the app returns to the foreground) and written opportunistically in the background. Parsing, public vocabulary, and other server-only capabilities still use their API routes directly.

---

## Supabase Postgres + Drizzle

Supabase provides a managed Postgres instance with a pooler URL for serverless (Vercel). Drizzle was chosen over Prisma for its lighter runtime and better TypeScript inference. The schema is version-controlled in `db/schema/` and migrations are generated via `drizzle-kit`.

---

## better-auth

Chosen for its first-class Drizzle adapter and support for Passkey (WebAuthn) out of the box. Supports Google OAuth, Passkey, Telegram OIDC, and Telegram Mini App sign-in. Session gating is centralized in `requireSession()`. Never inline `getSession` + null check.

---

## Multi-provider AI chain

The app tries the free Gemini models in order (each has its own free-tier bucket; see the parse pipeline page for the current chain) before falling back to DeepSeek `deepseek-v4-flash` (recipe parses only, when `DEEPSEEK_API_KEY` is set) and then OpenAI `gpt-4o-mini`. Gemini is free-tier; OpenAI is only used when `OPENAI_API_KEY` is set, keeping cost on the free tier by default.

Photo parsing uses the same chain with multimodal input (Gemini `inlineData`, OpenAI `image_url` with data URI). DeepSeek is skipped for photos because its API has no image input.

---

## Schema.org short-circuit (removed)

The web parser once extracted `@type: Recipe` JSON-LD and used it directly when present — no AI call, near-instant. **This was removed.** A site's structured data is frequently incomplete: one real recipe's JSON-LD listed 14 of the 16 ingredients shown on its page. All URL parses now go through the AI. Recipe JSON-LD remains useful as labeled reference context alongside visible page text, but it is never trusted as the final result.

---

## Structured recipe sections and multi-select modifiers

Parsed ingredients emit zero or one curated modifier key, while saved ingredients use `modifiers[]` so users can add multiple preparation states. Parsed section labels are converted at the save boundary into one recipe-level `{ id, name, order }` catalog with `sectionId` references on ingredients and steps. This makes rename stable, lets step grouping be edited without rewriting ingredient metadata, and keeps matching/search independent of display annotations.

---

## Parse queue (job-based, not synchronous)

URL and video parses are enqueued as `parse_jobs` rows in Postgres rather than handled synchronously in the API route. This allows:
- Parsing to continue if the user navigates away.
- Vercel's `maxDuration: 60` per-invocation limit to be used without blocking the UI.
- Idempotent retries (the process route skips re-parsing in-flight jobs).

Photo and pasted-text parsing are synchronous (no queue) because the input is client-provided, smaller in scope, and doesn't require scraping. The routes still record the terminal outcome in `parse_jobs` so their history can sync across devices; the row is a history record, not queued work.

---

## Custom navigation stack

A custom iOS-style page stack (`lib/navigation-stack.tsx`) is used instead of Next.js router navigation for pushed views (recipe detail, edit). Manual recipe creation, and its `/recipes/new` view, was later removed. This gives slide-in/out animations and a reliable back gesture without requiring full page remounts. `useNavigate()` from `lib/transitions.ts` is the only way to navigate; never call `router.push` directly.

---


### Rebuilt stack on a cold open

A page opened straight from a link, a Telegram deep link or "Open where I left off" used to be a single stack entry: Back was a plain page change to a fallback route, with no slide and no swipe-back. Now every stacked page declares the page beneath it in `components/client-shell/stack-routes.tsx`, and `NavigationStackProvider` rebuilds the chain whenever a page is reached without the stack (`ancestorChain` in `lib/stack-routes.ts`): an edit page opens as list, recipe, edit; the pantry as list, pantry. Only the page directly beneath the top gets a browser history entry; the next one down is written when a back lands (`writeHistory`). Newer iOS versions' back swipe jumps over history entries a script added without a tap: with the whole chain written, a swipe on a reopened edit page went past the recipe to the list's address while the stack dropped only one page, leaving the edit page on screen under the list's address with the nav bar showing (December 2026). As a second guard, a back drops every page above the address it landed on, not just one. Entries carry Next.js's own history state so Next.js doesn't re-route through the rebuilt URLs. Rebuilt pages render while the address bar shows the opened page, so code that reads the address (the offline fallback) checks `useIsRebuiltPage()` first. They mount once the browser is idle and their views are loaded on demand (`next/dynamic`, client-only), so the page the user opened doesn't wait on the list beneath it and the startup bundle stays as it was. A router navigation (a restore, `router.replace`) keeps Next.js's route outlet as the top entry and rebuilds beneath it; once that outlet has been popped off a rebuilt page, the next router navigation (a tab) brings it back as the only page. A new stacked page only needs its declaration; the chain building is generic.
## Scraping: PhantomJsCloud primary, scrape.do fallback

PhantomJsCloud renders JavaScript, making it effective for SPAs. scrape.do is a simpler HTTP scraper used as a fallback when PhantomJsCloud fails, with one retry through its residential proxy when the site blocks it. Site-specific extractors were considered but rejected in favour of the generic link-density trim (`trimChrome`) which works across sites without per-site maintenance.

---

## Redis for rate limiting and upload tokens

Upstash Redis provides the rate-limit counters (fixed-window INCR) and short-lived upload tokens for anonymous parse sessions. Rate limiting fails open — if Redis is unreachable, the request proceeds. Upload tokens expire after 30 minutes.

---

## Raspberry Pi as secondary host (abandoned)

!!! warning "Abandoned — Vercel is the only host"
    The Pi is no longer used. Production runs on Vercel only, at `https://recip-ai-wine.vercel.app`. This section is kept as history; the Pi deploy guide has been removed.

The app used to run on a Raspberry Pi 4 behind a Cloudflare Tunnel at `recipai.pp.ua` alongside the Vercel deployment. Both shared the same Postgres database. The Pi was managed with PM2. Deployment was manual via SSH. The Telegram webhook can only point to one host, the Pi or Vercel, not both simultaneously.

---

## Snapshot-based public recipe sharing

Publishing uses the dedicated `PUT /api/recipes/[id]/visibility` boundary. It upserts the signed-in owner's current local recipe snapshot and marks it public, so even a recipe whose background sync has not completed can be shared immediately. Normal create, update, and bulk-sync routes cannot change visibility; revocation goes through the same dedicated route and is synchronous.

The public page reads only rows with `is_public = true` and sanitizes the persisted ingredient, step, and section JSON before rendering. Saving someone else's recipe creates a new private local recipe with fresh ingredient/step ids rather than linking the two records. This keeps ownership, later edits, and visibility independent.

---

## Curated ingredient input (tap, don't type)

Both ingredient-entry surfaces, **Add to Pantry** and the **recipe edit form** (the parse review step it was also used in has since been removed), use a single shared fullscreen picker (`components/ingredient-picker/`) over the **confirmed vocabulary**. There is no free-text ingredient creation in the UI.

The picker (`IngredientPicker`) is a portal-mounted slide-up grouped by category, with a single mode switch:

- **Multi-select** (`commit` prop) — the pantry's thin wrapper (`components/pantry/add-pantry-picker/`) bulk-adds the selection; items already in the pantry render dimmed/disabled.
- **Single-select** (`onPick` prop) — a recipe-form row taps to replace its ingredient; ingredients already used in the recipe render with the "selected" look but stay pickable (`markedIngredientIds`).

**Why.** Leading with a browsable grid kills the keyboard-squeeze that plagued the old autocomplete-in-a-bottom-sheet, and curated-only selection dissolves three problems at once: no provisional-id fragmentation, no junk/non-food input, and consistent bilingual names.

**What it deliberately does _not_ change.** Recipe ingredients still store `item` as free text, so parsed descriptive strings ("all-purpose flour, sifted") survive untouched; the picker only sets that string. Canonical linkage is unchanged — `canonicalIngredientIds` is still computed by `normalizeRecipeIngredients` **after save** (see [Ingredient Vocabulary](ingredient-vocabulary.md)), never in the form. The form **displays** each row localized to the active locale by resolving the stored text back through the vocabulary (`components/recipe-form/localize-item.ts`), matching the cooking view, while the stored value stays as-is until re-picked. Pantry `qty`/`unit`/`cat` became [dormant columns](../reference/data-model.md#pantry) written as defaults.

---

## AI connector: better-auth `mcp` plugin as the OAuth server

Claude and ChatGPT connect to RecipAI as a remote MCP server (`/api/mcp`) that needs OAuth 2.1 with dynamic client registration. The `mcp` plugin that ships in the installed better-auth (1.6) provides registration, authorize, token and consent endpoints on top of the existing sessions, so the connector's sign-in reuses Google, passkey and Telegram unchanged. Upstream is deprecating the plugin in favour of `@better-auth/oauth-provider`. It was kept for v1 because it needs no new dependency and matches the pinned version. Migrating is a follow-up.

Three gaps in the plugin are covered locally:

- **Consent is always forced** (`forceMcpConsent`). Without `prompt=consent` the plugin grants silently, and registration is open to anyone.
- **Codes awaiting consent are refused at the token endpoint** (`rejectUnconsentedCode`). The plugin redeems them otherwise.
- **Discovery metadata is served from our own routes** (`lib/mcp/metadata.ts`). The plugin's helper needs a string `baseURL`, and ours is a dynamic allowed-hosts config.

The MCP server itself is the official SDK's Web-standard Streamable HTTP transport in stateless JSON mode, so it behaves the same on Vercel functions. Tools take no user id: the caller is always the token's user. The connector's queries live in `lib/recipes/`. The REST recipe routes were left untouched, because changing their behaviour would add Sentry noise from device sync.

## Open where I left off

iOS kills a backgrounded PWA and a restart always relaunched it on the recipe list, so the app now reopens on the last page and scroll position (`lib/hooks/use-resume-location.ts`, `lib/resume/last-location.ts`, mounted by `components/resume-location` inside the navigation stack). The page and the top page's scroll are saved to localStorage on every navigation and on `pagehide` / `visibilitychange` to hidden. A cold start is a tab whose sessionStorage has no start mark yet (a relaunched PWA, a restarted phone, a new tab); a reload in the same tab doesn't restore. Only a launch restores: the launch path (`pwa-launch.html`, the site root) lands on the recipe list, so any other landing page is a link opened from outside (a share, Telegram, a bookmark), and that link wins. A page that sits on the list (a recipe, its edit page, the pantry) opens over it straight from the stack (`restore` in `lib/navigation-stack.tsx`), without a slide and without asking the server, which made a relaunch take seconds on a phone. Any other page (Profile, parse history) goes through `router.replace`. Either way the pages beneath are there (see "Rebuilt stack on a cold open"), so Back pops to the list as it would after a tap. Profile has an "Open where I left off" switch, on by default; turning it off forgets the saved page. Device-only: nothing is synced.
