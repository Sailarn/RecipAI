import type { Page } from "@playwright/test";
import { routes } from "@/lib/routes";
import { CACHED_PARSES } from "../data/parsed-recipes";
import { SEEDED_INGREDIENTS } from "../data/vocabulary";
import { expect, test } from "../fixtures";
import { ImportPage } from "../pages/import-page";
import { PantryPage } from "../pages/pantry-page";
import { deletePantryItems, findPantryItems } from "../support/database";
import { findSmallTouchTargets } from "../support/touch-targets";

const LOCALE = "en";
const SEEDED_IDS = Object.values(SEEDED_INGREDIENTS).map(
  (ingredient) => ingredient.id,
);
const { tomato, basil, potato } = SEEDED_INGREDIENTS;

// Both tests use the project's account, so they run one after the other and
// each starts from a server pantry without the seeded ingredients.
test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ account }) => {
  await deletePantryItems(account.id, SEEDED_IDS);
});

test.afterEach(async ({ account }) => {
  await deletePantryItems(account.id, SEEDED_IDS);
});

async function openPantryFromNav(page: Page): Promise<PantryPage> {
  await page.goto(routes.recipes.list(LOCALE));
  // The pantry pill floats next to the navigation bar, outside the <nav>.
  await page.getByRole("button", { name: "Open Pantry" }).click();
  const pantry = new PantryPage(page);
  await expect(pantry.heading).toBeVisible();
  return pantry;
}

test.describe("the pantry while signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("keeps items on the device and brings them to the account on sign-in", async ({
    page,
    account,
  }) => {
    const pantry = await openPantryFromNav(page);
    await expect(pantry.emptyState).toBeVisible();

    await pantry.add(tomato.en, basil.en);
    await expect(pantry.subtitle).toHaveText("2 in stock");
    await pantry.markOutOfStock(basil.en);
    await expect(pantry.subtitle).toHaveText("1 in stock · 1 to buy");
    await pantry.remove(tomato.en);
    await expect(pantry.item(tomato.en)).toHaveCount(0);

    const importPage = new ImportPage(page);
    await importPage.open(LOCALE);
    await importPage.importUrl(CACHED_PARSES.pantryGuest.url);
    await importPage.openRecipeButton.click();
    await page
      .getByRole("button", { name: /^Add potato(es)? to pantry$/ })
      .click();
    await expect(
      page.getByRole("button", { name: "Mark as out of stock" }),
    ).toBeVisible();

    const pantryAgain = await openPantryFromNav(page);
    await expect(pantryAgain.subtitle).toHaveText("1 in stock · 1 to buy");
    expect(await findPantryItems(account.id, SEEDED_IDS)).toEqual([]);

    const signIn = await page.request.post("/api/auth/sign-in/email", {
      data: { email: account.email, password: account.password },
    });
    expect(signIn.status()).toBe(200);
    await page.reload();

    await expect(pantryAgain.item(basil.en)).toBeVisible();
    await expect(pantryAgain.item(potato.en)).toBeVisible();
    await expect
      .poll(() => findPantryItems(account.id, SEEDED_IDS))
      .toEqual([
        { name: basil.en, on: false },
        { name: potato.en, on: true },
      ]);
    await expect(pantryAgain.subtitle).toHaveText("1 in stock · 1 to buy");
  });
});

test.describe("the pantry while signed in", () => {
  test("syncs every change to the account", async ({
    page,
    account,
    recipes,
    isMobile,
  }) => {
    const pantry = await openPantryFromNav(page);

    await pantry.add(tomato.en, basil.en);
    await expect
      .poll(() => findPantryItems(account.id, SEEDED_IDS))
      .toEqual([
        { name: basil.en, on: true },
        { name: tomato.en, on: true },
      ]);
    if (isMobile) expect(await findSmallTouchTargets(page)).toEqual([]);

    await pantry.markOutOfStock(basil.en);
    await pantry.remove(tomato.en);
    await expect
      .poll(() => findPantryItems(account.id, SEEDED_IDS))
      .toEqual([{ name: basil.en, on: false }]);

    const recipe = await recipes.create({
      titlePrefix: "E2E pantry",
      ingredientNames: ["potatoes"],
    });
    await page.goto(routes.recipes.detail(LOCALE, recipe.id));
    await page
      .getByRole("button", { name: /^Add potato(es)? to pantry$/ })
      .click();
    await expect
      .poll(() => findPantryItems(account.id, SEEDED_IDS))
      .toEqual([
        { name: basil.en, on: false },
        { name: potato.en, on: true },
      ]);
  });
});
