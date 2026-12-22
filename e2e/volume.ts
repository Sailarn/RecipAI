/**
 * A production-sized recipe set for the e2e account VOLUME_USER: realistic
 * titles in English and Ukrainian, sectioned ingredient lists and long steps,
 * generated deterministically, written to the gitignored e2e/.data/ fixture
 * and inserted into the local e2e database.
 *
 *   bun run e2e:volume          (generate, seed, run e2e/tests/volume.spec.ts)
 *   VOLUME_RECIPES=1500 bun run e2e:volume:seed
 *
 * Idempotent: replaces only VOLUME_USER's recipes. Same localhost guard as
 * e2e/seed.ts.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recipes } from "@/db/schema/recipes";
import { buildShape } from "@/lib/recipes/mutations";
import { VOLUME_USER } from "./data/users";
import { generateVolumeRecipes } from "./data/volume";

const FIXTURE_PATH = "e2e/.data/volume-recipes.json";
const DEFAULT_COUNT = 600;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

function assertLocalDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  const host = URL.canParse(databaseUrl) ? new URL(databaseUrl).hostname : "";
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to seed: DATABASE_URL must point at localhost, got "${host}".`,
    );
  }
}

async function seedVolume(count: number): Promise<void> {
  assertLocalDatabase();
  const set = generateVolumeRecipes(count);
  mkdirSync("e2e/.data", { recursive: true });
  writeFileSync(FIXTURE_PATH, JSON.stringify(set));
  await db.delete(recipes).where(eq(recipes.userId, VOLUME_USER.id));
  for (const recipe of set) {
    const shape = buildShape(recipe.ingredients, recipe.steps);
    const createdAt = new Date(recipe.createdAt);
    await db.insert(recipes).values({
      id: recipe.id,
      userId: VOLUME_USER.id,
      title: recipe.title,
      category: recipe.category,
      servings: recipe.servings,
      prepTime: 15,
      cookTime: 30,
      totalTime: 45,
      ingredients: shape.ingredients,
      instructions: shape.instructions,
      sections: shape.sections,
      collectionIds: [],
      isPublic: false,
      createdAt,
      updatedAt: createdAt,
    });
  }
  process.stdout.write(
    `Seeded ${set.length} recipes for ${VOLUME_USER.email} (${FIXTURE_PATH}).\n`,
  );
}

if (import.meta.main) {
  const count = Number(process.env.VOLUME_RECIPES) || DEFAULT_COUNT;
  await seedVolume(count);
  process.exit(0);
}
