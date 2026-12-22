import { api } from "@/lib/routes";
import type { PublicRecipe, PublicRecipeLookup } from "./types";

const HTTP_FORBIDDEN = 403;

// Client-side counterpart to getPublicRecipe(): used when a recipe isn't on
// this device and isn't the signed-in user's own (e.g. a Telegram deep link
// to a recipe someone else shared). The server answers 403 for a recipe that
// exists but isn't public; any other failure is treated as missing. Rejects
// only when the request itself fails (offline).
export async function fetchPublicRecipe(
  recipeId: string,
): Promise<PublicRecipeLookup> {
  const response = await fetch(api.recipePublic(recipeId));
  if (response.status === HTTP_FORBIDDEN) return { status: "private" };
  if (!response.ok) return { status: "missing" };
  const { recipe } = (await response.json()) as { recipe?: PublicRecipe };
  return recipe ? { status: "public", recipe } : { status: "missing" };
}
