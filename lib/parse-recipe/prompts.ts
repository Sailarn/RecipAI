import type { SocialContent } from "@/lib/scrapers/apify";
import type { RecipeLanguage } from "./detect-language";
import { modifierPromptList } from "./modifiers";

const NOT_RECIPE_RULE =
  'FIRST determine whether the input contains an actual recipe. If not, return {"notRecipe": true} and nothing else.';

const LANGUAGE_FIELDS_NOTE =
  "This is separate from the ingredient `original` field (always the exact verbatim source text, whatever language that was) and from the `ua`/`en` fields, which are always populated regardless of which display language you chose.";

const LANGUAGE_RULE_BY_SOURCE = `LANGUAGE — normalize ALL display text (title, description, ingredient item names, section labels, instructions) to ONE consistent language based on the source: if the source is Ukrainian or Russian, write everything in Ukrainian; for any other source language (English, etc.), write everything in English. Translate as needed — never mix languages within the output. ${LANGUAGE_FIELDS_NOTE}`;

const DISPLAY_LANGUAGE_NAME: Record<RecipeLanguage, string> = {
  uk: "Ukrainian",
  en: "English",
};

// The source language is decided in code (detectRecipeLanguage) from the
// recipe's own lines, so page chrome in another language (a ChatGPT share
// page, an English blog theme) can't flip it. Without a detected language the
// model judges the source itself.
function languageRule(language: RecipeLanguage | null): string {
  if (!language) return LANGUAGE_RULE_BY_SOURCE;
  const name = DISPLAY_LANGUAGE_NAME[language];
  return `LANGUAGE: write ALL display text (title, description, ingredient item names, section labels, instructions) in ${name}. The recipe's language was detected from its ingredient lines; text around it in another language (site menus, a chat app's buttons) does not change this. Translate as needed; never mix languages within the output. ${LANGUAGE_FIELDS_NOTE}`;
}

const METRIC_UNITS_RULE =
  "UNITS — metric only, mandatory: convert cup, oz, lb, fl oz, pint, quart, and gallon amounts to metric before output. Tablespoon/teaspoon amounts (tbsp, tsp) are NOT American cup measures and are already valid schema units — keep them as tbsp/tsp exactly as given in the source; do not convert them to grams, even for a solid ingredient. Weight: oz -> g (1 oz = 28.35g), lb -> g (1 lb = 453.6g). Liquid volume: fl oz -> ml (1 fl oz = 29.57ml), cups of a liquid -> ml (1 cup = 240ml). Dry/solid ingredients measured by CUPS -> convert to grams using standard ingredient-density conversions (e.g. 1 cup flour ≈ 125g, 1 cup granulated sugar ≈ 200g, 1 cup butter ≈ 227g, 1 cup rice ≈ 185g) — use your best estimate for the specific ingredient. Round to a sensible value. The unit field MUST be one of: g, kg, ml, l, tsp, tbsp, pcs, pinch, or null — NEVER cup, oz, lb, fl oz, pint, quart, or gallon. Write the unit as that English code even when the source is in another language ('щіпка'/'pincée' -> pinch, 'зубчик'/'clove' of garlic -> pcs, 'г' -> g).";

// Shared across every prompt so the unit constraint above only needs to
// be enforced in one place, not one near-identical schema string per prompt.
function ingredientObjectSchema(): string {
  return `{ "amount": "number | null", "unit": "string | null — METRIC ONLY, see the UNITS rule above: one of g, kg, ml, l, tsp, tbsp, pcs, pinch; NEVER cup, oz, lb, fl oz, pint, quart, gallon", "item": "string — the ingredient NAME with any preparation/state words that map to modifiers below REMOVED; keep size and other descriptors ("2 small zucchini, sliced" → "small zucchini", "grated mozzarella" → "mozzarella"). Preparation words can come AFTER the noun too ("lamb mince" → "lamb", with MINCED in modifiers) — not just adjective-before-noun.", "modifiers": "array containing zero or one KEY from: ${modifierPromptList()}, e.g. ["GRATED"] or []. Pick a KEY from this list ONLY; never invent one.", "original": "string | null — the ingredient text EXACTLY as written in the source (name plus any modifier word); null if identical to item", "section": "string | null — short label grouping this ingredient with related steps (e.g. "For the base", "Sauce", "Marinade"); null if the recipe has no distinct parts. Use the SAME label text on the matching instructions.", "ua": "string | null — Ukrainian translation of the ingredient name", "en": "string — canonical English HEAD noun for matching only: ALWAYS singular, even when the source amount is plural or the source word itself is a plural noun ("2 eggs" / "2 яйця" → "egg", NEVER "eggs") — no quantity/size/prep/brand words ("shredded mozzarella"→"mozzarella", "2 small zucchini"→"zucchini", "розтоплене масло"→"butter"); use the generic head when nothing specific fits ("shredded cheese"→"cheese").", "category": "one of: fruit|vegetable|meat|seafood|dairy|egg|grain|legume|nut|seed|oil|spice|herb|sauce|sweetener|alcohol|other | null" }`;
}

