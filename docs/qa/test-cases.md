# Test Cases

The main flows as test cases. **Automated** cases name the Playwright spec in `e2e/tests/` that runs them on every push; they run in desktop Chrome and mobile Safari unless marked Chrome only. **Manual** cases are run before a release that touches the area. Cases tied to an open bug link its GitHub issue; "regression test" marks a case that guards a bug fixed earlier.

## App shell and PWA

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-01 | Open the recipe list, switch tabs with the bottom navigation | Each tab opens its screen and URL | Automated, `navigation.spec.ts` |
| TC-02 | Read the web app manifest | Name, standalone display, start URL; 192 and 512 px icons that all load | Automated, `pwa.spec.ts` |
| TC-03 | Load the app | The service worker registers and activates | Automated, `pwa.spec.ts` |
| TC-04 | Open a legacy `/ua/...` link | Permanent redirect to the same `/uk/...` page | Automated, `redirects.spec.ts` |
| TC-05 | Open `/` with a Ukrainian browser; open `/en` | Redirect straight to `/uk/recipes`; `/en` goes straight to `/en/recipes` | Automated, `redirects.spec.ts` |
| TC-06 | Install the PWA on iOS and Android, launch it from the home screen | Opens full screen on the recipe list | Manual ([script](plans/manual-phone-checks.md)) |
| TC-07 | Open a recipe, open Edit, leave with Back; again, leave with Save | Both land on the recipe; its Back then goes to the recipe list | Automated, `recipe-detail.spec.ts` |
| TC-08 | Open a link to a recipe's edit page, leave with Back; again, leave with Save | Same as TC-07: the recipe, then the list. The form loads even before the first sync | Automated, `recipe-detail.spec.ts` |
| TC-96 | Open a link to a recipe's edit page, then use the browser's back button twice | The recipe, then the recipe list: the pages beneath are rebuilt | Automated, `recipe-detail.spec.ts` |
| TC-97 | Open a link to the pantry, then use the browser's back button | The recipe list, rebuilt beneath the pantry | Automated, `navigation.spec.ts` |
| TC-98 | Open a link to the pantry, go back to the list, tap the Profile tab | Profile opens; the rebuilt list doesn't stay on screen | Automated, `navigation.spec.ts` |
| TC-09 | Open your own recipe from a link, go back, open it from the list | The browser tab shows the recipe's title both times, and the list's title in between | Automated, `recipe-detail.spec.ts` (regression test for [#6](https://github.com/Sailarn/RecipAI/issues/6)) |

## Recipes

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-10 | Open a saved recipe from the list | Title, ingredients and steps shown | Automated, `recipe-detail.spec.ts` |
| TC-11 | Edit the title and save, then reload | The new title stays after the reload and is stored in Postgres | Automated, `recipe-detail.spec.ts` |
| TC-12 | Delete, cancel in the dialog; delete again and confirm | Cancel keeps it; confirm removes it from the list and Postgres | Automated, `recipe-detail.spec.ts` |
| TC-13 | Delete, then Undo in the toast | The recipe is back on the list and in Postgres | Automated, `recipe-detail.spec.ts` |
| TC-14 | Delete a recipe opened from a direct link | Land on the recipe list | Automated, `recipe-detail.spec.ts` (regression test for [#11](https://github.com/Sailarn/RecipAI/issues/11)) |
| TC-15 | Save an edit and close the tab at once | The edit reaches the server | Automated, `recipe-detail.spec.ts` (regression test for [#12](https://github.com/Sailarn/RecipAI/issues/12)) |
| TC-16 | Delete, then tap outside the dialog and press Escape | The dialog stays open on the tap and closes on Escape; the recipe stays; focus returns to the Delete button | Automated, `recipe-detail.spec.ts` (focus: regression test for [#8](https://github.com/Sailarn/RecipAI/issues/8)) |
| TC-17 | Delete and let the Undo toast close, then reload | The recipe stays gone from the list and from Postgres | Automated, `recipe-detail.spec.ts` |
| TC-18 | Open the link of a recipe you deleted | "Recipe not found", then back to the recipe list by itself | Automated, `recipe-detail.spec.ts` (regression test for [#7](https://github.com/Sailarn/RecipAI/issues/7)) |
| TC-19 | Open the edit form of a recipe with a category, save without changing it | The category is shown as selected and is still stored in Postgres | Automated, `recipe-detail.spec.ts` |
| TC-99 | Search the recipe list for a word from a title, typed in capitals | Only matching recipes stay; letter case doesn't matter | Automated, `search.spec.ts` |
| TC-100 | Search for a word from a recipe's description | The recipe is found | Automated, `search.spec.ts` |
| TC-101 | Search for a word no recipe has, then clear the search | "No recipes found", then every recipe is back | Automated, `search.spec.ts` |
| TC-102 | Search for an ingredient's name | No match: search looks at titles and descriptions only, on the device's recipes | Automated, `search.spec.ts` (signed in; signed out runs the same filter, `hooks/use-recipe-filter.ts`) |

## Open where I left off

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-89 | Open a recipe, then relaunch the app (a new page in the same browser profile) | The recipe opens; Back lands on the recipe list | Automated, `resume.spec.ts` |
| TC-105 | Open a recipe's edit page, relaunch the app, then go back twice | The edit page opens without a server request; then the recipe, then the list | Automated, `resume.spec.ts`; the iOS back swipe is manual |
| TC-90 | Leave the app on Profile, then open a link to the pantry | The pantry opens, not Profile | Automated, `resume.spec.ts` |
| TC-91 | Turn "Open where I left off" off in Profile, then relaunch | The recipe list opens | Automated, `resume.spec.ts` |
| TC-92 | Scroll down the recipe list, close the installed app, restart the phone, open it | Same scroll position | Manual (unit-tested; not in e2e) |

## Production-sized data

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-93 | A fresh device signs in to an account with 600 recipes, every API call 800 ms slow | The newest recipe shows within 20 s | Automated, `volume.spec.ts` (`bun run e2e:volume`) |
| TC-94 | Search the 600-recipe list for a recipe near the end | It shows | Automated, `volume.spec.ts` |
| TC-95 | Edit and save a recipe with every API call 800 ms slow | The new title shows and reaches the server | Automated, `volume.spec.ts` |

## Import from a link

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-20 | Import a link while signed in | Preview, "Added to your recipes", the recipe stored once in Postgres | Automated, `url-import.spec.ts` |
| TC-21 | Import the same link again | "Already in your recipes"; still one recipe | Automated, `url-import.spec.ts` |
| TC-22 | Open the imported recipe from the result | The recipe's detail page | Automated, `url-import.spec.ts` |
| TC-23 | Import while signed out | Saved on the device only; nothing stored for the account | Automated, `url-import.spec.ts` |
| TC-24 | The server fails to queue the import | An error shows and the form stays usable | Automated, `url-import.spec.ts` |
| TC-25 | Hit the hourly import limit, signed in and signed out | A message naming the limit and when to retry; signed out, a hint that signing in raises it | Automated, `url-import.spec.ts` (server answer mocked; the server side is unit-tested) (regression test for [#13](https://github.com/Sailarn/RecipAI/issues/13)) |
| TC-26 | Import a new page with a live AI parse | Recipe parsed and saved | Manual (live AI parse; uses provider quota) |
| TC-27 | Import from a photo, pasted text, Instagram, TikTok, YouTube and X | Recipe parsed and saved | Manual ([script](plans/manual-phone-checks.md); live AI parses, plus Apify and Groq for social posts) |

## Sign-in and accounts

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-30 | Add a passkey in the profile, sign out, sign in with it | Signed back in to the same account | Automated, `passkey.spec.ts`, Chrome only |
| TC-31 | Add a passkey | The profile shows it as connected at once | Automated, `passkey.spec.ts`, Chrome only (regression test for [#14](https://github.com/Sailarn/RecipAI/issues/14)) |
| TC-104 | Disconnect a passkey in the profile (offered only when another sign-in method is linked) | "Passkey disconnected"; the row shows Connect again and the server has no passkey left | Automated, `passkey.spec.ts`, Chrome only; when it's the only method: unit-tested |
| TC-103 | On an iPhone: add a passkey with Face ID, sign out, sign in with it; cancel the prompt; disconnect it in Profile | Signed back in to the same account; a cancel, or the phone's leftover copy after disconnecting, leaves you signed out on the sign-in screen | Manual ([script](plans/manual-phone-checks.md)) |
| TC-32 | Register a passkey | Registered under the name RecipAI | Automated, `api.spec.ts` (regression test for [#15](https://github.com/Sailarn/RecipAI/issues/15)) |
| TC-33 | Sign in with Google; link Google to an existing account | Signed in; account linked | Manual ([script](plans/manual-phone-checks.md)) |
| TC-34 | Sign in with Telegram; open the Telegram Mini App | Signed in; Mini App signs in automatically | Manual |

## Sync

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-40 | Import while signed out, then sign in | The recipe moves into the account | Automated, `sync.spec.ts` |
| TC-41 | Edit on one device, open the app on another a few minutes later | The other device shows the edit | Automated, `sync.spec.ts` |
| TC-42 | Edit on one device while another re-links the same recipe's ingredients at startup | The other device shows the edit | Automated, `sync.spec.ts`, on accounts of its own; covers the fix for [#5](https://github.com/Sailarn/RecipAI/issues/5) |

## Offline

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-50 | Go offline, reload, open a saved recipe | List and recipe load from the device | Automated, `offline.spec.ts` |
| TC-51 | Go offline, open a link to a saved recipe this device never opened as a page | The recipe opens from the device; Back returns to the list | Automated, `offline.spec.ts` (regression test for [#16](https://github.com/Sailarn/RecipAI/issues/16)) |
| TC-52 | Edit a recipe offline, reconnect after the grace window | The server copy replaces the offline edit (accepted server-wins tradeoff) | Automated, `offline.spec.ts` |
| TC-53 | Go offline, open a link to a recipe not on the device | "This recipe isn't on this device" inside the app | Automated, `offline.spec.ts` |
| TC-54 | Go offline, open any other page never visited | The recipe list | Automated, `offline.spec.ts` |

## Language

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-60 | Switch the language in the profile, and back | URL and interface change between English and Ukrainian | Automated, `language.spec.ts` |
| TC-61 | Switch language, then open the site root later | Opens in the chosen language | Automated, `language.spec.ts` (regression test for [#17](https://github.com/Sailarn/RecipAI/issues/17)) |

## API

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-70 | Call session-gated routes (recipe sync, create, read, collections, pantry) without a session | 401 | Automated, `api.spec.ts` |
| TC-71 | A second user reads, edits and deletes the first user's recipe | 404 on read, edit and delete; the recipe is unchanged in Postgres | Automated, `api.spec.ts` |
| TC-72 | Create a recipe without its required fields | 400 | Automated, `api.spec.ts` (regression test for [#18](https://github.com/Sailarn/RecipAI/issues/18)) |
| TC-73 | Update a recipe that doesn't exist | 404 | Automated, `api.spec.ts` (regression test for [#19](https://github.com/Sailarn/RecipAI/issues/19)) |
| TC-74 | Open another user's private recipe; open a link to a recipe that never existed | "This recipe is private"; "Recipe not found" | Automated, `recipe-detail.spec.ts` |
| TC-75 | On a phone, tap 22 px from the center of every control on the main pages | The tap still lands on that control (or a neighbouring one packed closer than 44 px) | Automated, `touch-targets.spec.ts` (regression test for [#9](https://github.com/Sailarn/RecipAI/issues/9)) |
| TC-76 | Enrich a new ingredient through the API | The route answers 200 and the ingredient is stored as confirmed | Automated, `api.spec.ts` (with the e2e AI fake) |
| TC-77 | Signed out: open the pantry from the bottom nav, add, mark out of stock, remove, add from a recipe; then sign in | Everything works on the device; after sign-in the items stay and reach the account | Automated, `pantry.spec.ts` (guest items used to be wiped on sign-in) |
| TC-78 | Signed in: add, mark out of stock, remove, add from a recipe | Every change reaches the account | Automated, `pantry.spec.ts` |

## Notifications

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-80 | Allow push, import a link, leave the app | A push notification when the parse finishes | Manual |
| TC-81 | Send a link to the Telegram bot | The bot replies when the recipe is saved | Manual ([script](plans/manual-phone-checks.md)) |

## Production

| ID | Case | Expected | Type |
|---|---|---|---|
| TC-85 | After a deploy, ask production which build it serves | The deployed commit | Automated, `e2e/prod/signed-out.spec.ts` |
| TC-86 | Signed out on production: open recipes, pantry, profile; load the manifest, its icons and the service worker; call five gated routes | Pages load with the navigation, the worker activates, every gated route answers 401 | Automated, `e2e/prod/signed-out.spec.ts` |
| TC-87 | Signed in on production as the smoke account: check the session, a gated route, open the seeded recipe | The session is the smoke account's, the route answers 200, the recipe opens | Automated, `e2e/prod/signed-in.spec.ts` (skips without the account's secrets) |
| TC-88 | Daily: one minimal call to Gemini, DeepSeek and OpenAI; transcribe the 8 second fixture clip on Groq | Each model replies `{"ok": true}`; the transcript contains flour, egg and salt | Automated, `ai-route-check.yml` (logic unit-tested with mocks) |
