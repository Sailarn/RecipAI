import { expect, test } from "@playwright/test";
import { api, routes } from "@/lib/routes";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";
import {
  SMOKE_RECIPE_TITLE,
  SMOKE_STATE,
  smokeCredentials,
} from "./smoke-account";

const LOCALE = "en";

// Read-only: the smoke account's recipe is seeded by the owner's script and
// never changed here, so a run leaves production exactly as it found it.
test.describe("production, signed in", () => {
  // The setup project writes the session before these run; without
  // credentials it is skipped, and so are these.
  test.skip(!smokeCredentials(), "SMOKE_ACCOUNT_EMAIL/PASSWORD are not set");
  test.use({ storageState: SMOKE_STATE });

  test("the session belongs to the smoke account", async ({ request }) => {
    const response = await request.get("/api/auth/get-session");

    const session = await response.json();
    expect(session?.user?.email).toBe(process.env.SMOKE_ACCOUNT_EMAIL);
  });

  test("the gated API answers", async ({ request }) => {
    const response = await request.get(api.collections);

    expect(response.status()).toBe(200);
  });

  test("the seeded recipe shows in the list and opens", async ({ page }) => {
    await page.goto(routes.recipes.list(LOCALE));

    await recipeCard(page, SMOKE_RECIPE_TITLE).click();

    await expect(recipeTitle(page, SMOKE_RECIPE_TITLE)).toBeVisible();
  });
});
