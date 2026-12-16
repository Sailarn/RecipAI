import type { Page } from "@playwright/test";
import type { RateLimitQuota } from "@/lib/api-errors";
import { PARSE_RATE_LIMIT } from "@/lib/api-limits";
import { api } from "@/lib/routes";
import { CACHED_PARSES, CACHED_RECIPE_TITLE } from "../data/parsed-recipes";
import { expect, test } from "../fixtures";
import { ImportPage } from "../pages/import-page";
import { recipeTitle } from "../pages/recipe-headings";
import { findRecipeIdsBySource } from "../support/database";

// Every URL here is seeded as a finished parse, so the import is a parse-cache
// hit: the full flow runs without scraping or an AI call.
const LOCALE = "en";

// Each test imports its own seeded link, so parallel tests never see each
// other's saves. A worker runs one test at a time, so this list is per test.
const importedUrls: string[] = [];

// Some tests mock the import API with page.route, which never sees a request
// the service worker handles. Once the worker is active it handles every /api
// call, so a mock only worked when the worker happened to start late. Nothing
// here tests the service worker, so it is blocked for the whole file.
test.use({ serviceWorkers: "block" });

test.describe("import from a link", () => {
  test.afterEach(async ({ request, account }) => {
    for (const url of importedUrls.splice(0)) {
      for (const id of await findRecipeIdsBySource(url, account.id)) {
        await request.delete(api.recipe(id));
      }
    }
  });

  test("saves the recipe to the account and doesn't duplicate it @smoke", async ({
    page,
    account,
  }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.signedIn;
    importedUrls.push(url);
    await importPage.open(LOCALE);

    await importPage.importUrl(url);

    await expect(importPage.status("Added to your recipes.")).toBeVisible();
    await expect(page.getByText("3 pcs beets")).toBeVisible();
    await expect
      .poll(() => findRecipeIdsBySource(url, account.id))
      .toHaveLength(1);

    await importPage.parseAnotherButton.click();
    await importPage.importUrl(url);

    await expect(importPage.status("Already in your recipes.")).toBeVisible();
    expect(await findRecipeIdsBySource(url, account.id)).toHaveLength(1);
  });

  test("opens the imported recipe", async ({ page }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.openAfterImport;
    importedUrls.push(url);
    await importPage.open(LOCALE);
    await importPage.importUrl(url);

    await importPage.openRecipeButton.click();

    await expect(recipeTitle(page, CACHED_RECIPE_TITLE)).toBeVisible();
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

    await expect(importPage.error).toContainText("Couldn't start the import");
    await expect(importPage.importButton).toBeEnabled();
  });

  test("names the import limit when it is reached", async ({ page }) => {
    const importPage = new ImportPage(page);
    const { limit } = PARSE_RATE_LIMIT.USER;
    await refuseImports(page, PARSE_RATE_LIMIT.USER);
    await importPage.open(LOCALE);

    await importPage.importUrl("https://recipes.e2e.test/one-too-many");

    await expect(importPage.error).toContainText(
      `You've reached the limit of ${limit} imports`,
    );
    await expect(importPage.error).not.toContainText("Sign in");
  });
});

test.describe("import from a link while signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("keeps the recipe on the device only", async ({ page, account }) => {
    const importPage = new ImportPage(page);
    const { url } = CACHED_PARSES.signedOut;
    await importPage.open(LOCALE);

    await importPage.importUrl(url);
    await importPage.openRecipeButton.click();

    await expect(recipeTitle(page, CACHED_RECIPE_TITLE)).toBeVisible();
    expect(await findRecipeIdsBySource(url, account.id)).toHaveLength(0);
  });
});

test.describe("the import limit while signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("suggests signing in for a higher limit", async ({ page }) => {
    const importPage = new ImportPage(page);
    await refuseImports(page, PARSE_RATE_LIMIT.ANON);
    await importPage.open(LOCALE);

    await importPage.importUrl("https://recipes.e2e.test/one-too-many");

    await expect(importPage.error).toContainText(
      `You've reached the limit of ${PARSE_RATE_LIMIT.ANON.limit} imports`,
    );
    await expect(importPage.error).toContainText(
      `Sign in to get ${PARSE_RATE_LIMIT.USER.limit} imports`,
    );
  });
});

/** Answer the import request the way the server does once a quota is spent. */
async function refuseImports(page: Page, quota: RateLimitQuota): Promise<void> {
  await page.route(api.parseQueue, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 429,
          headers: { "Retry-After": "600" },
          json: { error: "Too many requests", ...quota },
        })
      : route.fallback(),
  );
}
