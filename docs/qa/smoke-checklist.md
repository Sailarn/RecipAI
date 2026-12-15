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

## After a deploy: production, by hand

On a phone, signed in to your own account at https://recip-ai-wine.vercel.app. About 5 minutes. Don't import new links here: a new link runs a billed AI parse.

1. The Vercel deployment is Ready, and Profile shows the new version number.
2. The recipe list loads with your recipes, and no error screen appears.
3. A recipe opens with its ingredients and steps (and its photo, if it has one).
4. The bottom navigation opens Recipes, AI Import, Profile and the pantry.
5. Search finds a recipe by a word from its title.
6. Edit a recipe title, save and reload: the new title stays. Change it back.
7. Delete a recipe and tap Undo: it comes back.
8. Switch the language to Українська and back to English.
9. In airplane mode, a recipe you opened before still opens.
10. The installed app (Home Screen icon) opens full screen and signed in.
11. Sentry shows no new issues since the deploy.
12. If a step fails, file it in [Bug Reports](bug-reports.md) and decide on a rollback before anything else.
