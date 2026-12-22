import type { RecipeIngredient, RecipeSection, Step } from "@/lib/db/schema";

interface PublicRecipeOwner {
  name: string;
  image?: string;
}

export interface PublicRecipe {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  imageFocusX?: number;
  imageFocusY?: number;
  imageCropX?: number;
  imageCropY?: number;
  imageCropWidth?: number;
  imageCropHeight?: number;
  prepTime?: number;
  cookTime?: number;
  totalTime?: number;
  servings: number | null;
  ingredients: RecipeIngredient[];
  instructions: Step[];
  sections?: RecipeSection[];
  sourceUrl?: string;
  category?: string;
  canonicalIngredientIds?: string[];
  owner: PublicRecipeOwner;
}

/** What the public lookup says about a recipe link this device can't open. */
export type PublicRecipeLookup =
  | { status: "public"; recipe: PublicRecipe }
  | { status: "private" }
  | { status: "missing" };
