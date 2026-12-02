import { test as base } from "@playwright/test";
import { api } from "@/lib/routes";
import { createRecipe, type TestRecipe } from "./support/recipe-factory";

interface RecipeFactory {
  create(titlePrefix?: string): Promise<TestRecipe>;
}

// `recipes.create()` saves a recipe for the test user and deletes it again
// after the test, so local runs against a long-lived database stay clean.
export const test = base.extend<{ recipes: RecipeFactory }>({
  recipes: async ({ request }, use) => {
    const created: TestRecipe[] = [];
    await use({
      async create(titlePrefix) {
        const recipe = await createRecipe(request, titlePrefix);
        created.push(recipe);
        return recipe;
      },
    });
    for (const recipe of created) {
      await request.delete(api.recipe(recipe.id));
    }
  },
});

export { expect } from "@playwright/test";
