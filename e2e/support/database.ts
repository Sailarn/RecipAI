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
