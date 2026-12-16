# Bug Reports

Defects found while building the end-to-end suite. Each report ends with the decision taken on it and its date. Severity and priority follow the scale in the [Test Plan](test-plan.md#defect-management). Priorities were moved to the three-level scale on 2026-12-16 (the old P3 became P2, the old P4 became P3).

The **Test** column names the Playwright spec that covers each bug:

- **Fixed bug:** a regression test that checks the correct behaviour, so the bug can't come back unnoticed.
- **Open bug:** a test that pins it. BUG-06 is marked `test.fail()`, so it passes while the bug exists and fails once it is fixed. BUG-12's test also checks the return to the list, which works, so it asserts today's wrong text instead and fails once the text is fixed.

Found on 2026-12-02 and 2026-12-03 (BUG-11 to BUG-15 on 2026-12-12, while the Playwright planner agent explored the delete flow; BUG-13 to BUG-15 on the phone layout) in the local e2e build: a production `next build --webpack` with `NODE_ENV=test` (Next.js 16.4.6), against throwaway Postgres and Redis, driven by Playwright. Each report's **Environment** line gives the app version and commit, the browser and viewport, and whether the user was signed in.

| ID | Title | Severity | Priority | Test |
|---|---|---|---|---|
| [BUG-01](#bug-01) | Deleting a recipe opened from a link leaves the app (fixed) | Major | P2 | `recipe-detail.spec.ts` |
| [BUG-02](#bug-02) | An edit is lost if the page closes right after Save (fixed) | Minor | P3 | `recipe-detail.spec.ts` |
| [BUG-03](#bug-03) | A rate-limited import says "Network error" (fixed) | Minor | P2 | `url-import.spec.ts` |
| [BUG-04](#bug-04) | A new passkey still shows "Connect" until a reload (fixed) | Minor | P2 | `passkey.spec.ts` |
| [BUG-05](#bug-05) | Passkeys are registered as "Better Auth" (fixed) | Minor | P2 | `api.spec.ts` |
| [BUG-06](#bug-06) | A remote edit stays hidden while the device re-normalizes the recipe | Major | P3 | `sync.spec.ts` |
| [BUG-07](#bug-07) | The offline page is never shown: `/~offline` isn't precached (fixed) | Minor | P2 | `offline.spec.ts` |
| [BUG-08](#bug-08) | The chosen language is forgotten on the next visit (fixed) | Minor | P2 | `language.spec.ts` |
| [BUG-09](#bug-09) | Creating a recipe without required fields answers 500 (fixed) | Minor | P2 | `api.spec.ts` |
| [BUG-10](#bug-10) | Updating a missing recipe answers 200 (fixed) | Trivial | P3 | `api.spec.ts` |
| [BUG-11](#bug-11) | Your own recipe opened from a link has the tab title "Recipe unavailable" | Trivial | P3 | Not automated yet |
| [BUG-12](#bug-12) | A link to a recipe you deleted says the recipe is private | Trivial | P3 | `recipe-detail.spec.ts` |
| [BUG-13](#bug-13) | Focus is lost after the delete dialog closes | Minor | P3 | Not automated yet |
| [BUG-14](#bug-14) | The Delete button is smaller than a finger | Trivial | P3 | Not automated yet |
| [BUG-15](#bug-15) | The Undo toast covers the recipe list header | Trivial | P3 | Not automated yet |

---

<a id="bug-01"></a>

## BUG-01: Deleting a recipe opened from a link leaves the app

**Severity:** Major · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `86bf7d9` · Desktop Chrome (Chromium, 1280x720) and mobile Safari (WebKit, iPhone 13, 390x664) · signed in

**Steps**

1. Open a recipe by its URL in a new tab, as a shared link or a Telegram bot deep link does: `/en/recipes/<id>`.
2. Tap the delete button and confirm.

**Expected:** the recipe list, with the Undo toast.

**Actual:** the browser goes back in history. With no earlier page in the tab it lands on `about:blank` (or the site the user came from), and the Undo toast is never seen.

**Cause:** `handleDelete` in `components/recipe-detail/index.tsx` calls `navigate.back()` without a fallback. The header's back button passes `routes.recipes.list(locale)` as the fallback; delete doesn't.

**Regression test:** `recipe-detail.spec.ts`, "returns to the list after deleting a recipe opened from a link".


**Decision:** Fix: after a delete, go back only when the previous page is in the app; otherwise open the recipe list.

---

<a id="bug-02"></a>

## BUG-02: An edit is lost if the page closes right after Save

**Severity:** Minor · **Priority:** P3 · **Status:** Fixed for a closed or reloaded page

**Environment:** v2.34.0 at `08bcce5` · Playwright, while writing `recipe-detail.spec.ts`; the browser project was not recorded · signed in

**Steps**

1. Signed in, edit a recipe's title and tap Save.
2. Reload or close the tab within a moment.
3. Check the recipe in Postgres, or open it on another device.

**Expected:** the edit reaches the server.

**Actual:** Postgres keeps the old title. The device that made the edit still shows the new one, until a reconcile more than 90 seconds after the edit replaces it with the server copy (server wins), and the edit is gone everywhere.

**Cause:** `updateRecipe` writes to IndexedDB, then `syncUpdate` sends the PATCH fire-and-forget. A reload cancels the request, and nothing records it to send again. The same mechanism makes an offline edit give way to the server copy, which is an accepted tradeoff for offline use ([Local Storage & Sync](../explanation/local-storage-and-sync.md)); here it happens online, where the user has no reason to expect it.

**Evidence:** found while writing `recipe-detail.spec.ts`: a reload straight after Save cancelled the PATCH, and Postgres kept the old title. The test now waits for the PATCH before reloading.

**Regression test:** `recipe-detail.spec.ts`, "keeps an edit when the tab is closed right after saving".

**Decision:** Fix the common case cheaply: send the save so the browser finishes it after the tab closes (`keepalive`). A queue of unsent changes stays out of scope; server wins remains the policy.

---

<a id="bug-03"></a>

## BUG-03: A rate-limited import says "Network error"

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `08bcce5` · Desktop Chrome (Chromium, 1280x720) and mobile Safari (WebKit, iPhone 13, 390x664) · signed in and signed out

**Steps**

1. Signed out, import more than 15 links within an hour (signed in, 60).
2. Import another.

**Expected:** a message that the hourly limit is reached and when it resets (the API sends `Retry-After`).

**Actual:** "Network error. Please try again." Retrying cannot help until the limit resets. Any other enqueue failure (a 500, for example) shows the same text.

**Cause:** the `catch` in `handleParse` (`lib/hooks/use-url-parse.ts`) maps everything except maintenance to `networkError`; the 429 status and its `Retry-After` are dropped at `if (!res.ok) throw new Error(...)`.

**Evidence:** reproduced against the real limit while repeated local runs exhausted it, and with a mocked 429.

**Regression test:** `url-import.spec.ts`, "names the import limit when it is reached" and, signed out, "suggests signing in for a higher limit".

**Decision:** Fix: a message per cause. The limit message names the limit and the reset time, taken from the rate-limit config and the response, not hardcoded in the text.

---

<a id="bug-04"></a>

## BUG-04: A new passkey still shows "Connect" until a reload

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `ffa6efb` · Desktop Chrome (Chromium, 1280x720) with a virtual authenticator; the passkey tests run in Chromium only · signed in

**Steps**

1. Signed in, open the profile and tap Connect next to Passkey.
2. Complete the passkey prompt.

**Expected:** the Passkey row shows Connected.

**Actual:** the row still shows Connect, although `POST /api/auth/passkey/verify-registration` answered 200 and the passkey works. After a reload it shows Connected. A user may add a second, duplicate passkey.

**Cause:** `handleAddPasskey` in `components/profile-auth/index.tsx` calls `authClient.passkey.addPasskey()` but never refreshes the linked-accounts state in `use-linked-accounts.ts`.

**Regression test:** `passkey.spec.ts`, "shows as connected right after it is added" (Chrome only).


**Decision:** Fix: refresh the linked sign-in methods after a passkey is added.

---

<a id="bug-05"></a>

## BUG-05: Passkeys are registered as "Better Auth"

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `86bf7d9` · API only, Playwright request client, no browser · signed in

**Steps:** signed in, request `GET /api/auth/passkey/generate-register-options` (the call behind Connect → Passkey).

**Expected:** relying-party name `RecipAI`.

**Actual:** `"rp": { "name": "Better Auth", ... }`. Authenticators that display the relying-party name show a passkey for "Better Auth", which looks like a different service.

**Cause:** `passkey()` in `lib/auth/auth.ts` is called without `rpName`, so the plugin default applies.

**Regression test:** `api.spec.ts`, "registers passkeys under the app's name".


**Decision:** Fix: register passkeys as `RecipAI`. Passkeys already created keep the old name.

---

<a id="bug-06"></a>

## BUG-06: A remote edit stays hidden while the device re-normalizes the recipe

**Severity:** Major · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `7d76398` · Desktop Chrome (Chromium, 1280x720) and mobile Safari (WebKit, iPhone 13, 390x664); device A is the API client, device B a second browser context · both signed in to the same account

**Steps**

1. Device B has a recipe whose ingredient links need redoing (for example one whose normalization failed before, or whose canonical ids don't line up with its ingredients).
2. Edit that recipe on device A.
3. Reopen the app on device B, and again minutes later.

**Expected:** device B shows the edit.

**Actual:** device B keeps showing its old copy, indefinitely. At startup it re-links the recipe's ingredients and re-saves it, stamping a new `updatedAt`, and sends that timestamp to the server with the new links (`PATCH` with `canonicalIngredientIds`, `unrecognizedIngredients`, `updatedAt`). The server row now holds A's content with B's timestamp. Reconcile compares only `updatedAt` (`lib/db/sync-diff.ts`), so B's stale copy and the server look identical and B never pulls A's edit, until the recipe changes again. The server also ends up with ingredient links computed from B's old ingredient list.

**Cause:** the startup re-link (`renormalizeOutdatedRecipes` → `normalizeRecipeIngredients`, `lib/parse-recipe/normalize-ingredients.ts`) treats derived data as a user edit: it bumps `updatedAt` locally and on the server.

**Pinned by:** `sync.spec.ts`, "shows an edit made elsewhere while it re-linked the recipe's ingredients". Measured: three minutes after A's edit, B still showed the old title; the server's `updated_at` was B's re-save, 148 ms after A's edit.

**Evidence:** reproduced again on 2026-12-11 at `d9f0efc`, Desktop Chrome, with a Playwright trace. The trace's network log shows the two saves of the same recipe:

| Time (UTC) | Sent by | `PATCH /api/recipes/<id>` body |
|---|---|---|
| 14:04:01.799 | Device A | `{"title": "E2E recipe f6e32420 (from phone)", "updatedAt": "2026-12-11T14:04:01.799Z"}` |
| 14:04:02.043 | Device B, on reload | `{"canonicalIngredientIds": [...], "unrecognizedIngredients": [], "updatedAt": "2026-12-11T14:04:02.043Z"}` |

B's save carries no content change, only new ingredient links, but its later `updatedAt` wins. Three simulated minutes later, device B's list still shows the old title:

![Device B's recipe list still shows "E2E recipe f6e32420" instead of "E2E recipe f6e32420 (from phone)"](img/bug-06-device-b-stale-title.jpg)

To reproduce the trace (with the e2e database running):

```bash
bunx playwright test sync.spec.ts -g "re-linked" --project=chromium --trace on
bunx playwright show-trace test-results/sync-*-chromium/trace.zip
```

**Decision:** backlog (2026-12-11). Severity stays Major: when it happens, device B shows the old copy with no end, until the recipe changes again. Priority is P3 because using the app on more than one device (phone, desktop, Telegram Mini App) is rare. First rated Minor (a 90-second delay) until the check showed the stale copy persists.

---

<a id="bug-07"></a>

## BUG-07: The offline page is never shown: `/~offline` isn't precached

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed (offline page removed)

**Environment:** v2.34.0 at `6485fe1` · Desktop Chrome (Chromium, 1280x720) and mobile Safari (WebKit, iPhone 13, 390x664), service worker installed, then offline · signed in

**Steps**

1. Open the app online, so the service worker installs.
2. Go offline.
3. Open a page this device hasn't loaded before, such as a recipe from a shared link.

**Expected:** the app's "You're offline" page, as [Local Storage & Sync](../explanation/local-storage-and-sync.md) describes.

**Actual:** the browser's own error page. Chrome reports `net::ERR_FAILED`; Safari reports Serwist's `no-response` error.

**Cause:** `next.config.ts` passes `additionalPrecacheEntries` (the public files and the app shells), which replaces @serwist/next's default precache list, and `/~offline` isn't in the replacement. The precache holds the offline page's JavaScript chunk but not its document, so the fallback in `app/sw.ts` has nothing to serve.

**Regression test:** `offline.spec.ts`, "a recipe link opens offline from the device, over the list" and "any other page this device never opened shows the recipe list". The bug was first pinned by "a page never opened before shows the offline notice"; the fix removed the offline page, so these two tests replaced it.

**Decision:** Fix differently: offline, serve the app itself for any page and show what the device has; remove the separate offline page. Offline use is low priority, so severity is lowered to Minor.

**Since the fix:** there is no offline page any more; `/~offline` was deleted. Offline, any address opens the app on the recipe list from the device's own copy. A recipe link opens that recipe over the list if it is on the device, and otherwise says "This recipe isn't on this device".

---

<a id="bug-08"></a>

## BUG-08: The chosen language is forgotten on the next visit

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `eb2a2ad` · Desktop Chrome (Chromium, 1280x720) and mobile Safari (WebKit, iPhone 13, 390x664), browser language English (en-US) · signed in

**Steps**

1. With an English browser, open the profile and switch the language to Ukrainian.
2. Later, open the site root `/` (typing the address, or a link to the home page).

**Expected:** `/uk/recipes`.

**Actual:** `/en/recipes`: the choice is lost and the browser language wins.

**Cause:** the switch is a client-side navigation, so no `NEXT_LOCALE` cookie is set. The cookie appears only after a full page load of a `/uk/` page, and then as a session cookie that ends with the browser session.

**Regression test:** `language.spec.ts`, "remembers the chosen language on the next visit".


**Decision:** Fix: store the chosen language when it is switched, for a year.

---

<a id="bug-09"></a>

## BUG-09: Creating a recipe without required fields answers 500

**Severity:** Minor · **Priority:** P2 · **Status:** Fixed

**Environment:** v2.34.0 at `e15fdda` · API only, Playwright request client, no browser · signed in

**Steps:** signed in, `POST /api/recipes` with a body missing `title` (or `id`, or with an unparseable `createdAt`/`updatedAt`).

**Expected:** 400 with a validation message.

**Actual:** 500 `Internal server error`. The NOT NULL violation reaches Sentry as a server error.

**Cause:** the route casts the body to `Recipe` without validating it (`app/api/recipes/route.ts`).

**Regression test:** `api.spec.ts`, "rejects a recipe without its required fields".


**Decision:** Fix: validate the body and answer 400 naming the missing field.

---

<a id="bug-10"></a>

## BUG-10: Updating a missing recipe answers 200

**Severity:** Trivial · **Priority:** P3 · **Status:** Fixed

**Environment:** v2.34.0 at `e15fdda` · API only, Playwright request client, no browser · signed in

**Steps:** signed in, `PATCH /api/recipes/<id that doesn't exist>` with any body. The same happens for another user's recipe id.

**Expected:** 404.

**Actual:** 200 `{"ok":true}`; nothing is changed. Owner isolation holds (the update is scoped to the caller), but a client can't tell that the write did nothing. `DELETE` behaves the same way.

**Cause:** the route doesn't check how many rows the update matched (`app/api/recipes/[id]/route.ts`).

**Regression test:** `api.spec.ts`, "answers 404 when updating a recipe that doesn't exist".


**Decision:** Fix together with BUG-09 (same route family).

<a id="bug-11"></a>

## BUG-11: Your own recipe opened from a link has the tab title "Recipe unavailable"

**Severity:** Trivial · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `0d60f36` · Desktop Chrome (Chromium, 1280x720) · signed in

**Steps:** signed in, with a saved recipe that isn't shared, type its link (`/en/recipes/<id>`) into the address bar.

**Expected:** the tab title is the recipe's title.

**Actual:** the recipe page shows the recipe normally, but the tab title is "Recipe unavailable". Opening the same recipe from the list shows "RecipAI".

**Cause:** the tab title comes from the server, which only looks up shared (public) recipes (`generateMetadata` in `app/[locale]/recipes/[id]/page.tsx`). Your own private recipe isn't found there, so the title falls back to "Recipe unavailable", while the page itself reads the recipe from the device.

**Decision:** backlog (2026-12-12). Only the tab title is wrong, and only for a typed or pasted link.

<a id="bug-12"></a>

## BUG-12: A link to a recipe you deleted says the recipe is private

**Severity:** Trivial · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `0d60f36` · Desktop Chrome (Chromium, 1280x720) · signed in

**Steps:** signed in, open one of your recipes and note its link. Delete it and let the Undo toast close. Open the noted link.

**Expected:** a message that the recipe was deleted or no longer exists.

**Actual:** "This recipe is private" with "The owner has not made this recipe public, or sharing was turned off.", a "Back to recipes" button and a countdown ("Returning automatically in 4s"); then the app returns to the recipe list. The user is the owner and deleted the recipe, so the message is wrong. The return to the list works.

**Decision:** backlog (2026-12-12). The page doesn't tell "deleted" apart from "not shared"; it needs its own text for a missing recipe.

**Pinned by:** `recipe-detail.spec.ts`, "returns to the list from the link of a deleted recipe". It asserts the "private" heading, so it fails once the text is fixed.

<a id="bug-13"></a>

## BUG-13: Focus is lost after the delete dialog closes

**Severity:** Minor · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `771ffd2` · Mobile Safari (WebKit, iPhone 15 Pro, 393x659) · signed in

**Steps:** open one of your recipes, tap Delete (the trash icon), then close the dialog with Cancel or with Escape.

**Expected:** focus goes back to the Delete button, where it was before the dialog opened.

**Actual:** focus lands on the page itself (`document.activeElement` is `<body>`) after both Cancel and Escape. A keyboard or screen reader user is sent back to the start of the page.

**Cause:** the dialog is opened from state (`DeleteRecipeDialog` in `components/delete-recipe-dialog/index.tsx`), not from an `AlertDialogTrigger`. Radix returns focus to the trigger when a dialog closes, and here there is no trigger to return to.

**Decision:** backlog (2026-12-12). Accessibility only; the delete flow itself works.

<a id="bug-14"></a>

## BUG-14: The Delete button is smaller than a finger

**Severity:** Trivial · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `771ffd2` · Mobile Safari (WebKit, iPhone 15 Pro, 393x659) · signed in

**Steps:** open one of your recipes and measure the Delete button (the trash icon) at the top right.

**Expected:** a touch target of at least 44x44 points, as Apple's Human Interface Guidelines recommend.

**Actual:** the button is 35x29. It sits right next to Edit, so a slightly off tap can open the wrong one. The "Back to recipes" button in the same header is 34 high.

**Cause:** the header buttons are sized by their padding (`py-[7px] px-[10px]` around a 13 px icon in `components/recipe-detail/recipe-header.tsx`), with no minimum size.

**Decision:** backlog (2026-12-12). The confirm dialog stops a wrong tap from deleting anything.

<a id="bug-15"></a>

## BUG-15: The Undo toast covers the recipe list header

**Severity:** Trivial · **Priority:** P3 · **Status:** Open, in the backlog

**Environment:** v2.34.0 at `771ffd2` · Mobile Safari (WebKit, iPhone 15 Pro, 393x659) · signed in

**Steps:** open one of your recipes, tap Delete, then Delete in the dialog.

**Expected:** the toast (`"<title>" deleted` with Undo) appears without hiding the page it returns to.

**Actual:** the app returns to the recipe list, and for 6 seconds the toast (y 16 to 74) covers the "Recipes" heading (y 48 to 76) and the greeting above it.

**Cause:** the toaster is placed at the top center (`position="top-center"` in `components/client-shell/index.tsx`). On a phone the top of the screen is where the page header is.

**Decision:** backlog (2026-12-12). Nothing is blocked; the header comes back when the toast closes.

---

## Observations

Not defects, but worth a decision:

- **A throttled session check looks like signing out.** better-auth allows 100 requests per 10 seconds per IP. When `get-session` gets a 429, the app treats the user as signed out and skips sync, with no message. Many users behind one address (an office, a carrier NAT) could hit it.
- **The auth rate limit keys on `X-Forwarded-For`.** On Vercel the platform sets that header, so it can't be spoofed. Behind a proxy that passes a client-supplied value through, the limit could be sidestepped; check this before hosting elsewhere.
- **The sync docs contradicted themselves** (corrected with the BUG-02 fix). [Local Storage & Sync](../explanation/local-storage-and-sync.md) said editing and deleting "works fully offline", and further down that an offline edit is overwritten on reconnect and an offline delete comes back. The second is what happens.
