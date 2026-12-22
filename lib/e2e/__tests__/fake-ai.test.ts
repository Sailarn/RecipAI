import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeIngredientEnrichment, isFakeAiEnabled } from "../fake-ai";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isFakeAiEnabled", () => {
  it("is on when E2E_FAKE_AI is true off Vercel", () => {
    vi.stubEnv("E2E_FAKE_AI", "true");
    vi.stubEnv("VERCEL", "");

    expect(isFakeAiEnabled()).toBe(true);
  });

  it("stays off on Vercel even with the flag set", () => {
    vi.stubEnv("E2E_FAKE_AI", "true");
    vi.stubEnv("VERCEL", "1");

    expect(isFakeAiEnabled()).toBe(false);
  });

  it("is off without the flag", () => {
    vi.stubEnv("E2E_FAKE_AI", "");
    vi.stubEnv("VERCEL", "");

    expect(isFakeAiEnabled()).toBe(false);
  });
});

describe("fakeIngredientEnrichment", () => {
  it("names the ingredient after the trimmed, lowercased text", () => {
    expect(fakeIngredientEnrichment("  Smoked Paprika ")).toEqual({
      en: "smoked paprika",
      ua: "smoked paprika",
      category: "other",
      aliasesEn: [],
      aliasesUa: [],
    });
  });
});
