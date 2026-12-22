import type { EmbedPrefix, EmbedProvider } from "./types";

/**
 * The same model the `local` provider runs (Xenova/multilingual-e5-small is its
 * ONNX export), so stored vectors and the match thresholds in
 * lib/db/vocab-vector-search.ts stay valid. Pointing this at another model
 * would need every vocab row re-embedded and the thresholds re-calibrated.
 */
export const HF_EMBED_MODEL = "intfloat/multilingual-e5-small";

const HF_FEATURE_EXTRACTION_URL = `https://router.huggingface.co/hf-inference/models/${HF_EMBED_MODEL}/pipeline/feature-extraction`;
const TIMEOUT_MS = 10_000;

function l2Normalize(vector: number[]): number[] {
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((component) => component / norm);
}

function meanPool(tokenVectors: number[][]): number[] {
  const width = tokenVectors[0]?.length ?? 0;
  const sums = new Array<number>(width).fill(0);
  for (const tokenVector of tokenVectors) {
    tokenVector.forEach((component, index) => {
      sums[index] += component;
    });
  }
  return sums.map((sum) => sum / tokenVectors.length);
}

/**
 * One sentence vector per input. The API pools sentence-transformers models
 * itself and answers number[][]; a per-token answer (number[][][]) is
 * mean-pooled here, the way the local provider pools. Either way the result is
 * L2-normalized like the local provider's. Anything else is returned as is,
 * for the chain's batch check to reject.
 */
function toSentenceVectors(body: unknown): unknown {
  if (!Array.isArray(body)) return body;
  return body.map((entry) => {
    if (!Array.isArray(entry)) return entry;
    const isTokenLevel = Array.isArray(entry[0]);
    const vector = isTokenLevel
      ? meanPool(entry as number[][])
      : (entry as number[]);
    return l2Normalize(vector);
  });
}

/** Hugging Face Inference API, authenticated with an HF access token. */
export function makeHfProvider(token: string): EmbedProvider {
  return {
    name: "hf",
    async embed(texts: string[], prefix: EmbedPrefix): Promise<number[][]> {
      if (!token) throw new Error("HF_TOKEN is not set");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(HF_FEATURE_EXTRACTION_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            inputs: texts.map((text) => `${prefix}: ${text}`),
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Hugging Face returned ${response.status}`);
        }
        return toSentenceVectors(await response.json()) as number[][];
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
