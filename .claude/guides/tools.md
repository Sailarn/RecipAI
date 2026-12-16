# Tools

MCP servers for live infrastructure, the skills to reach for, and the graphify code graph.

## MCP servers

MCP servers for inspecting live infrastructure are configured locally by each developer (they are not part of this repo). Use them instead of guessing. After adding one, restart the session and authenticate with `/mcp`.

| MCP | Use for | Notes |
|---|---|---|
| **Supabase** | Inspecting the Postgres DB (tables, rows, advisors, logs) | **Read-only.** There is a single database: treat it as production. Mutations stay reviewed dry-run scripts the user runs (prompt-injection risk). |
| **PostHog** | Product analytics - events, trends, funnels, session data | App event taxonomy: `parse_*`, `recipe_saved/viewed/deleted`, `search_performed`, `pantry_item_toggled`, `embed_*`, `$ai_*`, etc. Always `read-data-schema` before querying (events vary per team). |
| **Sentry** | Reading error/issue reports | |
| **Axiom** | App logs (the server-side `log()` sink sends to Axiom when `AXIOM_TOKEN` is set) | Query with APL. |

## Skills

| Situation | Skill to invoke |
|---|---|
| Executing a plan | `subagent-driven-development` |
| Something broken | `systematic-debugging` |
| Writing new code | `test-driven-development` |
| Finishing up | `verification-before-completion` -> `requesting-code-review` |
| UI work | `frontend-design` |
| Clean code review | `clean-functions` - function size/focus; `clean-names` - naming clarity; `clean-general` - overall hygiene |

## graphify

This project has a knowledge graph at `graphify-out/` with god nodes, community structure, and cross-file relationships.

- For codebase questions, first run `graphify query "<question>"` when `graphify-out/graph.json` exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than `GRAPH_REPORT.md` or raw grep output.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation instead of raw source browsing.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
