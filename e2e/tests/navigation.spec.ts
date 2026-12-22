import { expect, test } from "@playwright/test";
import { routes } from "@/lib/routes";
import { BottomNav } from "../pages/bottom-nav";

const LOCALE = "en";

test.describe("app shell @smoke", () => {
  test("the recipe list loads and the bottom navigation switches screens", async ({
    page,
  }) => {
    const nav = new BottomNav(page);

    await page.goto(routes.recipes.list(LOCALE));
    await expect(
      page.getByRole("heading", { name: "Recipes", level: 1 }),
    ).toBeVisible();

    await nav.tab("Profile").click();
    await expect(page).toHaveURL(routes.profile(LOCALE));

    await nav.tab("AI Import").click();
    await expect(page).toHaveURL(routes.recipes.parse(LOCALE));

    await nav.tab("Recipes").click();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
  });
});

test.describe("a stacked page opened from a link", () => {
  test("has the recipe list beneath it, so back returns there", async ({
    page,
  }) => {
    await page.goto(routes.pantry(LOCALE));
    // The app writes the list's history entry once it has hydrated.
    await expect
      .poll(() => page.evaluate(() => history.length))
      .toBeGreaterThan(2);

    await page.goBack();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(
      page.getByRole("heading", { name: "Recipes", level: 1 }),
    ).toBeVisible();
  });

  test("the tabs still switch screens on the rebuilt list", async ({
    page,
  }) => {
    const nav = new BottomNav(page);
    await page.goto(routes.pantry(LOCALE));
    await expect
      .poll(() => page.evaluate(() => history.length))
      .toBeGreaterThan(2);
    await page.goBack();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE));

    await nav.tab("Profile").click();

    await expect(page).toHaveURL(routes.profile(LOCALE));
    await expect(
      page.getByRole("heading", { name: "Recipes", level: 1 }),
    ).toBeHidden();
  });
});
