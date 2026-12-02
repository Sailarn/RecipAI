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
