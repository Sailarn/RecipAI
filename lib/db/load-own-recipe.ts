import { pullOwnRecipe } from "./pull-own-recipe";
import { getRecipe } from "./recipes";
import type { Recipe } from "./schema";

/**
 * The signed-in user's recipe from this device, or from the server when the
 * device doesn't have it yet (a link opened before the first sync landed it).
 * Null when it isn't theirs or doesn't exist. Rejects with a TypeError when
 * the device is offline and the recipe isn't on it.
 */
export async function loadOwnRecipe(recipeId: string): Promise<Recipe | null> {
  const localRecipe = await getRecipe(recipeId);
  if (localRecipe) return localRecipe;
  return pullOwnRecipe(recipeId);
}
