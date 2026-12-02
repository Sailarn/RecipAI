import type { APIRequestContext } from "@playwright/test";
import { api } from "@/lib/routes";
import { OTHER_USER, type TestAccount } from "../data/users";
import { expect, test } from "../fixtures";
import { findRecipeTitle } from "../support/database";

const SIGNED_OUT = { cookies: [], origins: [] };

async function signInAs(
  request: APIRequestContext,
  account: TestAccount,
): Promise<void> {
  const response = await request.post("/api/auth/sign-in/email", {
    data: { email: account.email, password: account.password },
  });
  expect(response.status()).toBe(200);
}

test.describe("API without a session", () => {
  test.use({ storageState: SIGNED_OUT });

  for (const [method, path] of [
    ["GET", api.recipesSync],
    ["POST", api.recipes],
    ["GET", api.recipe("any-id")],
    ["GET", api.collections],
    ["GET", api.pantry],
  ] as const) {
    test(`${method} ${path} answers 401`, async ({ request }) => {
      const response = await request.fetch(path, { method, data: {} });

      expect(response.status()).toBe(401);
    });
  }
});

test.describe("API with a session", () => {
  test("keeps a recipe out of another user's reach", async ({
    playwright,
    baseURL,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const otherUser = await playwright.request.newContext({
      baseURL,
      storageState: SIGNED_OUT,
    });
    await signInAs(otherUser, OTHER_USER);

    const read = await otherUser.get(api.recipe(recipe.id));
    await otherUser.patch(api.recipe(recipe.id), { data: { title: "Taken" } });
    await otherUser.delete(api.recipe(recipe.id));

    expect(read.status()).toBe(404);
    expect(await findRecipeTitle(recipe.id)).toBe(recipe.title);
    await otherUser.dispose();
  });

  test("rejects a recipe without its required fields", async ({ request }) => {
    test.fail(true, "BUG-09: the insert fails in Postgres and answers 500");

    const response = await request.post(api.recipes, {
      data: { id: "e2e-no-title", createdAt: new Date().toISOString() },
    });

    expect(response.status()).toBe(400);
  });

  test("answers 404 when updating a recipe that doesn't exist", async ({
    request,
  }) => {
    test.fail(true, "BUG-10: the update matches no row and still answers 200");

    const response = await request.patch(api.recipe("e2e-missing-recipe"), {
      data: { title: "Nothing here" },
    });

    expect(response.status()).toBe(404);
  });
});
