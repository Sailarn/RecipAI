/**
 * The e2e build has no AI keys (.env.test), so a route that calls a model
 * fails there. With E2E_FAKE_AI=true such a route answers deterministically
 * instead, and the suite still runs the real route and its database writes
 * without a paid call. On Vercel (the only host, production and previews) the
 * flag is ignored. NODE_ENV can't tell the two apart: `next start` runs the
 * e2e build as "production" too.
 */
export function isFakeAiEnabled(): boolean {
  return process.env.E2E_FAKE_AI === "true" && !process.env.VERCEL;
}

/** A confirmed ingredient named after the text the user typed. */
export function fakeIngredientEnrichment(
  rawText: string,
): Record<string, unknown> {
  const name = rawText.trim().toLowerCase();
  return {
    en: name,
    ua: name,
    category: "other",
    aliasesEn: [],
    aliasesUa: [],
  };
}
