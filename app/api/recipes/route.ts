import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { recipes } from "@/db/schema/recipes";
import { ApiError } from "@/lib/api-errors";
import { requireSession } from "@/lib/auth/require-session";
import type { Recipe } from "@/lib/db/schema";
import {
  describeInvalidField,
  newRecipeSchema,
  pickRecipeContent,
} from "./recipe-write-fields";

export async function POST(req: NextRequest) {
  const authed = await requireSession();
  if (authed.response) return authed.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return ApiError.invalidBody();
  }
  const parsed = newRecipeSchema.safeParse(body);
  if (!parsed.success) {
    return ApiError.badRequest(describeInvalidField(parsed.error));
  }
  const recipe = body as Recipe;

  try {
    const inserted = await db
      .insert(recipes)
      .values({
        ...pickRecipeContent(recipe),
        id: recipe.id,
        userId: authed.session.user.id,
        isPublic: false,
        createdAt: new Date(recipe.createdAt),
        updatedAt: new Date(recipe.updatedAt),
      })
      .onConflictDoNothing()
      .returning({ id: recipes.id });

    return NextResponse.json({ created: inserted.length > 0 });
  } catch (error) {
    return ApiError.internal(error, req);
  }
}
