import { GoogleGenAI } from "@google/genai";
import type { RecipeExtractionResult } from "@/lib/parse-recipe/recipe-result";
import { log, trackEvent } from "@/lib/telemetry";

// Try every free Gemini model in turn; then DeepSeek for recipe (web/video)
// parses only — DeepSeek's chat API has no image input, so photo parses skip
// straight past it to OpenAI; only if ALL of those fail do we fall back to
// the paid OpenAI model — keeping cost on the free tier whenever possible.
// Every model listed has its own free-tier bucket (AI Studio "Rate limits by
// model"): the Flash models get 5 RPM / 20 RPD each and the 3.x Flash-Lite
// models 15 RPM / 500 RPD, so a longer chain multiplies the daily capacity —
// an exhausted model answers 429 in milliseconds and the next one takes over.
// gemini-3.5-flash (no Lite) has no free quota at all; keep it out.
// Recipe and photo extraction lead with the proven gemini-2.5-flash.
const EXTRACTION_MODEL_CHAIN = [
  "gemini-2.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
] as const;
// Ingredient enrichment is a small translate-and-classify task that runs once
// per new ingredient, so it leads with the 500-RPD Lite models and leaves the
// 20-RPD Flash buckets to recipe parses.
export const INGREDIENT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;
// The faster/cheaper tier — deepseek-v4-pro measured meaningfully slower in
// side-by-side model testing (scripts/local/model-eval), too slow to be
// worth it this late in an already-degraded fallback chain.
const DEEPSEEK_MODEL = "deepseek-v4-flash";
const OPENAI_MODEL = "gpt-4o-mini";
// Neither DeepSeek nor OpenAI had an explicit timeout before — a hung
// request would block a queued parse job indefinitely. 90s gives real
// headroom (observed DeepSeek chat-tier latency: well under 60s) without
// blocking a background job forever.
const HTTP_PROVIDER_TIMEOUT_MS = 90_000;
// Per Gemini model attempt. Successful calls peak just under 30s (Axiom
// `ai_call`, recipe and photo contexts), so 45s leaves headroom while a hung
// call still falls through to the next model instead of stalling the parse.
const GEMINI_TIMEOUT_MS = 45_000;

type AiContext = "recipe" | "ingredient" | "photo";

type GeminiContents =
  | string
  | Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    >;

type OpenAiContent =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
type OpenAiMessage = { role: "user"; content: string | OpenAiContent[] };

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Every prompt asks for one JSON object, but a model sometimes wraps it in a
// list ([{...}]). Any other shape is a failed attempt, so the next model runs.
function parseJsonObject<T>(text: string, provider: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${provider} returned invalid JSON`);
  }
  const reply =
    Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
  if (!isJsonObject(reply)) {
    throw new Error(`${provider} returned JSON that is not one object`);
  }
  return reply as T;
}

function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Gemini API key not configured");
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

export async function callGeminiJson<T>(
  modelName: string,
  contents: GeminiContents,
): Promise<T> {
  const response = await getGeminiClient().models.generateContent({
    model: modelName,
    contents,
    config: {
      responseMimeType: "application/json",
      httpOptions: { timeout: GEMINI_TIMEOUT_MS },
    },
  });
  // `text` is undefined when the response has no candidates — e.g. the prompt
  // was blocked — which is a failed attempt, not an empty recipe.
  if (response.text === undefined) throw new Error("Gemini returned no text");
  return parseJsonObject<T>(response.text, "Gemini");
}

async function callOpenAiCompatibleJson<T>(
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: OpenAiMessage[],
  providerLabel: string,
): Promise<T> {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages,
    }),
    signal: AbortSignal.timeout(HTTP_PROVIDER_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `${providerLabel} error: ${response.status} — ${await response.text()}`,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${providerLabel} returned no content`);
  return parseJsonObject<T>(content, providerLabel);
}

export async function callOpenAiJson<T>(messages: OpenAiMessage[]): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OpenAI API key not configured");
  return callOpenAiCompatibleJson(
    "https://api.openai.com/v1",
    apiKey,
    OPENAI_MODEL,
    messages,
    "OpenAI",
  );
}

