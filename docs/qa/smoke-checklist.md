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

On a phone, signed in to your own account at https://recip-ai-wine.vercel.app. About 4 minutes. Only what production adds on top of the tested code: the real database, the real domain and its service worker, real images and the real AI parse. Navigation, editing, delete and undo, language and offline run in the automated suite on the same code, so it isn't repeated here.

1. Profile shows the new version and build id (the build id is the start of the deployed commit).
2. The recipe list loads with your recipes.
3. A recipe opens with its ingredients, steps and photo.
4. Search finds a recipe by a word from its title (search has no e2e test yet).
5. Import one new recipe link: the live AI parse saves it. Then delete it. This uses AI provider quota, mostly the free tier.
6. The installed app (Home Screen icon) opens on the new version, signed in.
7. Sentry shows no new issues since the deploy.

If a step fails, open a [GitHub issue](https://github.com/Sailarn/RecipAI/issues/new?template=bug_report.md) and decide on a rollback before anything else.
