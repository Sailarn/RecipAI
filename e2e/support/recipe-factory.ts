import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect } from "@playwright/test";
import { buildSavedRecipeShape } from "@/lib/parse-recipe/parsed-recipe-shape";
import { api } from "@/lib/routes";

export interface TestRecipe {
  id: string;
  title: string;
}

export interface TestRecipeOptions {
  titlePrefix?: string;
  category?: string;
  description?: string;
  /** Ingredient names, 1 pc each, in place of the default flour and milk. */
  ingredientNames?: string[];
}

const DEFAULT_INGREDIENTS = [
  { item: "flour", amount: 200, unit: "g", section: null, original: null },
  { item: "milk", amount: 300, unit: "ml", section: null, original: null },
];

// Saves a recipe for the signed-in test user straight through the API, the way
// a synced device would, so UI tests start from known data without an AI parse.
// The unique title keeps parallel tests from seeing each other's recipes.
export async function createRecipe(
  request: APIRequestContext,
  {
    titlePrefix = "E2E recipe",
    category,
    description,
    ingredientNames,
  }: TestRecipeOptions = {},
): Promise<TestRecipe> {
  const id = randomUUID();
  const title = `${titlePrefix} ${id.slice(0, 8)}`;
  const now = new Date().toISOString();
  const shape = buildSavedRecipeShape({
    ingredients: ingredientNames
      ? ingredientNames.map((item) => ({
          item,
          amount: 1,
          unit: "pcs",
          section: null,
          original: null,
        }))
      : DEFAULT_INGREDIENTS,
    instructions: [
      { order: 1, instruction: "Whisk the flour and milk into a batter." },
      { order: 2, instruction: "Fry thin pancakes in a hot pan." },
    ],
  });

  const response = await request.post(api.recipes, {
    data: {
      id,
      title,
      servings: 2,
      ...(category ? { category } : {}),
      ...(description ? { description } : {}),
      ...shape,
      createdAt: now,
      updatedAt: now,
    },
  });
  expect(response.status()).toBe(200);
  return { id, title };
}
