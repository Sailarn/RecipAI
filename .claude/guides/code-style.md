# Code style

Things to avoid in any code you write or touch.

- **No `any`.** Fix the type at the source.
- **No `!` non-null assertions.** Fix the type at the source.
- **No direct `console.*` in committed code.** Biome's `noConsole` rule blocks it (warnings = errors in CI). When you genuinely need dev logging, import `logger` from `@/lib/logger` and call `logger.debug/info/warn/error` - it prints in development and is silent in production. The rule is disabled only in `lib/logger.ts` (the wrapper itself) and `scripts/**` (CLI tooling that legitimately writes to stdout). Error *reporting* is separate: server errors go to Sentry via `ApiError.capture`/`ApiError.internal`, component errors via the re-throw pattern - the logger does not send anything to Sentry.
- **No commented-out or dead code.** Remove it - it belongs in git history.
- **No separator line comments** (long rows of box-drawing characters after `//`). Use a plain `// Section name` if grouping is needed.
- **No single-letter or abbreviated variable names.** Use descriptive names that clearly convey intent - `parsedRecipesSheetModule` not `m`, `collection` not `col`. Idiomatic exceptions: `i` in classic `for` loops, `t` for `useTranslations` (universal next-intl convention).
- **No inline styles for static values.** Use Tailwind classes. Inline `style={{}}` is only acceptable for JS-computed dynamic values that genuinely cannot be a class - e.g. `height: virtualizer.getTotalSize()`, `transform: translateY(${px}px)`, `height: 0` driven by a DOM ref. For design token references, use the named Tailwind utilities already mapped in `app/styles/shadcn.css` (`text-destructive`, `text-primary`, `bg-card`, ...) or Tailwind's arbitrary-value syntax (`text-[var(--fg-2)]`) for tokens not yet mapped.
- **Icons come from `lucide-react`.** When you need an icon, import it from `lucide-react` - do not hand-write inline `<svg>` for anything lucide provides. Pass `width`/`height` (or `size`) and color via `className`/`text-*` to match the surrounding usage. Legitimate exceptions for inline SVG: brand logos lucide doesn't carry (e.g. the Google "G"), bespoke composite glyphs whose exact look matters, and non-icon SVG (filter or gradient defs).
- **Single import per source.** Never split imports from the same module across two lines. Biome's `organizeImports` does not catch mixed `import type` / value splits:
  ```ts
  // Bad
  import type { Recipe } from "@/lib/db/schema";
  import { createRecipe } from "@/lib/db/schema";

  // Good
  import { type Recipe, createRecipe } from "@/lib/db/schema";
  ```
