/**
 * Confirmed ingredients the seed stores, so the pantry picker and recipe
 * ingredient matching have known entries without an AI enrichment run.
 * Slug ids mark them as seeded, like the production vocabulary.
 */
export const SEEDED_INGREDIENTS = {
  tomato: {
    id: "e2e-tomato",
    en: "tomato",
    ua: "помідор",
    category: "vegetable",
    aliasesEn: ["tomatoes"],
    aliasesUa: ["помідори"],
  },
  basil: {
    id: "e2e-basil",
    en: "basil",
    ua: "базилік",
    category: "herb",
    aliasesEn: [],
    aliasesUa: [],
  },
  potato: {
    id: "e2e-potato",
    en: "potato",
    ua: "картопля",
    category: "vegetable",
    aliasesEn: ["potatoes"],
    aliasesUa: ["картоплі"],
  },
} as const;
