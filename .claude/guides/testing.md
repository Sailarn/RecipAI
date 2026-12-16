# Testing

How tests are laid out and written. Runner commands and more patterns: `docs/how-to/run-tests.md`.

- Run Vitest with `bun run test`, never `bun test` (Bun's native runner breaks Vitest globals).
- Mirror test files under `__tests__/` in the same directory as the source file.
- When mocking `useNavigate`, always include at least `{ push: vi.fn(), back: vi.fn(), replace: vi.fn() }` - omitting `replace` breaks tests for components that call `navigate.replace()`. (`useNavigate()` also returns `reset`; add it if the component under test calls it.)
- Arrange / Act / Assert with blank lines between sections - no `// Arrange` comment headers.
- `describe` per component/hook, nested `describe` per scenario group, `it` per case.
- Assert on observable outcomes - return value, mock call args, mock call counts. Not implementation details.
