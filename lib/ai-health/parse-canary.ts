import type { ParsedRecipe } from "@/lib/db/schema";
import { parseWebRecipe } from "@/lib/parse-recipe/web";

// A daily end-to-end parse of one known recipe page
// (.github/workflows/ai-route-check.yml): the real scrapers (PhantomJsCloud,
// then scrape.do) and the real AI model chain, the same code path a user's
// link import takes. No app server, no database. Model output varies, so the
// checks are loose: a title and enough ingredients and steps.

export const CANARY_MIN_INGREDIENTS = 3;
export const CANARY_MIN_STEPS = 2;

// A stable Ukrainian page (the app's main audience) that parsed cleanly before.
export const DEFAULT_CANARY_URL =
  "https://klopotenko.com/lazanya-prostyi-retsept-italijskoi-stravy/";

export type CanaryResult = { ok: boolean; ms: number; detail: string };

type RecipeParser = (url: string) => Promise<ParsedRecipe>;

export function recipeShapeProblems(recipe: ParsedRecipe): string[] {
  const problems: string[] = [];
  if (!recipe.title.trim()) problems.push("no title");
  if (recipe.ingredients.length < CANARY_MIN_INGREDIENTS) {
    problems.push(
      `${recipe.ingredients.length} ingredients, expected at least ${CANARY_MIN_INGREDIENTS}`,
    );
  }
  if (recipe.instructions.length < CANARY_MIN_STEPS) {
    problems.push(
      `${recipe.instructions.length} steps, expected at least ${CANARY_MIN_STEPS}`,
    );
  }
  return problems;
}

export async function runParseCanary(
  url: string,
  parse: RecipeParser = (pageUrl) => parseWebRecipe(pageUrl),
): Promise<CanaryResult> {
  const startedAt = Date.now();
  try {
    const recipe = await parse(url);
    const problems = recipeShapeProblems(recipe);
    const counts = `"${recipe.title}", ${recipe.ingredients.length} ingredients, ${recipe.instructions.length} steps`;
    return {
      ok: problems.length === 0,
      ms: Date.now() - startedAt,
      detail:
        problems.length === 0 ? counts : `${problems.join("; ")} (${counts})`,
    };
  } catch (error) {
    return {
      ok: false,
      ms: Date.now() - startedAt,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export function formatCanaryReport(url: string, result: CanaryResult): string {
  const detail = result.detail.replace(/\|/g, "/").slice(0, 300);
  return [
    "| Parse canary | Result | Time | Detail |",
    "|---|---|---|---|",
    `| ${url} | ${result.ok ? "ok" : "FAIL"} | ${result.ms} ms | ${detail} |`,
  ].join("\n");
}
