import { readFile } from "node:fs/promises";
import { api, routes } from "@/lib/routes";
import { CACHED_PARSES } from "../data/parsed-recipes";
import { signedInState } from "../data/users";
import { expect, test } from "../fixtures";
import { ImportPage } from "../pages/import-page";
import { RecipeForm } from "../pages/recipe-form";
import { recipeCard } from "../pages/recipe-headings";
import { withoutBackdropBlur } from "../support/backdrop-blur";
import { deleteRecipe, findRecipeIdsBySource, sql } from "../support/database";
import { comeBackLater } from "../support/time-shift";

const LOCALE = "en";
const THREE_MINUTES = 3 * 60 * 1000;

test.describe("sync on sign-in", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  // This context is signed out, so clean up in SQL rather than the API.
  test.afterEach(async ({ account }) => {
    const { url } = CACHED_PARSES.mergeOnSignIn;
    for (const id of await findRecipeIdsBySource(url, account.id)) {
      await deleteRecipe(id);
    }
  });

  test("moves a recipe saved while signed out into the account", async ({
    page,
    context,
    account,
  }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.mergeOnSignIn;
    await importPage.open(LOCALE);
    await importPage.importUrl(url);
    await expect(importPage.openRecipeButton).toBeVisible();
    expect(await findRecipeIdsBySource(url, account.id)).toHaveLength(0);

    // Signing in: the account's saved session cookies, which spares the
    // sign-in endpoint and its 5-a-minute limit.
    const { cookies } = JSON.parse(
      await readFile(signedInState(account), "utf8"),
    );
    await context.addCookies(cookies);
    await page.goto(routes.recipes.list(LOCALE));

    await expect
      .poll(() => findRecipeIdsBySource(url, account.id), { timeout: 15_000 })
      .toHaveLength(1);
  });
});

test.describe("sync between devices", () => {
  test("shows an edit from one device on another @smoke", async ({
    page,
    browser,
    browserName,
    recipes,
    account,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (from phone)`;
    const otherDevice = await browser.newContext({
      storageState: signedInState(account),
    });
    await withoutBackdropBlur(otherDevice, browserName);
    const otherPage = await otherDevice.newPage();
    await otherPage.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(otherPage, recipe.title)).toBeVisible();

    await page.goto(routes.recipes.list(LOCALE));
    await recipeCard(page, recipe.title).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const form = new RecipeForm(page);
    await form.title.fill(newTitle);
    const serverWrite = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.request().postDataJSON()?.title === newTitle,
    );
    await form.save();
    await serverWrite;

    // A device keeps its own copy of a recipe it changed in the last 90 s, and
    // it changes every newly pulled recipe by normalizing its ingredients. So
    // pick the other device up a few minutes later, as a person would.
    await comeBackLater(otherPage, THREE_MINUTES);
    await otherPage.reload();
    await expect(recipeCard(otherPage, newTitle)).toBeVisible();
    await otherDevice.close();
  });

  test("shows an edit made elsewhere while it re-linked the recipe's ingredients", async ({
    browser,
    browserName,
    request,
    recipes,
    account,
  }) => {
    test.fail(
      true,
      "#5 (BUG-06): the startup re-save gives the server the device's timestamp, so its stale copy looks in sync",
    );
    // A recipe whose ingredient links need redoing: the other device redoes
    // them, and re-saves, every time it starts.
    const recipe = await recipes.create();
    await sql`update recipes set canonical_ingredient_ids = '[]'::jsonb where id = ${recipe.id}`;
    const otherDevice = await browser.newContext({
      storageState: signedInState(account),
    });
    await withoutBackdropBlur(otherDevice, browserName);
    const otherPage = await otherDevice.newPage();
    await otherPage.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(otherPage, recipe.title)).toBeVisible();

    const newTitle = `${recipe.title} (from phone)`;
    await request.patch(api.recipe(recipe.id), {
      data: { title: newTitle, updatedAt: new Date().toISOString() },
    });
    const relinked = otherPage.waitForResponse(
      (response) =>
        response.url().endsWith(api.recipe(recipe.id)) &&
        response.request().method() === "PATCH",
    );
    await otherPage.reload();
    await relinked;
    const later = await otherDevice.newPage();
    await comeBackLater(later, THREE_MINUTES);
    await otherPage.close();
    await later.goto(routes.recipes.list(LOCALE));

    await expect(recipeCard(later, newTitle)).toBeVisible();
    await otherDevice.close();
  });
});
