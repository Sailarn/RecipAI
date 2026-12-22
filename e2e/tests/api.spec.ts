import { randomUUID } from "node:crypto";
import { api } from "@/lib/routes";
import { OTHER_USER, signedInState } from "../data/users";
import { expect, test } from "../fixtures";
import {
  deleteIngredient,
  findIngredient,
  findRecipeTitle,
} from "../support/database";

const SIGNED_OUT = { cookies: [], origins: [] };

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
  test("keeps a recipe out of another user's reach @smoke", async ({
    playwright,
    baseURL,
    recipes,
  }) => {
    const recipe = await recipes.create();
    const otherUser = await playwright.request.newContext({
      baseURL,
      storageState: signedInState(OTHER_USER),
    });

    const read = await otherUser.get(api.recipe(recipe.id));
    const update = await otherUser.patch(api.recipe(recipe.id), {
      data: { title: "Taken" },
    });
    const removal = await otherUser.delete(api.recipe(recipe.id));

    expect(read.status()).toBe(404);
    expect(update.status()).toBe(404);
    expect(removal.status()).toBe(404);
    expect(await findRecipeTitle(recipe.id)).toBe(recipe.title);
    await otherUser.dispose();
  });

  test("rejects a recipe without its required fields", async ({ request }) => {
    const response = await request.post(api.recipes, {
      data: { id: "e2e-no-title", createdAt: new Date().toISOString() },
    });

    expect(response.status()).toBe(400);
  });

  test("answers 404 when updating a recipe that doesn't exist", async ({
    request,
  }) => {
    const response = await request.patch(api.recipe("e2e-missing-recipe"), {
      data: { title: "Nothing here" },
    });

    expect(response.status()).toBe(404);
  });

  test("registers passkeys under the app's name", async ({ request }) => {
    const response = await request.get(
      "/api/auth/passkey/generate-register-options",
    );
    const options = await response.json();

    expect(options.rp.name).toBe("RecipAI");
  });
});

test.describe("ingredient enrichment", () => {
  // The e2e build answers from a fake (E2E_FAKE_AI in .env.test), so the real
  // route and its database writes run without a model.
  test("creates and confirms a new ingredient", async ({ request }) => {
    const id = randomUUID();

    const response = await request.post(api.ingredientsEnrich, {
      data: { id, rawText: "E2E Saffron" },
    });

    expect(response.status()).toBe(200);
    expect((await response.json()).ingredient.en).toBe("e2e saffron");
    expect(await findIngredient(id)).toEqual({
      en: "e2e saffron",
      status: "confirmed",
    });
    await deleteIngredient(id);
  });
});