export function buildWebPrompt(
  textContent: string,
  language: RecipeLanguage | null,
): string {
  return `You are a strict recipe data extraction expert. Extract structured recipe data from the provided <webpage_content>.

${NOT_RECIPE_RULE}

RULES:
- If a field cannot be logically found, output null — never guess or fabricate.
- ${languageRule(language)}
- Times (prepTime, cookTime) MUST be integers representing minutes (e.g., 1 hour 30 mins -> 90).
- For ingredients: isolate amount, unit, and item name. Convert fractions to decimals (e.g., "1 1/2" -> 1.5, "¼" -> 0.25).
- ${METRIC_UNITS_RULE}
- For servings: if a range is given (e.g., "4-6"), extract the lower bound integer (4).
- For instructions: extract in correct order, keep original wording, remove blog commentary.
- imageUrl: ONLY the primary hero image URL.
- If an ingredient appears without an amount, set amount to null and unit to null — do not invent "1".
- If an ingredient string is not a food item (equipment, paper towels, etc.), omit it from the ingredients array entirely.
- If an ingredient line names several distinct food items joined by a comma or "and" (e.g. "salt, pepper, chicken seasoning"), emit one ingredient object PER item instead of one compound string. Do not split an either/or choice ("salt or pepper") this way — that stays one ingredient.
- cookTime: look for patterns like "35 хв", "1 год 30 хв", "45 minutes" near the recipe title. Convert to minutes.
- category: pick the single best fit: Breakfast, Lunch, Dinner, Soup, Salad, Snack, Dessert, Baking, Drink, Other. Never null.
- instructions: match [STEP IMAGE] entries from PAGE IMAGES to steps by order. Set imageUrl if a match exists, otherwise null.
- modifiers: choose zero or one modifier per ingredient, only from the provided list. Move the closest matched preparation/state phrase out of item into modifiers, but keep the full original wording in original.
- sections: assign a section only when the recipe clearly has distinct parts (dough vs filling, sauce vs main). Reuse the EXACT same label string on both the ingredients and the steps of that part. For a single flat list, set section to null everywhere. An ingredient annotated "(for serving)"/"(для подачі)" or similar STILL belongs to whichever section it is visually listed under in the source — that annotation is not itself a section and does not make the ingredient sectionless.
OUTPUT this exact JSON:
{
  "title": "string",
  "description": "string | null",
  "prepTime": "number | null",
  "cookTime": "number | null",
  "servings": "number | null",
  "category": "Breakfast | Lunch | Dinner | Soup | Salad | Snack | Dessert | Baking | Drink | Other",
  "ingredients": [${ingredientObjectSchema()}],
  "instructions": [{ "order": "number", "instruction": "string", "section": "string | null — same label set used on ingredients; null if no distinct parts", "imageUrl": "string | null" }],
  "imageUrl": "string | null"
}

IMPORTANT: Ukrainian format — ingredients appear as "item — amount unit" (e.g., "Фетучині — 250 г"). Extract item name first, then amount and unit after the dash. Also handle ingredients embedded in step text.

<webpage_content>
${textContent}
</webpage_content>`;
}