export async function callDeepSeekJson<T>(
  messages: OpenAiMessage[],
): Promise<T> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error("DeepSeek API key not configured");
  return callOpenAiCompatibleJson(
    "https://api.deepseek.com",
    apiKey,
    DEEPSEEK_MODEL,
    messages,
    "DeepSeek",
  );
}

/**
 * Run the recipe-extraction prompt through the model chain: every free Gemini
 * model first, then DeepSeek for recipe (web/video) parses only (skipped for
 * photo — no vision support — and only when a DEEPSEEK_API_KEY is set), then
 * OpenAI as a last resort (only when an OPENAI_API_KEY is set).
 */
async function generateJson<T>(
  geminiContents: GeminiContents,
  openAiMessages: OpenAiMessage[],
  context: AiContext,
): Promise<T> {
  let lastError: unknown;
  const geminiChain =
    context === "ingredient" ? INGREDIENT_MODEL_CHAIN : EXTRACTION_MODEL_CHAIN;
  const deepSeekFallbackIndex = geminiChain.length;
  const openAiFallbackIndex = geminiChain.length + 1;

  for (const [fallbackIndex, modelName] of geminiChain.entries()) {
    const startedAt = Date.now();
    try {
      const parsed = await callGeminiJson<T>(modelName, geminiContents);
      log("info", "ai_call", {
        model: modelName,
        context,
        duration_ms: Date.now() - startedAt,
        success: true,
        fallback_index: fallbackIndex,
      });
      return parsed;
    } catch (caughtError) {
      lastError = caughtError;
      log("warn", "ai_call", {
        model: modelName,
        context,
        duration_ms: Date.now() - startedAt,
        success: false,
        fallback_index: fallbackIndex,
      });
    }
  }

  if (context === "recipe" && process.env.DEEPSEEK_API_KEY) {
    trackEvent("ai_fallback_to_deepseek", { context });
    const startedAt = Date.now();
    try {
      const parsed = await callDeepSeekJson<T>(openAiMessages);
      log("info", "ai_call", {
        model: DEEPSEEK_MODEL,
        context,
        duration_ms: Date.now() - startedAt,
        success: true,
        fallback_index: deepSeekFallbackIndex,
      });
      return parsed;
    } catch (deepSeekError) {
      lastError = deepSeekError;
      log("warn", "ai_call", {
        model: DEEPSEEK_MODEL,
        context,
        duration_ms: Date.now() - startedAt,
        success: false,
        fallback_index: deepSeekFallbackIndex,
      });
    }
  }

  if (process.env.OPENAI_API_KEY) {
    trackEvent("ai_fallback_to_openai", { context });
    const startedAt = Date.now();
    try {
      const parsed = await callOpenAiJson<T>(openAiMessages);
      log("info", "ai_call", {
        model: OPENAI_MODEL,
        context,
        duration_ms: Date.now() - startedAt,
        success: true,
        fallback_index: openAiFallbackIndex,
      });
      return parsed;
    } catch (openAiError) {
      lastError = openAiError;
      log("error", "ai_call", {
        model: OPENAI_MODEL,
        context,
        duration_ms: Date.now() - startedAt,
        success: false,
        fallback_index: openAiFallbackIndex,
      });
    }
  }

  throw lastError;
}

export type AiRecipeCaller = (
  prompt: string,
) => Promise<RecipeExtractionResult>;

export async function callAiForRecipe(
  prompt: string,
): Promise<RecipeExtractionResult> {
  return generateJson<RecipeExtractionResult>(
    prompt,
    [{ role: "user", content: prompt }],
    "recipe",
  );
}

export async function callAiForIngredient(
  prompt: string,
): Promise<Record<string, unknown>> {
  return generateJson<Record<string, unknown>>(
    prompt,
    [{ role: "user", content: prompt }],
    "ingredient",
  );
}

export async function callAiForRecipePhoto(
  imageBase64: string,
  mimeType: string,
  prompt: string,
): Promise<RecipeExtractionResult> {
  return generateJson<RecipeExtractionResult>(
    [{ inlineData: { mimeType, data: imageBase64 } }, { text: prompt }],
    [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: { url: `data:${mimeType};base64,${imageBase64}` },
          },
        ],
      },
    ],
    "photo",
  );
}
