# Documentation

The `docs/` site: what it covers and how to keep it accurate.

`docs/` is committed and published as a MkDocs Material site (Diataxis structure) - those pages are tracked and reviewed like code. Config lives in `mkdocs.yml`; preview with `bun run docs`.

The `.gitignore` ignores all `*.md` except a list of exceptions: `README.md`, everything under `docs/**`, this guide set (`CLAUDE.md` and `.claude/guides/*.md`) and a few tool files. Other root-level Markdown such as `TODO.md` stays local.

**Docs sync is part of "done".** If a change touches anything documented under `docs/` (API routes, data model, env vars, parse pipeline, auth/sync, gotchas, deploy, library map), update the relevant page in the same unit of work. Verify claims against the code before writing them.

| Doc | Covers |
|---|---|
| `docs/reference/api-routes.md` | Every API route - method, auth, request/response |
| `docs/reference/data-model.md` | Dexie tables + Postgres schema, entity types, migration history |
| `docs/reference/env.md` | Environment variables |
| `docs/reference/gotchas.md` | Known bugs, non-obvious behaviours, hard-won lessons |
| `docs/reference/lib-map.md` | Task-oriented: "which file do I edit to change X?" |
| `docs/explanation/parse-pipeline.md` | URL/video/photo parsing flow + AI model chain |
| `docs/explanation/auth-and-sync.md` | Auth providers, login reconciliation, diff engine |
| `docs/explanation/local-storage-and-sync.md` | Dexie and Postgres sync model |
| `docs/explanation/decisions.md` | Architecture decisions and rationale |
| `docs/how-to/run-tests.md` | Testing commands and conventions |
| `docs/how-to/add-api-route.md`, `docs/how-to/add-dexie-migration.md` | Common dev tasks |
| `docs/how-to/deploy-vercel.md` | Deployment guide (Vercel is the only host) |
| `docs/tutorial/getting-started.md` | Local setup walkthrough |
