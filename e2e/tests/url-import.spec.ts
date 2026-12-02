import { api } from "@/lib/routes";
import { CACHED_PARSES, CACHED_RECIPE_TITLE } from "../data/parsed-recipes";
import { TEST_USER } from "../data/users";
import { expect, test } from "../fixtures";
import { ImportPage } from "../pages/import-page";
import { findRecipeIdsBySource } from "../support/database";

// Every URL here is seeded as a finished parse, so the import is a parse-cache
// hit: the full flow runs without scraping or an AI call.
const LOCALE = "en";

// Each test imports its own seeded link, so parallel tests never see each
// other's saves. A worker runs one test at a time, so this list is per test.
const importedUrls: string[] = [];

test.describe("import from a link", () => {
  test.afterEach(async ({ request }) => {
    for (const url of importedUrls.splice(0)) {
      for (const id of await findRecipeIdsBySource(url, TEST_USER.id)) {
        await request.delete(api.recipe(id));
      }
    }
  });

  test("saves the recipe to the account and doesn't duplicate it", async ({
    page,
  }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.signedIn;
    importedUrls.push(url);
    await importPage.open(LOCALE);

    await importPage.importUrl(url);

    await expect(importPage.status("Added to your recipes.")).toBeVisible();
    await expect(page.getByText("3 pcs beets")).toBeVisible();
    await expect
      .poll(() => findRecipeIdsBySource(url, TEST_USER.id))
      .toHaveLength(1);

    await importPage.parseAnotherButton.click();
    await importPage.importUrl(url);

    await expect(importPage.status("Already in your recipes.")).toBeVisible();
    expect(await findRecipeIdsBySource(url, TEST_USER.id)).toHaveLength(1);
  });

  test("opens the imported recipe", async ({ page }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.openAfterImport;
    importedUrls.push(url);
    await importPage.open(LOCALE);
    await importPage.importUrl(url);

    await importPage.openRecipeButton.click();

    await expect(
      page.getByRole("heading", { level: 1, name: CACHED_RECIPE_TITLE }),
    ).toBeVisible();
  });

  test("shows an error and lets the user retry when the server fails", async ({
    page,
  }) => {
    const importPage = new ImportPage(page);
    await page.route(api.parseQueue, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 500, json: { error: "Internal error" } })
        : route.fallback(),
    );
    await importPage.open(LOCALE);

    await importPage.importUrl("https://recipes.e2e.test/broken");

    await expect(importPage.error).toBeVisible();
    await expect(importPage.importButton).toBeEnabled();
  });
});

test.describe("import from a link while signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("keeps the recipe on the device only", async ({ page }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.signedOut;
    await importPage.open(LOCALE);

    await importPage.importUrl(url);
    await importPage.openRecipeButton.click();

    await expect(
      page.getByRole("heading", { level: 1, name: CACHED_RECIPE_TITLE }),
    ).toBeVisible();
    expect(await findRecipeIdsBySource(url, TEST_USER.id)).toHaveLength(0);
  });
});
