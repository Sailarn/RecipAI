import {
  callDeepSeekJson,
  callGeminiJson,
  callOpenAiJson,
  INGREDIENT_MODEL_CHAIN,
} from "@/lib/ai";
import { transcribeWithGroq } from "@/lib/transcribe/groq";

// A daily check that every AI provider the app falls back on still answers
// through the app's own call code (.github/workflows/ai-route-check.yml).
// It calls the providers directly: no app server, no database, no PostHog or
// Axiom event, so it never shows up in product statistics. The prompt also
// says it is a health check, so it reads as one in a provider's own logs.

export const HEALTH_CHECK_PROMPT =
  'RecipAI automated health check, not a user request. Reply with the JSON {"ok": true} and nothing else.';

// Words of the fixture clip a working transcription must contain. The clip
// says: "Mix two cups of flour with one egg and a pinch of salt, then bake
// for twenty minutes." (macOS say, lib/ai-health/fixtures/recipe-line.mp3)
export const TRANSCRIPT_KEYWORDS = ["flour", "egg", "salt"] as const;

export type ProviderName = "gemini" | "deepseek" | "openai" | "groq";

export type ProbeResult = {
  provider: ProviderName;
  ok: boolean;
  ms: number;
  detail: string;
};

type Probe = () => Promise<string>;

function requireOkReply(reply: { ok?: unknown }): string {
  if (reply.ok !== true) {
    throw new Error(`unexpected reply ${JSON.stringify(reply)}`);
  }
  return "replied ok";
}

export function missingKeywords(transcript: string): string[] {
  const words = transcript.toLowerCase();
  return TRANSCRIPT_KEYWORDS.filter((keyword) => !words.includes(keyword));
}

export function buildProbes(audio: ArrayBuffer): Record<ProviderName, Probe> {
  const messages = [{ role: "user" as const, content: HEALTH_CHECK_PROMPT }];
  return {
    // The Lite model the ingredient chain leads with: the largest free daily
    // quota, so the check never takes a call a user's parse needed.
    gemini: async () =>
      requireOkReply(
        await callGeminiJson<{ ok?: unknown }>(
          INGREDIENT_MODEL_CHAIN[0],
          HEALTH_CHECK_PROMPT,
        ),
      ),
    deepseek: async () =>
      requireOkReply(await callDeepSeekJson<{ ok?: unknown }>(messages)),
    openai: async () =>
      requireOkReply(await callOpenAiJson<{ ok?: unknown }>(messages)),
    groq: async () => {
      const transcript = await transcribeWithGroq(audio, true);
      const missing = missingKeywords(transcript);
      if (missing.length > 0) {
        throw new Error(
          `transcript "${transcript}" lacks ${missing.join(", ")}`,
        );
      }
      return `transcript has ${TRANSCRIPT_KEYWORDS.join(", ")}`;
    },
  };
}

async function runProbe(
  provider: ProviderName,
  probe: Probe,
): Promise<ProbeResult> {
  const startedAt = Date.now();
  try {
    const detail = await probe();
    return { provider, ok: true, ms: Date.now() - startedAt, detail };
  } catch (caughtError) {
    const detail =
      caughtError instanceof Error ? caughtError.message : String(caughtError);
    return { provider, ok: false, ms: Date.now() - startedAt, detail };
  }
}

/** Runs every probe, one at a time; a failure never stops the others. */
export async function runRouteCheck(
  probes: Record<ProviderName, Probe>,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  for (const [provider, probe] of Object.entries(probes) as Array<
    [ProviderName, Probe]
  >) {
    results.push(await runProbe(provider, probe));
  }
  return results;
}

export function formatReport(results: ProbeResult[]): string {
  const rows = results.map(
    (result) =>
      `| ${result.provider} | ${result.ok ? "ok" : "FAILED"} | ${result.ms} ms | ${result.detail.replace(/\|/g, "/").slice(0, 300)} |`,
  );
  return [
    "| Provider | Result | Time | Detail |",
    "|---|---|---|---|",
    ...rows,
  ].join("\n");
}
