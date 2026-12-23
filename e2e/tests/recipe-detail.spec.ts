import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { api, routes } from "@/lib/routes";
import { OTHER_USER, signedInState } from "../data/users";
import { expect, test } from "../fixtures";
import { RecipeForm } from "../pages/recipe-form";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";
import { findRecipeCategory, findRecipeTitle } from "../support/database";
import type { TestRecipe } from "../support/recipe-factory";

const LOCALE = "en";

async function openFromList(page: Page, recipe: TestRecipe): Promise<void> {
  await page.goto(routes.recipes.list(LOCALE));
  await recipeCard(page, recipe.title).click();
  await expect(page).toHaveURL(routes.recipes.detail(LOCALE, recipe.id));
}

test.describe("saved recipe", () => {
  test("opens from the list with its ingredients and steps @smoke", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();

    await openFromList(page, recipe);

    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    await expect(page.getByText("200 g flour")).toBeVisible();
    await expect(
      page.getByText("Fry thin pancakes in a hot pan."),
    ).toBeVisible();
  });

  test("keeps an edited title after a reload and on the server @smoke", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (edited)`;
    const form = new RecipeForm(page);
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await form.title.fill(newTitle);
    // The server write runs in the background after the local save; reloading
    // before it lands would cancel it. Ingredient normalization PATCHes the same
    // recipe in the background, so match the write that carries the new title.
    const serverWrite = page.waitForResponse(
      (response) =>
        response.url().endsWith(api.recipe(recipe.id)) &&
        response.request().method() === "PATCH" &&
        response.request().postDataJSON()?.title === newTitle,
    );
    await form.save();
    await serverWrite;

    await expect(recipeTitle(page, newTitle)).toBeVisible();
    await page.reload();
    await expect(recipeTitle(page, newTitle)).toBeVisible();
    await expect.poll(() => findRecipeTitle(recipe.id)).toBe(newTitle);
  });

  test("shows its saved category in the edit form and keeps it on save", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create({ category: "Dessert" });
    const newTitle = `${recipe.title} (edited)`;
    const form = new RecipeForm(page);
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(form.categoryButton("Dessert")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await form.title.fill(newTitle);
    await form.save();

    await expect(recipeTitle(page, newTitle)).toBeVisible();
    await expect.poll(() => findRecipeTitle(recipe.id)).toBe(newTitle);
    expect(await findRecipeCategory(recipe.id)).toBe("Dessert");
  });

  test("names the browser tab after the recipe, from a link and from the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();

    await page.goto(routes.recipes.detail(LOCALE, recipe.id));
    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    await expect(page).toHaveTitle(recipe.title);

    await page.getByRole("button", { name: /^back to recipes$/i }).click();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(page).not.toHaveTitle(recipe.title);

    await recipeCard(page, recipe.title).click();
    await expect(page).toHaveTitle(recipe.title);
  });

  test("is deleted only after the confirm dialog @smoke", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const dialog = page.getByRole("alertdialog");
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    // Regression test for #8: focus goes back to the Delete button.
    await expect(
      page.getByRole("button", { name: "Delete", exact: true }),
    ).toBeFocused();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toHaveCount(0);
    await expect.poll(() => findRecipeTitle(recipe.id)).toBeNull();
  });

  test("stays when the confirm dialog is dismissed", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const dialog = page.getByRole("alertdialog");
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    // A tap on the dimmed backdrop, outside the dialog, does not close it.
    await page.mouse.click(10, 10);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(recipeTitle(page, recipe.title)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete", exact: true }),
    ).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Undo", exact: true }),
    ).toHaveCount(0);
    expect(await findRecipeTitle(recipe.id)).toBe(recipe.title);
  });

  test("stays deleted once the undo toast is gone", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const undoButton = page.getByRole("button", { name: "Undo", exact: true });
    const listLoaded = page
      .getByText("No recipes yet")
      .or(page.getByRole("heading", { level: 2 }))
      .first();
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(undoButton).toBeVisible();
    await expect(undoButton).toBeHidden({ timeout: 10_000 });
    await page.reload();

    await expect(listLoaded).toBeVisible();
    await expect(recipeCard(page, recipe.title)).toHaveCount(0);
    await expect.poll(() => findRecipeTitle(recipe.id)).toBeNull();
  });

  test("comes back when the delete is undone @smoke", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await openFromList(page, recipe);

    const serverDelete = page.waitForResponse(
      (response) =>
        response.url().endsWith(api.recipe(recipe.id)) &&
        response.request().method() === "DELETE",
    );
    const serverRestore = page.waitForResponse(
      (response) =>
        response.url().endsWith(api.recipes) &&
        response.request().method() === "POST",
    );

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await serverDelete;
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await serverRestore;

    await expect(recipeCard(page, recipe.title)).toBeVisible();
    expect(await findRecipeTitle(recipe.id)).toBe(recipe.title);
  });

  test("keeps an edit when the tab is closed right after saving", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (closed)`;
    const form = new RecipeForm(page);
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await form.title.fill(newTitle);
    const serverWriteSent = page.waitForRequest(
      (request) =>
        request.url().endsWith(api.recipe(recipe.id)) &&
        request.method() === "PATCH" &&
        request.postDataJSON()?.title === newTitle,
    );
    await form.save();
    await serverWriteSent;
    await page.close();

    await expect.poll(() => findRecipeTitle(recipe.id)).toBe(newTitle);
  });

  test("returns to the list after deleting a recipe opened from a link", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await page.goto(routes.recipes.detail(LOCALE, recipe.id));

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(
      page.getByRole("button", { name: "Undo", exact: true }),
    ).toBeVisible();
  });

  test("returns to the list from the link of a deleted recipe", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const recipeUrl = routes.recipes.detail(LOCALE, recipe.id);
    const undoButton = page.getByRole("button", { name: "Undo", exact: true });
    await openFromList(page, recipe);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(undoButton).toBeVisible();
    await expect(undoButton).toBeHidden({ timeout: 10_000 });

    await page.goto(recipeUrl);

    // Regression test for #7: a deleted recipe used to be called private.
    await expect(
      page.getByRole("heading", { level: 1, name: "Recipe not found" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Returning automatically in \d+s/),
    ).toBeVisible();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE), {
      timeout: 10_000,
    });
    await expect(recipeCard(page, recipe.title)).toHaveCount(0);
  });
});

