import type { ParsedRecipe } from "@/lib/db/schema";

// Finished parses the seed stores in parse_jobs. Importing one of these URLs is
// a parse-cache hit, so the import flow runs end to end without an AI call.
// The .test domain is reserved and never resolves.
function parsedBorscht(sourceUrl: string): ParsedRecipe {
  return {
    title: "E2E cached borscht",
    description: "Seeded parse result for import tests.",
    servings: 4,
    prepTime: 20,
    cookTime: 60,
    sourceUrl,
    ingredients: [
      { item: "beets", amount: 3, unit: "pcs", section: null, original: null },
      {
        item: "potatoes",
        amount: 3,
        unit: "pcs",
        section: null,
        original: null,
      },
      {
        item: "cabbage",
        amount: 300,
        unit: "g",
        section: null,
        original: null,
      },
    ],
    instructions: [
      { order: 1, instruction: "Simmer the broth for an hour." },
      { order: 2, instruction: "Add the vegetables and cook until tender." },
    ],
  };
}

export const CACHED_PARSES = {
  signedIn: {
    jobId: "e2e-cached-parse-signed-in",
    url: "https://recipes.e2e.test/borscht",
  },
  openAfterImport: {
    jobId: "e2e-cached-parse-open",
    url: "https://recipes.e2e.test/borscht-open",
  },
  mergeOnSignIn: {
    jobId: "e2e-cached-parse-merge",
    url: "https://recipes.e2e.test/borscht-merge",
  },
  signedOut: {
    jobId: "e2e-cached-parse-signed-out",
    url: "https://recipes.e2e.test/borscht-guest",
  },
  pantryGuest: {
    jobId: "e2e-cached-parse-pantry-guest",
    url: "https://recipes.e2e.test/borscht-pantry",
  },
} as const;

export const CACHED_RECIPE_TITLE = "E2E cached borscht";

export function cachedParseResult(url: string): ParsedRecipe {
  return parsedBorscht(url);
}
