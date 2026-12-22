import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";

const LOCALE = "en";

// A new page in the same browser context is a cold start: localStorage (the
// saved location) carries over, sessionStorage (the "this tab already
// started" mark) does not, just like a relaunched PWA or a restarted phone.
test.describe("open where I left off", () => {
  test("a relaunch reopens the recipe, and back lands on the list", async ({
    context,
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await page.goto(routes.recipes.list(LOCALE));
    await recipeCard(page, recipe.title).click();
    await expect(page).toHaveURL(routes.recipes.detail(LOCALE, recipe.id));

    const relaunched = await context.newPage();
    await relaunched.goto(routes.recipes.list(LOCALE));

    await expect(relaunched).toHaveURL(
      routes.recipes.detail(LOCALE, recipe.id),
    );
    await expect(recipeTitle(relaunched, recipe.title)).toBeVisible();
    await relaunched
      .getByRole("button", { name: /^back to recipes$/i })
      .click();
    await expect(relaunched).toHaveURL(routes.recipes.list(LOCALE));
  });

  test("a link opened from outside wins over the saved page", async ({
    context,
    page,
  }) => {
    await page.goto(routes.profile(LOCALE));
    await expect(page).toHaveURL(routes.profile(LOCALE));

    const relaunched = await context.newPage();
    await relaunched.goto(routes.pantry(LOCALE));

    await expect(
      relaunched.getByRole("heading", { level: 1, name: "Pantry" }),
    ).toBeVisible();
    await expect(relaunched).toHaveURL(routes.pantry(LOCALE));
  });

  test("with the setting off, a relaunch opens the list", async ({
    context,
    page,
  }) => {
    await page.goto(routes.profile(LOCALE));
    const toggle = page.getByRole("switch", { name: "Open where I left off" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    const relaunched = await context.newPage();
    await relaunched.goto(routes.recipes.list(LOCALE));

    await expect(
      relaunched.getByRole("heading", { level: 1, name: "Recipes" }),
    ).toBeVisible();
    await expect(relaunched).toHaveURL(routes.recipes.list(LOCALE));
  });
});
