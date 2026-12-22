import { describe, expect, it, vi } from "vitest";
import {
  CANARY_MIN_INGREDIENTS,
  CANARY_MIN_STEPS,
  formatCanaryReport,
  recipeShapeProblems,
  runParseCanary,
} from "@/lib/ai-health/parse-canary";
import type { ParsedRecipe } from "@/lib/db/schema";

function makeRecipe(overrides: Partial<ParsedRecipe> = {}): ParsedRecipe {
  return {
    title: "Lasagna",
    servings: 4,
    ingredients: Array.from({ length: CANARY_MIN_INGREDIENTS }, (_, index) => ({
      item: `ingredient ${index}`,
      amount: 1,
      unit: "g",
    })),
    instructions: Array.from({ length: CANARY_MIN_STEPS }, (_, index) => ({
      order: index + 1,
      instruction: `step ${index}`,
    })),
    sourceUrl: "https://example.com/lasagna",
    ...overrides,
  };
}

describe("recipeShapeProblems", () => {
  it("returns no problems for a complete recipe", () => {
    expect(recipeShapeProblems(makeRecipe())).toEqual([]);
  });

  it("flags an empty title", () => {
    expect(recipeShapeProblems(makeRecipe({ title: "  " }))).toEqual([
      "no title",
    ]);
  });

  it("flags too few ingredients and steps", () => {
    const recipe = makeRecipe({ ingredients: [], instructions: [] });

    const problems = recipeShapeProblems(recipe);

    expect(problems).toEqual([
      `0 ingredients, expected at least ${CANARY_MIN_INGREDIENTS}`,
      `0 steps, expected at least ${CANARY_MIN_STEPS}`,
    ]);
  });
});

describe("runParseCanary", () => {
  describe("when the parse succeeds", () => {
    it("passes with the recipe's counts", async () => {
      const parse = vi.fn().mockResolvedValue(makeRecipe());

      const result = await runParseCanary("https://example.com/lasagna", parse);

      expect(parse).toHaveBeenCalledWith("https://example.com/lasagna");
      expect(result.ok).toBe(true);
      expect(result.detail).toContain('"Lasagna"');
    });
  });

  describe("when the recipe is incomplete", () => {
    it("fails with the shape problems", async () => {
      const parse = vi.fn().mockResolvedValue(makeRecipe({ instructions: [] }));

      const result = await runParseCanary("https://example.com/lasagna", parse);

      expect(result.ok).toBe(false);
      expect(result.detail).toContain("0 steps");
    });
  });

  describe("when the parse throws", () => {
    it("fails with the error message", async () => {
      const parse = vi.fn().mockRejectedValue(new Error("scraper blocked"));

      const result = await runParseCanary("https://example.com/lasagna", parse);

      expect(result).toMatchObject({ ok: false, detail: "scraper blocked" });
    });
  });
});

describe("formatCanaryReport", () => {
  it("names the url, the outcome and the detail", () => {
    const report = formatCanaryReport("https://example.com/lasagna", {
      ok: false,
      ms: 1200,
      detail: "scraper blocked",
    });

    expect(report).toContain("https://example.com/lasagna");
    expect(report).toContain("FAIL");
    expect(report).toContain("scraper blocked");
  });
});
