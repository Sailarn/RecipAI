import * as z from "zod";
import type { Recipe } from "@/lib/db/schema";

const dateString = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "not a date");

// The fields a new recipe row can't be stored without: the primary key, the
// NOT NULL title and the two timestamps. ingredients and instructions default
// to [] in Postgres but must be lists when sent. Everything else passes
// through to pickRecipeContent, so a device's snapshot is never rejected for a
// field the insert doesn't need.
export const newRecipeSchema = z.looseObject({
  id: z.string().min(1),
  title: z.string(),
  createdAt: dateString,
  updatedAt: dateString,
  ingredients: z.array(z.unknown()).optional(),
  instructions: z.array(z.unknown()).optional(),
});

/** "Invalid field: title" for the first problem zod found. */
export function describeInvalidField(error: z.ZodError): string {
  const [issue] = error.issues;
  return `Invalid field: ${issue?.path.join(".") || "body"}`;
}

const RECIPE_CONTENT_FIELDS = [
  "title",
  "description",
  "imageUrl",
  "imageFileId",
  "imageFocusX",
  "imageFocusY",
  "imageCropX",
  "imageCropY",
  "imageCropWidth",
  "imageCropHeight",
  "prepTime",
  "cookTime",
  "totalTime",
  "servings",
  "ingredients",
  "instructions",
  "sections",
  "sourceUrl",
  "category",
  "status",
  "collectionIds",
  "canonicalIngredientIds",
  "unrecognizedIngredients",
] as const satisfies readonly (keyof Recipe)[];

type RequiredRecipeContent = Pick<
  Recipe,
  "title" | "servings" | "ingredients" | "instructions"
> &
  Partial<Recipe>;

export function pickRecipeContent(input: Recipe): RequiredRecipeContent;
export function pickRecipeContent(input: Partial<Recipe>): Partial<Recipe>;
export function pickRecipeContent(input: Partial<Recipe>): Partial<Recipe> {
  return Object.fromEntries(
    RECIPE_CONTENT_FIELDS.flatMap((field) =>
      input[field] === undefined ? [] : [[field, input[field]]],
    ),
  ) as Partial<Recipe>;
}
