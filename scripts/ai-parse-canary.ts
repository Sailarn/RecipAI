/**
 * Daily live parse canary (.github/workflows/ai-route-check.yml): parses one
 * known recipe page through the real scrapers and AI model chain and checks
 * the recipe's shape. Exits 1 when the parse fails or comes back incomplete.
 *
 *   GEMINI_API_KEY=... DEEPSEEK_API_KEY=... OPENAI_API_KEY=... \
 *   PHANTOMJS_API_KEY=... SCRAPE_DO_TOKEN=... bun run ai:parse-canary
 *
 * Makes real, billed calls (one scrape and one recipe extraction).
 * PARSE_CANARY_URL overrides the page.
 */
import { appendFileSync } from "node:fs";
import {
  DEFAULT_CANARY_URL,
  formatCanaryReport,
  runParseCanary,
} from "@/lib/ai-health/parse-canary";

async function main(): Promise<void> {
  const url = process.env.PARSE_CANARY_URL || DEFAULT_CANARY_URL;
  const result = await runParseCanary(url);
  const report = formatCanaryReport(url, result);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  }
  if (!result.ok) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
