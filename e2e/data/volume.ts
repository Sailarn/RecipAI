// The production-sized recipe set (bun run e2e:volume): realistic titles in
// English and Ukrainian, sectioned ingredients and long steps, generated
// deterministically so tests can name any recipe by its index.

const DAY_MS = 24 * 60 * 60 * 1000;

const DISHES = [
  ["Banana bread", "Банановий хліб", "Baking"],
  ["Chicken curry", "Курка карі", "Main"],
  ["Borscht", "Борщ", "Soup"],
  ["Pancakes", "Млинці", "Breakfast"],
  ["Greek salad", "Грецький салат", "Salad"],
  ["Mushroom risotto", "Різото з грибами", "Main"],
  ["Cheesecake", "Чізкейк", "Dessert"],
  ["Lentil soup", "Сочевичний суп", "Soup"],
  ["Varenyky with potato", "Вареники з картоплею", "Main"],
  ["Tomato pasta", "Паста з томатами", "Main"],
] as const;
const VARIANTS = [
  "classic",
  "quick",
  "grandma's",
  "spicy",
  "vegan",
  "weekend",
  "one-pot",
  "holiday",
] as const;
const INGREDIENTS = [
  ["flour", "g"],
  ["eggs", "pcs"],
  ["milk", "ml"],
  ["butter", "g"],
  ["onion", "pcs"],
  ["garlic", "cloves"],
  ["tomatoes", "g"],
  ["potatoes", "g"],
  ["salt", "tsp"],
  ["olive oil", "tbsp"],
  ["sugar", "g"],
  ["chicken thighs", "g"],
  ["rice", "g"],
  ["carrot", "pcs"],
  ["sour cream", "g"],
] as const;

export type VolumeRecipe = {
  id: string;
  title: string;
  category: string;
  servings: number;
  ingredients: Array<{
    item: string;
    amount: number;
    unit: string;
    section: string;
  }>;
  steps: Array<{ instruction: string; section: string }>;
  createdAt: string;
};

/** Mulberry32: the same seed gives the same recipes on every machine. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function volumeTitle(index: number): string {
  const [english, ukrainian] = DISHES[index % DISHES.length];
  const variant = VARIANTS[Math.floor(index / DISHES.length) % VARIANTS.length];
  const base = index % 3 === 0 ? ukrainian : `${variant} ${english}`;
  return `${base} #${index + 1}`;
}

export function generateVolumeRecipes(count: number): VolumeRecipe[] {
  const random = seededRandom(20261222);
  const now = Date.now();
  return Array.from({ length: count }, (_, index) => {
    const [, , category] = DISHES[index % DISHES.length];
    const ingredientCount = 6 + Math.floor(random() * 14);
    const stepCount = 4 + Math.floor(random() * 8);
    return {
      id: `e2e-volume-${String(index + 1).padStart(4, "0")}`,
      title: volumeTitle(index),
      category,
      servings: 2 + Math.floor(random() * 6),
      ingredients: Array.from({ length: ingredientCount }, (_, position) => {
        const [item, unit] =
          INGREDIENTS[Math.floor(random() * INGREDIENTS.length)];
        return {
          item,
          amount: Math.round(random() * 500) + 1,
          unit,
          section: position < ingredientCount / 2 ? "Base" : "Topping",
        };
      }),
      steps: Array.from({ length: stepCount }, (_, position) => ({
        instruction: `Step ${position + 1}: combine the ingredients for the ${volumeTitle(index).toLowerCase()} and cook over medium heat for ${5 + Math.floor(random() * 25)} minutes, stirring now and then so nothing catches on the bottom of the pan.`,
        section: position < stepCount / 2 ? "Base" : "Topping",
      })),
      createdAt: new Date(now - index * DAY_MS).toISOString(),
    };
  });
}
