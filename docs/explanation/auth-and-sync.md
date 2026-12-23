# Auth & Sync

How authentication works and how local data is reconciled with the server after sign-in.

---

## Authentication

RecipAI uses [better-auth](https://better-auth.com) with a Drizzle/Postgres adapter.

**Config:** `lib/auth/auth.ts`  
**Client:** `lib/auth/auth-client.ts`  
**API handler:** `app/api/auth/[...all]/route.ts`

### Providers

| Provider | Notes |
|---|---|
| **Google OAuth** | Requires `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`. |
| **Passkey (WebAuthn)** | Via `@better-auth/passkey`. Added and removed from Profile; Disconnect deletes every passkey on the account and is only offered when another sign-in method is linked, so it can't lock anyone out. The phone keeps its own copy until the user deletes it there. |
| **Telegram OIDC** | Via `better-auth-telegram` (`providerId "telegram-oidc"`). Web OIDC login flow; the legacy login widget is off (`loginWidget: false`). Requires bot token + OIDC credentials. |
| **Telegram Mini App** | Via `better-auth-telegram` `miniApp` (`providerId "telegram"`). Silent `initData` sign-in inside the Telegram WebView. New users are created with a placeholder email (`miniApp.mapMiniAppDataToUser` → `lib/auth/telegram-user.ts`) since `user.email` is NOT NULL — see [Telegram Mini App](telegram-mini-app.md) and [gotchas](../reference/gotchas.md). |
| **Email + password** | Only for the AI-connector directory reviewers' account. Sign-up is disabled (`disableSignUp: true`) and no app screen offers email sign-in. |

Account linking is enabled with `allowDifferentEmails: true` — a user can link multiple providers to one account.

**Unified Telegram identity.** OIDC (`telegram-oidc`) and Mini App (`telegram`) sign-ins resolve to one user: the Mini App path looks up an existing user by `user.telegramId`, and `oidc.mapOIDCProfileToUser` stamps `telegramId = claims.id` (the id_token's real numeric Telegram id — **not** the opaque `sub`) onto OIDC users. The bot webhook (`/api/telegram-bot`) matches both providers.

### Session gating in API routes

Use `requireSession()` from `lib/auth/require-session.ts`:

```ts
const authed = await requireSession();
if (authed.response) return authed.response; // 401
// authed.session is typed and non-null here
```

Never inline `auth.api.getSession` + a manual null check. Routes that intentionally allow anonymous access (e.g. `GET /api/ingredients`, `GET /api/parse-queue/[id]`) skip `requireSession` by design.

### Session state flag

`lib/auth/session-state.ts` exports `isSignedIn()` — a module-level boolean updated by `useSyncOnLogin` whenever the session changes. This lets `syncFetch` skip fire-and-forget calls when the user is not signed in, avoiding 401 noise from local-only writes. The flag is false until the first session check answers, so a write made before that is kept on the device and never sent. That is why `useSyncOnLogin` starts the startup migrations (`runStartupMigrations`) only once the check has answered: a recipe they re-linked before it stayed device-only, and the server copy was re-linked again on every start. For the same reason, the import-limit message decides whether to suggest signing in from the quota in the server's 429 as well, not from `isSignedIn()` alone.

### PWA Google sign-in & linking (external browser)

An installed PWA's in-app browser has none of the user's saved Google accounts, so signing in or linking Google *inside* the PWA shows an empty account picker. Both flows route the user out to their **real** browser and reconcile through the shared Postgres DB. The app origin **must differ** from `NEXT_PUBLIC_EXTERNAL_AUTH_URL` (the external-auth origin) — see [gotchas](../reference/gotchas.md).

**Files:** `components/login-view` (sign-in) · `components/profile-auth` (linking) · `lib/auth/external-auth-flow.ts` (device protocol + session exchange) · `lib/auth/external-browser.ts` (open / copy / share / full-reload helpers) · `lib/auth/pending-device-auth.ts` (reload survival) · `lib/auth/external-link-plugin.ts` + `external-link-client.ts` (handoff endpoints) · `app/external-auth/*` (pages opened in the real browser).

**Sign-in — device authorization grant**

1. PWA calls `/device/code` → `device_code` + `user_code`, saved to `localStorage` so it survives the iOS PWA reload-on-foreground.
2. User opens the verification URL in their real browser (**Share** on iOS — `window.open` can't escape the in-app browser), signs in with Google, and approves (`/device/approve` sets `status = approved` + `user_id`).
3. PWA polls `/device/token`. On approval better-auth deletes the row and returns the session token as `access_token` — **but sets no cookie** (bearer grant).
4. PWA exchanges that token for a real cookie via `POST /external-link/device-session` (`establishDeviceSession`), then does a **full-page reload** to recipes (`completeDeviceSignIn`) so the app re-reads the fresh cookie. A soft client-side nav would keep the stale signed-out state and land on the login card.

**Linking — one-time handoff token**

1. Signed-in PWA calls `POST /external-link/generate` → a hashed one-time token (stored in `verification`, tied to the current user).
2. User opens the link page in their real browser; it redeems the token (`/external-link/redeem` → temporary session cookie on the external origin), runs `linkSocial({ provider: "google" })`, then `/external-link/cleanup` deletes the temp session.
3. PWA polls `listAccounts()` until Google appears.

`linkSocial` can only attach an **unowned** provider. If the user already signed in with that provider as a separate standalone account, linking fails — see the duplicate-account note in [gotchas](../reference/gotchas.md).

---

## Reconciliation (`hooks/use-sync-on-login.ts`)

`useSyncOnLogin` is mounted **once, for the app's lifetime**, by `SyncProvider`
(`lib/sync-context.tsx`) in `ClientShell` — as a sibling of `PageStack`, not inside any single
page's subtree. This matters: mounting it from a page component (as it used to be, directly in
`RecipesPage`) would re-run the whole reconciliation — and the one-time migrations below it —
every time that page remounts (e.g. leaving and returning to the Recipes tab). Pages that need a
manual trigger (pull-to-refresh) call `useTriggerSync()` from the same file, which reads
`triggerSync` off context rather than re-invoking the hook.

`sync()` itself is single-flight: a call that arrives while one is already running (the initial
mount, a focus re-pull, and a manual `triggerSync()` can all race) returns the existing in-flight
promise instead of starting an overlapping second run — covering all five branches below, not just
the recipes/collections diff.

When a session appears, and again on the foreground/manual triggers described above, `useSyncOnLogin` runs a full reconciliation:

```mermaid
graph TD
    A[Sync triggered with session] --> B[syncIngredients]
    A --> C[syncPantry]
    A --> D[syncParseHistory]
    A --> E[Fetch server recipes + collections]

    B --> B1[Pull confirmed vocab since watermark]
    B --> B2[Re-enrich stuck provisionals]

    C --> C0[Upload never-synced device rows the server lacks]
    C0 --> C1[Replace local pantry with server copy]

    D --> D1[Claim anonymous jobs]
    D --> D2[Pull latest 100 server jobs into Dexie]

    E --> F[planReconcile - recipes]
    E --> G[planReconcile - collections]
    F --> H[Apply server copies / delete orphans / push new]
    G --> H
    H --> K[Done - silent, server wins]
```

### What each sync does

**Ingredients** — pulls `confirmed` vocabulary entries updated since the stored watermark (`localStorage.ingredientsSyncedAt`). Also re-triggers enrichment for any `provisional` entries stuck for more than 5 minutes with fewer than 3 retries.

**Pantry** - the server is authoritative, with one exception. Rows this device added and never synced (no `syncedAt`: added while signed out, or an add that failed offline) that the server has neither by id nor by ingredient are uploaded first. Then the local pantry is replaced with the server copy plus those uploads, every row stamped with `syncedAt`. A row that synced before and is gone from the server was removed on another device and is dropped. An upload that fails stays on the device unsynced and is retried on the next sync. Before this, a guest's pantry was wiped on sign-in. Rows stored before `syncedAt` existed count as never synced, so the first sync after the update uploads them once.

**Parse history** — first claims any anonymous parse jobs into the user's account, then pulls the latest 100 server-side jobs and merges them into Dexie `parseHistory`.

**Recipes + collections** — fetches both sides and reconciles them **silently, server-wins**, via `planReconcile` (`lib/db/reconcile-plan.ts`). No review screen, no toast. See the [reconciliation table in local-storage-and-sync](local-storage-and-sync.md#read-path-reconciliation-server-wins).

---

## Reconciliation engine (`lib/db/reconcile-plan.ts`)

**Ingredient re-links keep `updatedAt`.** `computeDiff` treats two copies with the same `updatedAt` as identical. A device re-links a recipe's ingredients on its own (startup migrations, after a pull, an ingredient merge in `enrichIngredient`). That used to stamp the device's time on its copy and, through the PATCH, on the server row. If the recipe had been edited elsewhere meanwhile, the device's stale copy and the edited server row then carried the same time, so the device kept its stale copy for good (Issue #5). Re-links now write only `canonicalIngredientIds` and `unrecognizedIngredients`, with no new `updatedAt` on the device, and the PATCH route keeps the row's `updatedAt` for a body of only those fields. The edit's newer time then wins on the next sync. The links are worked out from the recipe, so a device whose re-link PATCH is lost loses nothing: it, or another device, works them out again.

`planReconcile` is built on `computeDiff` (`lib/db/sync-diff.ts`, which still returns the `serverOnly` / `localOnly` / `conflicted` / `identical` buckets) and turns those buckets into three concrete actions, keyed on the per-item **`syncedAt` marker**:

```ts
planReconcile<T extends { id: string; updatedAt: Date; syncedAt?: Date | null }>(
  local: T[],
  server: T[],
  options: { now: number; graceWindowMs: number },
): { applyFromServer: T[]; pushToServer: T[]; deleteLocalIds: string[] }
```

| Action | When |
|---|---|
| `applyFromServer` | Server-only; server+device differing (server wins); identical-but-unmarked (to backfill the marker) — minus anything edited locally within the grace window |
| `pushToServer` | Device-only with **no** `syncedAt` → a genuinely new local item (uploaded insert-only) |
| `deleteLocalIds` | Device-only **with** `syncedAt` → the server deleted a previously-synced item |

`syncedAt` is a device-local marker set whenever an item round-trips the server; it is **never** written to Postgres (stripped by the recipe/collection write-field whitelist). It is what tells a brand-new local recipe apart from one the server deleted — the whole reason server-wins doesn't resurrect deleted recipes.

Conflict resolution strategy: **server wins, applied automatically.** There is no review page; preserving offline edits + a review/merge decision for the genuine both-changed case is deferred future work.

---

## Fire-and-forget sync on writes (`lib/db/supabase-sync.ts`)

Every local recipe write calls `syncCreate`, `syncUpdate`, or `syncDelete` via `syncFetch`. These are non-blocking — they fire and the UI doesn't wait.

Because nothing waits, two writes to the same row could reach the server out of order. An edit right after a create was dropped on a row that didn't exist yet. A delete overtaken by its create let the row come back. Two quick pantry toggles could land reversed. `createSyncQueue()` (`lib/db/sync-queue.ts`) sends each id's requests one after another in call order, while different ids still go out in parallel. Recipes (`supabase-sync.ts`), collections (`supabase-sync-collections.ts`) and pantry items (`pantry.ts`) each keep one queue.

`syncFetch` (`lib/sync-fetch.ts`) gates the call on `isSignedIn()`. If the user is not signed in, the call is skipped entirely. Writes are sent with `keepalive` where the body fits, so they finish even if the page closes right after a save. Network errors are silently swallowed (expected when offline). Maintenance 503s, transient upstream blips (502/503/504: deploys, cold starts) and 404s (the record is already gone on the server) are swallowed too; only other non-ok HTTP statuses are captured by Sentry, since those indicate a real server or payload bug.

---

## Upload tokens

Image uploads during an anonymous parse session use a short-lived upload token (minted by `POST /api/parse-queue`, stored in Redis for 30 minutes). This lets the parse flow upload images without a session. Once signed in, the recipe and its images are already saved — no re-upload needed.
