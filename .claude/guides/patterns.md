# Patterns

How navigation works, plus the runtime and API patterns that are easy to get wrong.

## Navigation

- Always use `useNavigate()` from `lib/transitions.ts` - never call `router.push` directly.
- Never hardcode route strings - always import from `lib/routes.ts` (e.g. `routes.recipes.detail(locale, id)`).

The app keeps its own view stack (`lib/navigation-stack.tsx`) on top of Next.js routing. What each `useNavigate()` method does:

| Method | With `element` | Without `element` |
|---|---|---|
| `push(href, element?)` | Pushes a stack entry (`history.pushState`); the view slides in over the current page | `router.push(href)` |
| `back(fallback?)` | - | Stack has more than one entry: pops it (`history.back()`). Stack has one entry and `fallback` given: `router.replace(fallback)`. Otherwise: `router.back()` |
| `replace(href, element?)` | Swaps the top entry in place (`history.replaceState`), same history depth | `router.replace(href)` |
| `reset(href, element?)` | Replaces the whole stack with one entry | `router.push(href)` |

Rules that follow from this:

- **Every stacked page is declared in `components/client-shell/stack-routes.tsx`** with the page beneath it and how to build its view. When the app opens straight on a stacked page (a link, a deep link, "Open where I left off"), the stack rebuilds the pages beneath it from these declarations, so Back pops with the slide. A new stacked page needs only its declaration.

- Stack-pushed views **must** close with `navigate.back(...)`, not `navigate.replace(href)`. `replace` without an element only changes the URL; the stack overlay stays visible until the async pathname sync effect resets the stack, causing a stutter.
- **Pass a fallback to `back()` for any view that can be opened from a link** (Telegram, a share, a deep link). Opened that way the stack has a single entry, so there is no in-app page to pop to. Without a fallback `back()` calls `router.back()`, which goes to the previous browser history entry and can leave the app. With a fallback it lands on that page instead.
- Use `replace(href, element)` to swap the current view for another without adding history, e.g. a shared recipe that was just saved becomes the owned recipe's detail view, and the list below stays one `back` away.

| Page | How it opens | How it closes |
|---|---|---|
| Recipe detail | `navigate.push(routes.recipes.detail(locale, id), <RecipeDetail ... />)` | Back button and delete: `navigate.back(routes.recipes.list(locale))` |
| Recipe edit | `navigate.push(routes.recipes.edit(locale, id), <RecipeEditView ... />)` from the detail header | Back button and a successful save: `navigate.back(routes.recipes.detail(locale, id))`, so an edit page opened from a link lands on the recipe, not outside the app (`components/recipe-form/index.tsx`, `use-recipe-save.ts`). The edit page loads with `loadOwnRecipe`, which pulls the recipe from the server when the device doesn't have it yet |

## Critical patterns

- **Supabase dates are strings.** JSON from Supabase has `createdAt`/`updatedAt` as ISO strings. Always convert before writing to Dexie: `createdAt: new Date(r.createdAt)`.
- **Overflow detection.** Use `getBoundingClientRect` comparison, not `scrollHeight` - `scrollHeight` is inflated under `overflow: hidden`. See `components/recipe-form/use-scroll-overflow.ts`.
- **Nav pill spring guard.** The spring effect in `components/bottom-nav/use-bottom-nav.ts` is guarded by `if (shouldHide) return`. Do not remove it - without it the pill drifts to the wrong position while the nav is hidden.
- **`leftMv.set()` doesn't cancel animations.** Always call `animCtrl.current?.stop()` before `leftMv.set()`, otherwise a running `animate()` overrides the snap on the next frame.
- **Never swallow Promise rejections.** If you `.catch()` to set error state, always re-throw so Sentry's global `unhandledrejection` handler captures the real error. Never call `Sentry.captureException` directly in components - the re-throw pattern is the project standard:
  ```ts
  .catch((caughtError) => {
    setError(true);
    throw caughtError;
  })
  ```

## API routes

- **Auth.** Session-gated routes use `requireSession()` from `@/lib/auth/require-session` - never inline `auth.api.getSession` + `if (!session)`. It returns `{ session } | { response }` (mirroring `requireUploadAuth` in `lib/upload/upload-auth.ts`); narrow on `.response`, then use `authed.session`:
  ```ts
  const authed = await requireSession();
  if (authed.response) return authed.response;
  // authed.session is typed and non-null here
  ```
  Routes that intentionally allow anonymous access (e.g. `POST /api/parse-queue`, the public `GET /api/ingredients`) stay un-gated by design.
- **Responses use `ApiError`** from `@/lib/api-errors`. Return `ApiError.unauthorized()` / `badRequest(msg)` / `invalidBody()` / `notFound()` for client errors, and `ApiError.internal(error, req)` in catch blocks (it captures to Sentry with route context). Pass a third arg - `ApiError.internal(error, req, "Friendly message")` - to show the client a tailored message instead of leaking the raw cause. Never hand-roll `NextResponse.json({ error }, { status })` for these cases.

## Telemetry

Telemetry wiring lives in `lib/telemetry/`: `trackEvent` (PostHog, consent-gated via `isTelemetryAllowed()`), `captureError` (Sentry), `log` (logger, plus Axiom when `AXIOM_TOKEN` is set).
