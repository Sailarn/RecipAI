import postgres from "postgres";

// Direct SQL access to the throwaway e2e Postgres, so a test can check what the
// app actually stored instead of trusting what the UI shows.
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgres://recipai:recipai@localhost:54329/recipai_e2e";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

if (!LOCAL_HOSTS.has(new URL(E2E_DATABASE_URL).hostname)) {
  throw new Error("e2e SQL checks only run against a local database.");
}

export const sql = postgres(E2E_DATABASE_URL, { max: 2 });

export async function findRecipeTitle(id: string): Promise<string | null> {
  const [row] = await sql<{ title: string }[]>`
    select title from recipes where id = ${id}
  `;
  return row?.title ?? null;
}

export async function findRecipeCategory(id: string): Promise<string | null> {
  const [row] = await sql<{ category: string | null }[]>`
    select category from recipes where id = ${id}
  `;
  return row?.category ?? null;
}

export async function findRecipeIdsBySource(
  sourceUrl: string,
  userId: string,
): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    select id from recipes where source_url = ${sourceUrl} and user_id = ${userId}
  `;
  return rows.map((row) => row.id);
}

export async function findIngredient(
  id: string,
): Promise<{ en: string; status: string } | null> {
  const [row] = await sql<{ en: string; status: string }[]>`
    select en, status from ingredients where id = ${id}
  `;
  return row ?? null;
}

export async function deleteIngredient(id: string): Promise<void> {
  await sql`delete from ingredients where id = ${id}`;
}

export interface StoredPantryItem {
  name: string;
  on: boolean;
}

export async function findPantryItems(
  userId: string,
  ingredientIds: readonly string[],
): Promise<StoredPantryItem[]> {
  return sql<StoredPantryItem[]>`
    select name, "on" from pantry
    where user_id = ${userId} and ingredient_id in ${sql(ingredientIds)}
    order by name
  `;
}

export async function deletePantryItems(
  userId: string,
  ingredientIds: readonly string[],
): Promise<void> {
  await sql`
    delete from pantry
    where user_id = ${userId} and ingredient_id in ${sql(ingredientIds)}
  `;
}

export async function countPasskeys(userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from passkey where user_id = ${userId}
  `;
  return row?.count ?? 0;
}

export async function deletePasskeys(userId: string): Promise<void> {
  await sql`delete from passkey where user_id = ${userId}`;
}

export async function deleteRecipe(id: string): Promise<void> {
  await sql`delete from recipes where id = ${id}`;
}
