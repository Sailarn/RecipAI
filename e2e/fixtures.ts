import { test as base, type TestInfo } from "@playwright/test";
import { api } from "@/lib/routes";
import { TEST_USER, type TestAccount } from "./data/users";
import { withoutBackdropBlur } from "./support/backdrop-blur";
import {
  createRecipe,
  type TestRecipe,
  type TestRecipeOptions,
} from "./support/recipe-factory";

interface RecipeFactory {
  create(options?: TestRecipeOptions): Promise<TestRecipe>;
}

// The auth server rate-limits by client IP (100 requests per 10 seconds), and
// locally every worker is 127.0.0.1, so parallel workers starved each other
// and a throttled session check made the app act signed out. Each worker of
// each project gets its own address, as real users would have.
function clientAddress(testInfo: TestInfo): string {
  const projectIndex = testInfo.config.projects.findIndex(
    (project) => project.name === testInfo.project.name,
  );
  return `10.${projectIndex + 1}.0.${testInfo.workerIndex + 1}`;
}

export interface AccountOptions {
  /** The signed-in account of the current browser project. */
  account: TestAccount;
}

// `recipes.create()` saves a recipe for the signed-in account and deletes it
// again after the test, so local runs against a long-lived database stay clean.
export const test = base.extend<AccountOptions & { recipes: RecipeFactory }>({
  account: [TEST_USER, { option: true }],
  // Depending on `recipes` makes the browser context (and its pages) close
  // before the recipes are deleted, so no page still running can write a
  // deleted recipe back (an in-flight Undo restore, a sync push).
  context: async ({ context, browserName, recipes: _ }, use) => {
    await withoutBackdropBlur(context, browserName);
    await use(context);
  },
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use, testInfo) => {
    await use({
      ...extraHTTPHeaders,
      "x-forwarded-for": clientAddress(testInfo),
    });
  },
  recipes: async ({ request }, use) => {
    const created: TestRecipe[] = [];
    await use({
      async create(options) {
        const recipe = await createRecipe(request, options);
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
