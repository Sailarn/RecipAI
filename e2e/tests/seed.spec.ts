import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { recipeCard } from "../pages/recipe-headings";

const LOCALE = "en";

// Starting point for the Playwright Test Agents (planner, generator). They run
// this test, then explore or record from the page it leaves open: the signed-in
// test account on its recipe list, with one saved recipe. The recipe is
// deleted again when the test ends.
test.describe("seed", () => {
  test("signed in on the recipe list with one recipe", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();

    await page.goto(routes.recipes.list(LOCALE));

    await expect(recipeCard(page, recipe.title)).toBeVisible();
  });
});
