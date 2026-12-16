# Git, scripts and tasks

How commits work, what may be committed under `scripts/`, and where tasks are tracked.

## Git

- Conventional commits, enforced by commitlint (`commitlint.config.js`) through the Husky `commit-msg` hook.
- The Husky `pre-commit` hook runs `bun run check` (Biome `--write`), re-stages the originally staged files, then runs `bun run typecheck` and `bun run test --run`. No manual re-staging needed.
- **Never commit** without explicit user instruction. Do not `git commit` autonomously - always wait for the user to say so.
- **Never push** without explicit user instruction. Do not `git push` autonomously - always wait for the user to say so.

## Scripts

The `scripts/` folder is for **reusable, tracked tooling only** (e.g. `check.sh`, wired to `bun run check:all`, and `release.sh`, wired to `bun run release:pipeline`).

- **Never commit one-off / ad-hoc scripts** - data backfills, migration patches, one-time SQL cleanups, scrapers, vocab regenerators, etc. They look like reusable tooling but aren't, and bloat the repo.
- One-time scripts go in **`scripts/local/`**, which is gitignored. They stay on disk locally but never enter git.
- Only promote a script to tracked `scripts/` if it is genuinely reusable, run repeatedly, and documented. When in doubt, it's a local script.
- This applies to **any** loose script (`.ts`, `.sql`, `.sh`, data dumps) - default to `scripts/local/`.

## Task tracking

Tasks live on a private GitHub Projects board, not in `TODO.md` (which is just a gitignored scratchpad). The flow is **Todo -> In Progress -> Done**: set a task In Progress when you start it, and Done when finished, noting the commit SHA(s) in its body. Confirm with the user before creating or closing tasks unless they've said to manage the board directly.
