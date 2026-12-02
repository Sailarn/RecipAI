import { routes } from "@/lib/routes";
import { CACHED_PARSES } from "../data/parsed-recipes";
import { SIGNED_IN_STATE, TEST_USER } from "../data/users";
import { expect, test } from "../fixtures";
import { ImportPage } from "../pages/import-page";
import { RecipeForm } from "../pages/recipe-form";
import { deleteRecipe, findRecipeIdsBySource } from "../support/database";

const LOCALE = "en";
const MINUTES_LATER = 3 * 60 * 1000;

test.describe("sync on sign-in", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  // This context is signed out, so clean up in SQL rather than the API.
  test.afterEach(async () => {
    const { url } = CACHED_PARSES.mergeOnSignIn;
    for (const id of await findRecipeIdsBySource(url, TEST_USER.id)) {
      await deleteRecipe(id);
    }
  });

  test("moves a recipe saved while signed out into the account", async ({
    page,
  }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.mergeOnSignIn;
    await importPage.open(LOCALE);
    await importPage.importUrl(url);
    await expect(importPage.openRecipeButton).toBeVisible();
    expect(await findRecipeIdsBySource(url, TEST_USER.id)).toHaveLength(0);

    const signIn = await page.request.post("/api/auth/sign-in/email", {
      data: { email: TEST_USER.email, password: TEST_USER.password },
    });
    expect(signIn.ok()).toBe(true);
    await page.goto(routes.recipes.list(LOCALE));

    await expect
      .poll(() => findRecipeIdsBySource(url, TEST_USER.id), { timeout: 15_000 })
      .toHaveLength(1);
  });
});

test.describe("sync between devices", () => {
  test("shows an edit from one device on another", async ({
    page,
    browser,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (from phone)`;
    const otherDevice = await browser.newContext({
      storageState: SIGNED_IN_STATE,
    });
    const otherPage = await otherDevice.newPage();
    await otherPage.goto(routes.recipes.list(LOCALE));
    await expect(
      otherPage.getByRole("heading", { level: 2, name: recipe.title }),
    ).toBeVisible();

    await page.goto(routes.recipes.list(LOCALE));
    await page.getByRole("heading", { level: 2, name: recipe.title }).click();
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
    await otherPage.clock.install({ time: Date.now() + MINUTES_LATER });
    await otherPage.reload();
    await expect(
      otherPage.getByRole("heading", { level: 2, name: newTitle }),
    ).toBeVisible();
    await otherDevice.close();
  });
});
