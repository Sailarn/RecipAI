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

/**
 * Fields a device works out from the recipe itself (the ingredient links), not
 * edits. A write of only these keeps the recipe's updatedAt: taking the
 * device's time would make a stale copy look in sync with an edit made on
 * another device in the meantime (Issue #5).
 */
const DERIVED_RECIPE_FIELDS = new Set<string>([
  "canonicalIngredientIds",
  "unrecognizedIngredients",
]);

export function isDerivedOnlyUpdate(updates: Record<string, unknown>): boolean {
  const fields = Object.keys(updates);
  return (
    fields.length > 0 &&
    fields.every((field) => DERIVED_RECIPE_FIELDS.has(field))
  );
}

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