// Pasted text is usually an AI-chat answer or a message copied from a chat —
// markdown, emoji and conversational filler around the recipe itself.
export function buildTextPrompt(
  pastedText: string,
  language: RecipeLanguage | null,
): string {
  return `You are a strict recipe data extraction expert. Extract structured recipe data from the <pasted_text>, which a user copied from somewhere — often an AI chat assistant's answer or a messenger post.

${NOT_RECIPE_RULE}

RULES:
- If a field cannot be logically found, output null — never guess or fabricate.
- Ignore conversational filler around the recipe ("Sure! Here's a recipe…", "Enjoy!", follow-up offers), markdown syntax, and emoji.
- If the text holds several recipes, extract only the first complete one.
- ${languageRule(language)}
- Times (prepTime, cookTime) MUST be integers representing minutes (e.g., 1 hour 30 mins -> 90).
- For ingredients: isolate amount, unit, and item name. Convert fractions to decimals (e.g., "1 1/2" -> 1.5, "¼" -> 0.25).
- ${METRIC_UNITS_RULE}
- For servings: if a range is given (e.g., "4-6"), extract the lower bound integer (4). null if not mentioned.
- For instructions: extract in correct order, keep original wording.
- If an ingredient appears without an amount, set amount to null and unit to null — do not invent "1".
- If an ingredient string is not a food item (equipment, paper towels, etc.), omit it from the ingredients array entirely.
- If an ingredient line names several distinct food items joined by a comma or "and", emit one ingredient object PER item. Do not split an either/or choice ("salt or pepper").
- category: pick the single best fit: Breakfast, Lunch, Dinner, Soup, Salad, Snack, Dessert, Baking, Drink, Other. Never null.
- modifiers: choose zero or one modifier per ingredient, only from the provided list. Move the closest matched preparation/state phrase out of item into modifiers, but keep the full original wording in original.
- sections: assign a section only when the recipe clearly has distinct parts (dough vs filling, sauce vs main). Reuse the EXACT same label string on both the ingredients and the steps of that part. For a single flat list, set section to null everywhere.
OUTPUT this exact JSON:
{
  "title": "string",
  "description": "string | null",
  "prepTime": "number | null",
  "cookTime": "number | null",
  "servings": "number | null",
  "category": "Breakfast | Lunch | Dinner | Soup | Salad | Snack | Dessert | Baking | Drink | Other",
  "ingredients": [${ingredientObjectSchema()}],
  "instructions": [{ "order": "number", "instruction": "string", "section": "string | null — same label set used on ingredients; null if no distinct parts" }],
  "imageUrl": null
}

<pasted_text>
${pastedText}
</pasted_text>`;
}

export function buildPhotoPrompt(): string {
  return `You are a recipe extraction expert. Extract a structured recipe from this photo of a handwritten or printed recipe card.

${NOT_RECIPE_RULE}

RULES:
- The recipe may be in any language including Ukrainian, Russian, or English.
- ${LANGUAGE_RULE_BY_SOURCE}
- If the image contains a recipe but some handwriting is unclear, make your best-effort guess.
- times (prepTime, cookTime): extract as integers in minutes (e.g. "1 год 30 хв" → 90). null if not found.
- servings: integer. Default to 4 if not stated.
- category: pick the single best fit from: Breakfast, Lunch, Dinner, Soup, Salad, Snack, Dessert, Baking, Drink, Other. Never null.
- ingredients: isolate amount, unit, and item. Convert fractions to decimals (e.g. "1½" → 1.5, "¼" → 0.25). If no amount, set amount and unit to null. If an ingredient string is not a food item (equipment, paper towels, etc.), omit it from the ingredients array entirely.
- If an ingredient line names several distinct food items joined by a comma or "and" (e.g. "salt, pepper, chicken seasoning"), emit one ingredient object PER item instead of one compound string. Do not split an either/or choice ("salt or pepper") this way — that stays one ingredient.
- ${METRIC_UNITS_RULE}
- instructions: extract steps in correct order. Keep original wording.
- modifiers: choose zero or one modifier per ingredient, only from the provided list. Move the closest matched preparation/state phrase out of item into modifiers, but keep the full original wording in original.
- sections: assign a section only when the recipe clearly has distinct parts (dough vs filling, sauce vs main). Reuse the EXACT same label string on both the ingredients and the steps of that part. For a single flat list, set section to null everywhere. An ingredient annotated "(for serving)"/"(для подачі)" or similar STILL belongs to whichever section it is visually listed under in the source — that annotation is not itself a section and does not make the ingredient sectionless.
- imageUrl: always null (we do not store the photo itself).
- sourceUrl: always null.

Return ONLY valid JSON matching this exact schema:
{
  "title": "string",
  "description": "string | null",
  "prepTime": "integer | null",
  "cookTime": "integer | null",
  "servings": "integer",
  "category": "Breakfast | Lunch | Dinner | Soup | Salad | Snack | Dessert | Baking | Drink | Other",
  "ingredients": [${ingredientObjectSchema()}],
  "instructions": [{ "order": "integer", "instruction": "string", "section": "string | null — same label set used on ingredients; null if no distinct parts", "imageUrl": null }],
  "imageUrl": null,
  "sourceUrl": null
}`;
}

