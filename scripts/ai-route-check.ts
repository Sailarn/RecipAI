/**
 * Daily AI provider check (.github/workflows/ai-route-check.yml): one minimal
 * call to Gemini, DeepSeek and OpenAI and one short transcription on Groq,
 * through the app's own provider code. Exits 1 when any provider fails.
 *
 *   GEMINI_API_KEY=... DEEPSEEK_API_KEY=... OPENAI_API_KEY=... GROQ_API_KEY=... \
 *     bun run ai:route-check
 *
 * Makes real, billed calls (a few tokens each).
 */
import { appendFileSync, readFileSync } from "node:fs";
import {
  buildProbes,
  formatReport,
  runRouteCheck,
} from "@/lib/ai-health/route-check";

const FIXTURE = new URL(
  "../lib/ai-health/fixtures/recipe-line.mp3",
  import.meta.url,
);

async function main(): Promise<void> {
  const fileBytes = readFileSync(FIXTURE);
  const audio = fileBytes.buffer.slice(
    fileBytes.byteOffset,
    fileBytes.byteOffset + fileBytes.byteLength,
  );
  const results = await runRouteCheck(buildProbes(audio));
  const report = formatReport(results);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  }
  if (results.some((result) => !result.ok)) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
