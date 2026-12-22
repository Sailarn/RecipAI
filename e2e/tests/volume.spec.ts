import { api, routes } from "@/lib/routes";
import { signedInState, VOLUME_USER } from "../data/users";
import { volumeTitle } from "../data/volume";
import { expect, test } from "../fixtures";
import { RecipeForm } from "../pages/recipe-form";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";
import { findRecipeTitle } from "../support/database";
import { withApiLatency } from "../support/latency";

const LOCALE = "en";
// What a slow mobile connection adds to every API call.
const MOBILE_LATENCY_MS = 800;

// Runs only with the production-sized set seeded: bun run e2e:volume.
test.describe("a production-sized account", () => {
  test.skip(!process.env.E2E_VOLUME, "run with bun run e2e:volume");
  test.use({
    account: VOLUME_USER,
    storageState: signedInState(VOLUME_USER),
  });

  test("a fresh device pulls the whole list under mobile latency", async ({
    page,
  }) => {
    await withApiLatency(page, MOBILE_LATENCY_MS);

    await page.goto(routes.recipes.list(LOCALE));

    await expect(recipeCard(page, volumeTitle(0))).toBeVisible({
      timeout: 20_000,
    });
  });

  test("search finds an old recipe far down the list", async ({ page }) => {
    await page.goto(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, volumeTitle(0))).toBeVisible({
      timeout: 20_000,
    });

    await page.getByPlaceholder("Search recipes...").fill("#550");

    await expect(recipeCard(page, volumeTitle(549))).toBeVisible();
  });

  test("an edit saved under mobile latency reaches the server", async ({
    page,
    browserName,
  }) => {
    // Each browser edits its own recipe: the two projects run at once.
    const index = browserName === "webkit" ? 2 : 1;
    const recipeId = `e2e-volume-${String(index + 1).padStart(4, "0")}`;
    const newTitle = `${volumeTitle(index)} (edited)`;
    const form = new RecipeForm(page);
    await withApiLatency(page, MOBILE_LATENCY_MS);
    await page.goto(routes.recipes.detail(LOCALE, recipeId));
    await expect(recipeTitle(page, volumeTitle(index))).toBeVisible({
      timeout: 20_000,
    });

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await form.title.fill(newTitle);
    const serverWrite = page.waitForResponse(
      (response) =>
        response.url().endsWith(api.recipe(recipeId)) &&
        response.request().method() === "PATCH" &&
        response.request().postDataJSON()?.title === newTitle,
    );
    await form.save();
    await serverWrite;

    await expect(recipeTitle(page, newTitle)).toBeVisible();
    await expect.poll(() => findRecipeTitle(recipeId)).toBe(newTitle);
  });
});