export function buildSocialPrompt(
  content: Pick<SocialContent, "platform" | "caption" | "imageUrls">,
  transcript: string,
  language: RecipeLanguage | null,
): string {
  const captionSection = content.caption
    ? `<caption>
${content.caption}
</caption>

`
    : "";

  const transcriptSection = transcript
    ? `<transcript>
${transcript}
</transcript>

`
    : "";

  const imageSection = content.imageUrls.length
    ? `<post_images>
${content.imageUrls.map((imageUrl) => `- ${imageUrl}`).join("\n")}
</post_images>

`
    : "";

  const sourceNote =
    !transcript && content.caption
      ? "Note: No transcript was available. Extract the recipe from the caption and post images.\n\n"
      : transcript && content.caption
        ? "IMPORTANT: Caption often contains exact ingredient amounts — prioritize it for ingredients. Use transcript for cooking steps.\n\n"
        : "";

  return `Extract a recipe from this ${content.platform} social post.

${NOT_RECIPE_RULE}

${sourceNote}${captionSection}${transcriptSection}${imageSection}Return ONLY valid JSON matching this exact schema:
{
  "title": "string — infer from content if not stated explicitly",
  "description": "string | null",
  "prepTime": "integer minutes | null",
  "cookTime": "integer minutes | null",
  "servings": "integer — lower bound if range | null",
  "category": "one of: Breakfast, Lunch, Dinner, Soup, Salad, Snack, Dessert, Baking, Drink, Other",
  "ingredients": [${ingredientObjectSchema()}],
  "instructions": [{ "order": "integer", "instruction": "string", "section": "string | null — same label set used on ingredients; null if no distinct parts", "imageUrl": null }],
  "imageUrl": null
}

Rules:
- ${languageRule(language)}
- ingredients: use caption amounts if available, transcript as fallback. Fractions to decimals (1½ → 1.5, ¼ → 0.25). If an ingredient string is not a food item (equipment, paper towels, etc.), omit it from the ingredients array entirely.
- If an ingredient line names several distinct food items joined by a comma or "and" (e.g. "salt, pepper, chicken seasoning"), emit one ingredient object PER item instead of one compound string. Do not split an either/or choice ("salt or pepper") this way — that stays one ingredient.
- ${METRIC_UNITS_RULE}
- instructions: from transcript steps. If no transcript, infer logical steps from caption and post image context
- modifiers: choose zero or one modifier per ingredient, only from the provided list. Move the closest matched preparation/state phrase out of item into modifiers, but keep the full original wording in original.
- sections: assign a section only when the recipe clearly has distinct parts (dough vs filling, sauce vs main). Reuse the EXACT same label string on both the ingredients and the steps of that part. For a single flat list, set section to null everywhere. An ingredient annotated "(for serving)"/"(для подачі)" or similar STILL belongs to whichever section it is visually listed under in the source — that annotation is not itself a section and does not make the ingredient sectionless.
- title: infer from what dish is being made
- times: integers in minutes. null if not mentioned
- servings: lower bound if range. null if not mentioned
- category: always pick the closest match, never null
- null for missing fields, never fabricate
- return ONLY the JSON object, no markdown fences`;
}
