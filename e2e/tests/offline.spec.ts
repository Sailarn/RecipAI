import type { Page } from "@playwright/test";
import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { RecipeForm } from "../pages/recipe-form";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";
import { findRecipeTitle } from "../support/database";
import type { TestRecipe } from "../support/recipe-factory";
import { comeBackLater } from "../support/time-shift";

const LOCALE = "en";
const THREE_MINUTES = 3 * 60 * 1000;

// Loads the list online so the service worker controls the page and the
// recipe is in IndexedDB: the state a returning user is in.
async function loadOnline(page: Page, recipe: TestRecipe): Promise<void> {
  await page.goto(routes.recipes.list(LOCALE));
  await expect(recipeCard(page, recipe.title)).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test.describe("offline", () => {
  test("saved recipes still open without a connection @smoke", async ({
    page,
    context,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await loadOnline(page, recipe);

    await context.setOffline(true);
    await page.reload();
    await recipeCard(page, recipe.title).click();

    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    await expect(page.getByText("200 g flour")).toBeVisible();
  });

  test("a recipe link opens offline from the device, over the list", async ({
    page,
    context,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await loadOnline(page, recipe);

    await context.setOffline(true);
    await page.goto(routes.recipes.detail(LOCALE, recipe.id));

    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toBeVisible();
  });

  test("a link to a recipe that isn't on the device says so", async ({
    page,
    context,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await loadOnline(page, recipe);

    await context.setOffline(true);
    await page.goto(routes.recipes.detail(LOCALE, "not-on-this-device"));

    await expect(
      recipeTitle(page, "This recipe isn't on this device"),
    ).toBeVisible();
  });

  test("any other page this device never opened shows the recipe list", async ({
    page,
    context,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await loadOnline(page, recipe);

    await context.setOffline(true);
    await page.goto(`/${LOCALE}/no-such-page`);

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toBeVisible();
  });

  // Known, accepted tradeoff (docs/explanation/local-storage-and-sync.md):
  // the server wins, so an offline edit to an existing recipe is replaced by
  // the server copy once the device is back online.
  test("an offline edit gives way to the server copy on reconnect", async ({
    page,
    context,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const offlineTitle = `${recipe.title} (offline)`;
    const form = new RecipeForm(page);
    await loadOnline(page, recipe);
    await recipeCard(page, recipe.title).click();

    await context.setOffline(true);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await form.title.fill(offlineTitle);
    await form.save();
    await expect(recipeTitle(page, offlineTitle)).toBeVisible();

    // A fresh local edit is kept for 90 s; come back after that.
    await context.setOffline(false);
    await comeBackLater(page, THREE_MINUTES);
    await page.goto(routes.recipes.list(LOCALE));

    await expect(recipeCard(page, recipe.title)).toBeVisible();
    expect(await findRecipeTitle(recipe.id)).toBe(recipe.title);
  });
});
