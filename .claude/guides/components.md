# Components

Where components live, which colors to use, and the Tailwind v4 traps to avoid.

## Folder structure

Every component lives in its own folder with an `index.tsx` - this applies everywhere, not just the global `components/` directory:

- Global: `components/component-name/index.tsx`
- Page-local: `app/[locale]/page-name/components/component-name/index.tsx`

No flat `.tsx` files directly inside any `components/` folder. Tests mirror the source: `component-name/__tests__/index.test.tsx`.

When a component gets big, extract sub-components into sibling files in the same folder (`component-name/sub-thing.tsx`) and shared constants/types into `constants.ts`. `index.tsx` keeps orchestration. Match an existing sibling's style.

## Design tokens over hardcoded colors

Prefer the design tokens defined in `app/styles/tokens.css`: `--action-primary` (blue), `--action-destructive` (red), `--food-accent` (amber), `--ai-accent` (violet), `--download-accent` (darker amber). For a tinted/alpha version of a token, use `color-mix(in oklch, var(--token) 13%, transparent)` - the `${color}22` hex-alpha trick does NOT work on `rgba()` or CSS-var colors. Brand colors (Google `#4285F4`, Telegram `#229ED9`) and the established glass `rgba(255,200,100,...)` aesthetic stay as arbitrary values.

## Touch targets

Every tappable control needs a hit area of at least 44x44 px (Apple HIG). When a control is drawn smaller, add the `touch-target` utility (`app/styles/base.css`) instead of growing its box: an invisible, centered `::after` takes the taps, so the layout does not move. The control needs a positioned box (add `relative` when it is static) and must not clip its own overflow (`overflow-hidden` on the control or a tight parent cuts the hit area off; round the inner corners instead). `e2e/tests/touch-targets.spec.ts` checks the main pages on mobile Safari.

## Tailwind v4 gotchas

- `border-none` sets `border-style: none` and SUPPRESSES any `border-t`/`border-b` width on that element - never combine them. For a single-side border, use `border-t-2` etc. alone; preflight's `border: 0 solid` default makes it render.
- v4 generates any integer spacing dynamically (`w-13` = 52px), and the `--spacing` base is `0.25rem`.
- `toHaveStyle` tests read inline style and CANNOT see Tailwind classes. If you convert a styled element the test asserts on, switch the test to assert a `data-active` attribute (semantic, theme-agnostic) instead of the color.
