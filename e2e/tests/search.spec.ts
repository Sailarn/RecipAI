import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { recipeCard } from "../pages/recipe-headings";

const LOCALE = "en";

const searchBox = (page: Page) => page.getByRole("searchbox");

// A word no other test's recipe has, so parallel tests can't match it.
const uniqueWord = () => `zest${randomUUID().slice(0, 6)}`;

test.describe("recipe search", () => {
  test("finds a recipe by a word from its title, in any letter case", async ({
    page,
    recipes,
  }) => {
    const word = uniqueWord();
    const match = await recipes.create({ titlePrefix: `Soup ${word}` });
    const other = await recipes.create();
    await page.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, other.title)).toBeVisible();

    await searchBox(page).fill(word.toUpperCase());

    await expect(recipeCard(page, match.title)).toBeVisible();
    await expect(recipeCard(page, other.title)).toHaveCount(0);
  });

  test("finds a recipe by a word from its description", async ({
    page,
    recipes,
  }) => {
    const word = uniqueWord();
    const match = await recipes.create({
      description: `A quick ${word} for weekdays`,
    });
    await page.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, match.title)).toBeVisible();

    await searchBox(page).fill(word);

    await expect(recipeCard(page, match.title)).toBeVisible();
  });

  test("says so when nothing matches, and clearing it brings the recipes back", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await page.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toBeVisible();

    await searchBox(page).fill(uniqueWord());

    await expect(page.getByText("No recipes found")).toBeVisible();
    await expect(recipeCard(page, recipe.title)).toHaveCount(0);

    await searchBox(page).fill("");

    await expect(recipeCard(page, recipe.title)).toBeVisible();
    await expect(page.getByText("No recipes found")).toHaveCount(0);
  });

  test("doesn't search ingredients", async ({ page, recipes }) => {
    const word = uniqueWord();
    const recipe = await recipes.create({ ingredientNames: [word] });
    await page.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toBeVisible();

    await searchBox(page).fill(word);

    await expect(page.getByText("No recipes found")).toBeVisible();
  });
});
