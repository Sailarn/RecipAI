# Component refactor playbook (TEMPORARY)

Step-by-step order for the current cleanup pass over `components/`. Temporary: delete this file (and its line in `CLAUDE.md`) when the pass is finished.

We are going through `components/` file by file. For each file, follow this exact order:

1. **Check if it's dead first.** `grep -rn "ComponentName\|file-name" --include="*.ts" --include="*.tsx" .` (exclude its own file/tests). If nothing imports it (no static, dynamic, or string import), it's dead - propose deleting the whole folder with `git rm` instead of refactoring. Several components have already turned out to be orphans.

2. **Read the test (if any) before touching code.** It pins behavior. If you split/convert, the existing tests must pass *unchanged* - that's the proof you preserved logic. If there is **no test** and the file has real logic (state machine, event wiring, branching), write **characterization tests first** that capture current behavior, confirm they pass against the original, then refactor.

3. **The four recurring fixes:**
   - **Inline styles -> Tailwind.** Convert `style={{}}` to classes. KEEP inline only genuinely dynamic values: things computed in JS (`getBoundingClientRect` positions, `transform: translateY(${px})`), state-driven one-offs that can't be a clean conditional class, and spaced `calc()` Tailwind can't express. Static state-dependent styles (active/selected colors, disabled opacity) become **conditional classes**, not inline.
   - **Single-char / abbreviated params.** `e`->`event`, `i`->`index`, `c`->`collection`/`catOption`, `d`->`current`, `m`->`module`, `s`->`step`/`statusValue`, `v`->`vocab`, `u`->`unitOption`. In nested map callbacks, avoid shadowing an outer `entry` - use `item` etc.
   - **Hardcoded routes -> `routes.*`.** Any `"/recipes"`-style literal (in `href`, `callbackURL`, path checks) must come from `lib/routes.ts`. Watch for missing-locale bugs: `routes.recipes.list(locale)` yields `/<locale>/recipes`, a bare `"/recipes"` does not.
   - **Split when big.** See "Folder structure" in the components guide.

4. **Tokens over hardcoded colors.** See "Design tokens" in the components guide.

5. **Icons from `lucide-react`.** See the code style guide. Exceptions: brand logos, bespoke composite glyphs, non-icon SVG (filter defs).

6. **Tailwind v4 gotchas.** See the components guide.

7. **Verify before commit:** `bun run check:ci` (clean), `bun run typecheck` (clean), `bun run test` (all green). Auto-fix lint/format with `bunx biome check --write <paths>`. After heavy style rewrites, note that tests cover behavior not pixels - flag a browser check.

8. **Commit one file (or one coherent unit) at a time.** `refactor(scope): ...` for cleanups, `fix(scope): ...` when a real bug was corrected, `chore(scope): ...` for dead-code removal. Wait for explicit "commit it" unless told otherwise.
