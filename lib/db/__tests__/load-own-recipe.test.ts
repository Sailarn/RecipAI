import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../recipes", () => ({ getRecipe: vi.fn() }));
vi.mock("../pull-own-recipe", () => ({ pullOwnRecipe: vi.fn() }));

import { loadOwnRecipe } from "../load-own-recipe";
import { pullOwnRecipe } from "../pull-own-recipe";
import { getRecipe } from "../recipes";
import type { Recipe } from "../schema";

const recipe = { id: "recipe-1", title: "Borscht" } as Recipe;

beforeEach(() => {
  vi.mocked(getRecipe).mockReset();
  vi.mocked(pullOwnRecipe).mockReset();
});

describe("loadOwnRecipe", () => {
  it("returns the recipe on this device without asking the server", async () => {
    vi.mocked(getRecipe).mockResolvedValue(recipe);

    const result = await loadOwnRecipe("recipe-1");

    expect(result).toBe(recipe);
    expect(pullOwnRecipe).not.toHaveBeenCalled();
  });

  it("pulls the recipe from the server when this device doesn't have it yet", async () => {
    vi.mocked(getRecipe).mockResolvedValue(undefined);
    vi.mocked(pullOwnRecipe).mockResolvedValue(recipe);

    const result = await loadOwnRecipe("recipe-1");

    expect(result).toBe(recipe);
    expect(pullOwnRecipe).toHaveBeenCalledExactlyOnceWith("recipe-1");
  });

  it("returns null when neither the device nor the server has it", async () => {
    vi.mocked(getRecipe).mockResolvedValue(undefined);
    vi.mocked(pullOwnRecipe).mockResolvedValue(null);

    expect(await loadOwnRecipe("recipe-1")).toBeNull();
  });
});