test.describe("a recipe link this account can't open", () => {
  test("says private for someone else's private recipe", async ({
    browser,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const otherContext = await browser.newContext({
      storageState: signedInState(OTHER_USER),
    });
    const otherPage = await otherContext.newPage();

    await otherPage.goto(routes.recipes.detail(LOCALE, recipe.id));

    await expect(
      otherPage.getByRole("heading", {
        level: 1,
        name: "This recipe is private",
      }),
    ).toBeVisible();
    await otherContext.close();
  });

  test("says not found for a recipe that doesn't exist", async ({ page }) => {
    await page.goto(routes.recipes.detail(LOCALE, randomUUID()));

    await expect(
      page.getByRole("heading", { level: 1, name: "Recipe not found" }),
    ).toBeVisible();
    await expect(page).toHaveURL(routes.recipes.list(LOCALE), {
      timeout: 10_000,
    });
  });
});

test.describe("leaving the edit form", () => {
  const editButton = (page: Page) =>
    page.getByRole("button", { name: "Edit", exact: true });
  const formBackButton = (page: Page) =>
    page.getByRole("button", { name: "Edit Recipe", exact: true });
  const detailBackButton = (page: Page) =>
    page.getByRole("button", { name: /^back to recipes$/i });

  async function expectOnRecipeThenList(
    page: Page,
    recipe: TestRecipe,
    title = recipe.title,
  ): Promise<void> {
    await expect(page).toHaveURL(routes.recipes.detail(LOCALE, recipe.id));
    await expect(recipeTitle(page, title)).toBeVisible();

    await detailBackButton(page).click();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, title)).toBeVisible();
  }

  test("Back returns to the recipe, then to the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await openFromList(page, recipe);
    await editButton(page).click();

    await formBackButton(page).click();

    await expectOnRecipeThenList(page, recipe);
  });

  test("Save returns to the recipe, then to the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (saved)`;
    const form = new RecipeForm(page);
    await openFromList(page, recipe);
    await editButton(page).click();

    await form.title.fill(newTitle);
    await form.save();

    await expectOnRecipeThenList(page, recipe, newTitle);
  });

  test("Back from an edit page opened from a link goes to the recipe, then the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await page.goto(routes.recipes.edit(LOCALE, recipe.id));

    await formBackButton(page).click();

    await expectOnRecipeThenList(page, recipe);
  });

  test("Save on an edit page opened from a link goes to the recipe, then the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const newTitle = `${recipe.title} (saved)`;
    const form = new RecipeForm(page);
    await page.goto(routes.recipes.edit(LOCALE, recipe.id));

    await form.title.fill(newTitle);
    await form.save();

    await expectOnRecipeThenList(page, recipe, newTitle);
  });

  test("the browser back button walks from an edit page opened from a link to the recipe, then the list", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    await page.goto(routes.recipes.edit(LOCALE, recipe.id));
    // The app writes the recipe's history entry once hydrated, and the list's
    // once a back lands on the recipe.
    await expect
      .poll(() => page.evaluate(() => history.length))
      .toBeGreaterThan(2);

    await page.goBack();

    await expect(page).toHaveURL(routes.recipes.detail(LOCALE, recipe.id));
    await expect(recipeTitle(page, recipe.title)).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toBeVisible();
  });
});
