import type { Page } from "@playwright/test";
import { api, routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { RecipeForm } from "../pages/recipe-form";
import { recipeCard, recipeTitle } from "../pages/recipe-headings";
import { findRecipeTitle } from "../support/database";
import type { TestRecipe } from "../support/recipe-factory";

const LOCALE = "en";

async function openFromList(page: Page, recipe: TestRecipe): Promise<void> {
  await page.goto(routes.recipes.list(LOCALE));
  await recipeCard(page, recipe.title).click();
  await expect(page).toHaveURL(routes.recipes.detail(LOCALE, recipe.id));
}

test.describe("saved recipe", () => {
  test("opens from the list with its ingredients and steps", async ({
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

  test("keeps an edited title after a reload and on the server", async ({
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

  test("is deleted only after the confirm dialog", async ({
    page,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const dialog = page.getByRole("alertdialog");
    await openFromList(page, recipe);

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(recipeTitle(page, recipe.title)).toBeVisible();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await expect(recipeCard(page, recipe.title)).toHaveCount(0);
    await expect.poll(() => findRecipeTitle(recipe.id)).toBeNull();
  });

  test("comes back when the delete is undone", async ({ page, recipes }) => {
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
});
