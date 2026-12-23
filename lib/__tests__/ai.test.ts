import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateContent = vi.hoisted(() => vi.fn());

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mockGenerateContent };
  },
}));

import { log, trackEvent } from "@/lib/telemetry";
import {
  callAiForIngredient,
  callAiForRecipe,
  callAiForRecipePhoto,
} from "../ai";

const mockRecipe = {
  title: "Pasta",
  servings: 2,
  ingredients: ["pasta", "sauce"],
  instructions: [{ step: "Boil water" }],
};

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  // .env.local's real DEEPSEEK_API_KEY/OPENAI_API_KEY leak into process.env
  // via Vite's automatic env loading — clear both explicitly so every test
  // starts from a known "no fallback keys set" baseline.
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
});

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
  vi.unstubAllGlobals();
});

describe("callAiForRecipe", () => {
  it("throws when GEMINI_API_KEY is not set", async () => {
    delete process.env.GEMINI_API_KEY;

    await expect(callAiForRecipe("parse this recipe")).rejects.toThrow(
      "Gemini API key not configured",
    );
  });

  it("returns parsed recipe on success", async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(mockRecipe) });

    const result = await callAiForRecipe("parse this recipe");

    expect(result).toEqual(mockRecipe);
  });

  it("passes the prompt to generateContent", async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(mockRecipe) });

    await callAiForRecipe("my prompt text");

    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-2.5-flash",
        contents: "my prompt text",
      }),
    );
  });

  it("asks for JSON with a per-attempt timeout", async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(mockRecipe) });

    await callAiForRecipe("my prompt text");

    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        config: {
          responseMimeType: "application/json",
          httpOptions: { timeout: 45_000 },
        },
      }),
    );
  });

  it("moves to the next model when a response has no text", async () => {
    mockGenerateContent
      .mockResolvedValueOnce({ text: undefined })
      .mockResolvedValueOnce({ text: JSON.stringify(mockRecipe) });

    const result = await callAiForRecipe("parse this");

    expect(result).toEqual(mockRecipe);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it("unwraps a recipe the model returned inside a list", async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify([mockRecipe]),
    });

    const result = await callAiForRecipe("parse this");

    expect(result).toEqual(mockRecipe);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an empty list", []],
    ["a list of several recipes", [mockRecipe, mockRecipe]],
    ["a list holding no object", ["Pasta"]],
    ["null", null],
  ])("moves to the next model when a reply is %s", async (_name, reply) => {
    mockGenerateContent
      .mockResolvedValueOnce({ text: JSON.stringify(reply) })
      .mockResolvedValueOnce({ text: JSON.stringify(mockRecipe) });

    const result = await callAiForRecipe("parse this");

    expect(result).toEqual(mockRecipe);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it("throws when Gemini returns invalid JSON", async () => {
    mockGenerateContent.mockResolvedValue({ text: "not valid json {{" });

    await expect(callAiForRecipe("parse this")).rejects.toThrow(
      "Gemini returned invalid JSON",
    );
  });
});

describe("DeepSeek fallback", () => {
  it("falls back to DeepSeek after every Gemini model fails (recipe context)", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    process.env.DEEPSEEK_API_KEY = "deepseek-key";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callAiForRecipe("parse this recipe");

    expect(result).toEqual(mockRecipe);
    expect(mockGenerateContent).toHaveBeenCalledTimes(7);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.deepseek.com/chat/completions",
      expect.anything(),
    );
  });

  it("does not call DeepSeek when no key is set", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(callAiForRecipe("parse this")).rejects.toThrow("429");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips DeepSeek entirely for photo parses and goes straight to OpenAI", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    process.env.DEEPSEEK_API_KEY = "deepseek-key";
    process.env.OPENAI_API_KEY = "openai-key";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callAiForRecipePhoto(
      "base64data",
      "image/jpeg",
      "prompt",
    );

    expect(result).toEqual(mockRecipe);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.openai.com/v1/chat/completions",
      expect.anything(),
    );
  });

  it("falls through to OpenAI when DeepSeek also fails", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    process.env.DEEPSEEK_API_KEY = "deepseek-key";
    process.env.OPENAI_API_KEY = "openai-key";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve("down"),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
          }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callAiForRecipe("parse this recipe");

    expect(result).toEqual(mockRecipe);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fires ai_fallback_to_deepseek event when falling back", async () => {
    mockGenerateContent.mockRejectedValue(new Error("all gemini down"));
    process.env.DEEPSEEK_API_KEY = "deepseek-key";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await callAiForRecipe("parse this");

    expect(trackEvent).toHaveBeenCalledWith("ai_fallback_to_deepseek", {
      context: "recipe",
    });
  });
});

describe("OpenAI fallback", () => {
  it("falls back to OpenAI after every Gemini model fails", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    process.env.OPENAI_API_KEY = "openai-key";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callAiForRecipe("parse this recipe");

    expect(result).toEqual(mockRecipe);
    expect(mockGenerateContent).toHaveBeenCalledTimes(7);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not call OpenAI when no key is set", async () => {
    mockGenerateContent.mockRejectedValue(new Error("429 Too Many Requests"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(callAiForRecipe("parse this")).rejects.toThrow("429");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AI call logging", () => {
  it("logs info ai_call on Gemini success", async () => {
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify(mockRecipe) });

    await callAiForRecipe("parse this recipe");

    expect(log).toHaveBeenCalledWith(
      "info",
      "ai_call",
      expect.objectContaining({
        model: "gemini-2.5-flash",
        success: true,
        context: "recipe",
      }),
    );
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("logs warn ai_call on Gemini failure then info on success", async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error("model overloaded"))
      .mockResolvedValue({ text: JSON.stringify(mockRecipe) });

    await callAiForRecipe("parse this");

    expect(log).toHaveBeenCalledWith(
      "warn",
      "ai_call",
      expect.objectContaining({ model: "gemini-2.5-flash", success: false }),
    );
    expect(log).toHaveBeenCalledWith(
      "info",
      "ai_call",
      expect.objectContaining({
        model: "gemini-3-flash-preview",
        success: true,
      }),
    );
  });

  it("leads ingredient enrichment with a high-quota Lite model", async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ en: "salt" }),
    });

    await callAiForIngredient("enrich salt");

    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-3.5-flash-lite" }),
    );
    expect(log).toHaveBeenCalledWith(
      "info",
      "ai_call",
      expect.objectContaining({ context: "ingredient", fallback_index: 0 }),
    );
  });

  it("fires ai_fallback_to_openai event when falling back", async () => {
    mockGenerateContent.mockRejectedValue(new Error("all gemini down"));
    process.env.OPENAI_API_KEY = "openai-key";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: JSON.stringify(mockRecipe) } }],
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await callAiForRecipe("parse this");

    expect(trackEvent).toHaveBeenCalledWith("ai_fallback_to_openai", {
      context: "recipe",
    });
  });
});
