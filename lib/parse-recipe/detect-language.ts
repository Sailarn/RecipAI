// Display language a parsed recipe is written in. Ukrainian and Russian
// sources are written in Ukrainian, every other source in English.
export type RecipeLanguage = "uk" | "en";

// An amount followed by a cooking unit ("250 г", "1,5 ч. л.", "200 g",
// "1 tbsp") marks an ingredient line, so text around it is the recipe itself
// rather than the site around it (menus, footers, a chat app's buttons).
const AMOUNT_WITH_UNIT =
  /\d[\d.,/½¼¾⅓⅔]*\s*(?:г|гр|кг|мл|л|шт|ч\.?\s?л|ст\.?\s?л|склянк\p{L}*|стакан\p{L}*|зубч\p{L}*|g|kg|ml|l|tsp|tbsp|teaspoons?|tablespoons?|cups?|oz|lbs?|pcs|cloves?|grams?)(?![\p{L}])/giu;
// Characters on each side of a unit match that count as recipe text.
const RECIPE_WINDOW_CHARS = 40;
// Below this many letters there is not enough recipe text to judge, so the
// whole text is used instead.
const MIN_WINDOW_LETTERS = 40;
const MIN_LETTERS = 20;
const CYRILLIC = /\p{Script=Cyrillic}/gu;
const LATIN = /\p{Script=Latin}/gu;

function recipeWindows(text: string): string {
  const windows: string[] = [];
  let coveredUntil = 0;
  for (const match of text.matchAll(AMOUNT_WITH_UNIT)) {
    const start = Math.max(match.index - RECIPE_WINDOW_CHARS, coveredUntil);
    const end = match.index + match[0].length + RECIPE_WINDOW_CHARS;
    if (start < end) windows.push(text.slice(start, end));
    coveredUntil = Math.max(coveredUntil, end);
  }
  return windows.join(" ");
}

function countLetters(text: string): { cyrillic: number; latin: number } {
  return {
    cyrillic: text.match(CYRILLIC)?.length ?? 0,
    latin: text.match(LATIN)?.length ?? 0,
  };
}

/**
 * Which language the recipe in `text` is written in, judged from the
 * ingredient lines when there are any (so a Ukrainian recipe on a page with
 * English chrome stays Ukrainian), else from the whole text. Null when there
 * are too few letters to tell; the prompt then lets the model decide.
 */
export function detectRecipeLanguage(text: string): RecipeLanguage | null {
  const windows = recipeWindows(text);
  const windowCounts = countLetters(windows);
  const counts =
    windowCounts.cyrillic + windowCounts.latin >= MIN_WINDOW_LETTERS
      ? windowCounts
      : countLetters(text);

  if (counts.cyrillic + counts.latin < MIN_LETTERS) return null;
  return counts.cyrillic >= counts.latin ? "uk" : "en";
}
