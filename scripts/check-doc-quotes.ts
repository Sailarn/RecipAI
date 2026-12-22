/**
 * Checks that UI text quoted in docs/qa (test cases, plans, checklists) still
 * exists in the app's English strings (locales/en.json), so a renamed button
 * or message can't leave a test step pointing at text nobody sees.
 *
 *   bun run check:doc-quotes        (part of bun run check:ci)
 *
 * A quote counts as UI text when it starts with a capital letter. Lowercase
 * quotes ("backlog", "regression test") are prose and skipped. Quoted text
 * that is not from en.json (test data, Telegram bot replies, browser labels)
 * is listed in NOT_LOCALE_TEXT with where it comes from.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DOCS_DIR = "docs/qa";
const LOCALE_FILE = "locales/en.json";

export const NOT_LOCALE_TEXT = new Set<string>([
  // Test data, not interface strings.
  "Smoke test pancakes",
  "E2E recipe ...",
  "E2E recipe <id>",
  "Mix two cups of flour with one egg and a pinch of salt, then bake for twenty minutes.",
  // Telegram bot replies (lib/telegram), not the web app's locale file.
  "I'll let you know when it's ready.",
  "Send me a recipe URL or supported social post link and I'll parse it for you.",
  // The toast library's own label (sonner), not ours.
  "Notifications alt+T",
]);

const QUOTE_PATTERN = /"([A-Z][^"\n]{1,200})"/g;

/** Same text whatever the apostrophe or ellipsis style. */
function normalize(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/\u2026/g, "...");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
}

/** Does a locale value show `text`? A {placeholder} matches any text. */
function valueShows(value: string, text: string): boolean {
  if (value.includes(text)) return true;
  if (!value.includes("{")) return false;
  const pattern = value
    .split(/\{[^}]*\}/)
    .map(escapeRegExp)
    .join(".+");
  return new RegExp(pattern).test(text);
}

export function localeValues(messages: unknown): string[] {
  if (typeof messages === "string") return [normalize(messages)];
  if (messages && typeof messages === "object") {
    return Object.values(messages).flatMap(localeValues);
  }
  return [];
}

/** Quotes in `markdown` that no locale value contains and that are not exempt. */
export function unknownQuotes(
  markdown: string,
  values: string[],
  exempt: Set<string> = NOT_LOCALE_TEXT,
): string[] {
  const unknown: string[] = [];
  for (const match of markdown.matchAll(QUOTE_PATTERN)) {
    const quote = normalize(match[1]);
    if (exempt.has(quote)) continue;
    // "Good morning / Recipes": each side of a slash is its own string.
    const parts = quote.split(" / ");
    const found = parts.every((part) =>
      values.some((value) => valueShows(value, part)),
    );
    if (!found) unknown.push(match[1]);
  }
  return unknown;
}

function markdownFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return markdownFiles(path);
    return path.endsWith(".md") ? [path] : [];
  });
}

if (import.meta.main) {
  const values = localeValues(JSON.parse(readFileSync(LOCALE_FILE, "utf8")));
  const problems = markdownFiles(DOCS_DIR).flatMap((file) =>
    unknownQuotes(readFileSync(file, "utf8"), values).map(
      (quote) => `${file}: "${quote}" is not in ${LOCALE_FILE}`,
    ),
  );
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error(
      `\n${problems.length} quoted UI text(s) not found. Fix the doc, or add a non-UI quote to NOT_LOCALE_TEXT in scripts/check-doc-quotes.ts.`,
    );
    process.exit(1);
  }
  console.log("Doc quotes match locales/en.json.");
}
