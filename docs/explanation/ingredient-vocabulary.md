# Ingredient Vocabulary

How parsed ingredient strings are matched to a shared canonical vocabulary — local fuzzy matching, server-side embeddings, pgvector search, and AI enrichment.

---

## Why a vocabulary

A parsed recipe arrives with free-text ingredient strings ("2 tbsp соєвого соусу", "soy sauce, to taste"). To power pantry matching, ingredient filters, and bilingual display (EN/UA), each string is resolved to a **canonical vocabulary entry**. The recipe stores the result as `canonicalIngredientIds` (plus `unrecognizedIngredients` for strings that can't be matched).

The vocabulary itself is the `ingredients` table — global, shared across all users, in both stores (Dexie locally, Postgres remotely). Each entry has `en`, `ua`, a category, alias arrays in both languages, and a status:

| Status | Meaning |
|---|---|
| `confirmed` | Curated or AI-enriched — participates in matching |
| `provisional` | Just created from an unmatched string — raw text, no aliases yet |
| `failed` | AI enrichment gave up (or the string isn't food) |

The initial dataset was curated JSON, seeded into Postgres once. That tooling no longer lives in this repo — per this project's "no one-off scripts committed" rule, vocabulary curation and backfill tooling now live in the separate `RecipAI-Admin` repo (`steps/vocab/`).

The confirmed vocabulary is also the **only** thing users can pick from when adding ingredients by hand — both the pantry and the recipe form select from it through the shared `components/ingredient-picker/` (no free-text entry). See [Curated ingredient input](decisions.md#curated-ingredient-input-tap-dont-type). Parsing still produces free-text strings, which is what the rest of this page is about.

---

## The matching pipeline (`lib/parse-recipe/normalize-ingredients.ts`)

`normalizeRecipeIngredients(recipeId, ingredients)` runs each string through four stages, cheapest first:

```mermaid
graph TD
    A[Ingredient string] --> B{Null pattern?<br/>to taste, за смаком, …}
    B -->|yes| U[unrecognizedIngredients]
    B -->|no| C{Fuse.js fuzzy match<br/>en + ua + aliases}
    C -->|hit| ID[canonicalIngredientIds]
    C -->|miss| D{Server embed-match<br/>pgvector top-2}
    D -->|hit| ID
    D -->|miss| E[Create provisional entry]
    E --> F[AI enrichment - signed-in only]
    E --> ID
```

**1. Null patterns.** Phrases like "to taste" / "за смаком" / "for garnish" are not ingredients — they go straight to `unrecognizedIngredients`.

**2. Fuse.js fuzzy match** (`lib/parse-recipe/vocab-match.ts`, `matchVocabId`). A Fuse index (threshold 0.2) is built over every confirmed entry's `en`, `ua`, and both alias arrays, from the **local Dexie copy** of the vocabulary. Each parsed ingredient also carries an AI-normalized English head (`en`, e.g. "shredded mozzarella" → "mozzarella"), which is matched **first** — sidestepping modifier dilution and cross-lingual misses — then the raw `item`, then the `ua` hint. Parenthesised text is stripped first. If the full string misses, each token longer than 3 chars is tried individually — handling phrases like "кетчупу Торчин для дітей" → "кетчупу" → ketchup — with a guard that the matched alias is at most 2 words, so a common word can't hit a long alias phrase.

**3. Embedding match.** Fuse misses are batched to `POST /api/ingredients/embed-match`. The server embeds each query (the normalized `en` head when supplied, else `item`) through the configured provider chain, then asks Postgres for the two nearest confirmed vocabulary vectors using pgvector cosine distance. A match is accepted only when the best similarity is **≥ 0.88** and leads the runner-up by **≥ 0.02** — ambiguous matches fall through rather than guess. These values are calibrated for `multilingual-e5-small`; the matcher comment in `lib/db/vocab-vector-search.ts` records the rationale, while the one-off calibration probe remains untracked. If every embedding provider is unavailable, the route returns HTTP 200 with `degraded: true` and null matches so normalization continues through provisional creation.

**4. Provisional + enrichment.** Anything still unmatched becomes a new provisional entry (deduplicated by raw text), written to Dexie immediately and upserted to Postgres via `POST /api/ingredients`. In parallel, `POST /api/ingredients/enrich` asks the AI to fill in the canonical name, Ukrainian translation, category, and aliases. The route confirms that enriched row first with a nullable embedding, then best-effort computes and persists its `passage:` vector through the same provider chain. An embedding compute or write failure therefore cannot reject enrichment; the confirmed row keeps a null vector so a later repair pass can find it. Before confirming, the route drops every enriched alias that is already another confirmed entry's name or alias (case-insensitive), and the prompt forbids broader-category aliases. Exact alias containment wins outright in step 2, so one generic alias is enough to steal matches: an AI-enriched "elbow macaroni" once carried "pasta", "макарони" and "паста", and since "паста" also means *paste*, "Паста том ям" (Tom Yum paste) matched the macaroni.

The result is written to the recipe (`canonicalIngredientIds`, `unrecognizedIngredients`) in Dexie and fire-and-forget synced to Postgres.

### When it runs

- On every recipe save — both the edit-form path (`components/recipe-form/use-recipe-save.ts`) and the direct parse-save path (`lib/db/save-parsed-recipe.ts`).
- On startup as a backfill — `useNormalizeOnStartup` (`lib/hooks/use-normalize-on-startup.ts`) re-normalizes any recipe that has ingredients but no `canonicalIngredientIds` yet (e.g. saved before this feature existed, or while matching was unavailable).

---

## Server-side embedding and vector search

The browser no longer downloads or runs an embedding model. `lib/embed/` owns an ordered provider chain configured through `EMBED_PROVIDERS`:

- `local` loads `Xenova/multilingual-e5-small` in-process through `@huggingface/transformers`. The abandoned Pi host used this provider.
- `hf` calls the Hugging Face Inference API (`lib/embed/hf-provider.ts`) for `intfloat/multilingual-e5-small`, the model `Xenova/multilingual-e5-small` is exported from, with `HF_TOKEN`. Same model, so the stored vectors and the match thresholds stay valid; the model is fixed in code for that reason. The answer is mean-pooled if it comes per token and L2-normalized like the local provider's.
- `http:<base-url>` calls `<base-url>/api/embed` with `EMBED_SHARED_SECRET`. Vercel's `EMBED_PROVIDERS` still points only at the abandoned Pi through the Cloudflare Tunnel. So on Vercel until it is switched to `hf`, every embedding call fails: embed-match always returns the degraded response, and newly enriched rows keep a null vector.
- Providers are tried in order. Each HTTP provider has a 10-second timeout; failures are logged before the chain advances.
- Every provider in one chain must serve the same model. A provider of another model would need every vocabulary row re-embedded and the thresholds in `lib/db/vocab-vector-search.ts` re-calibrated, since vectors of different models can't be compared.
- If the chain is exhausted, `EmbedUnavailable` produces the explicit degraded normalization path described above.

E5 prefixes remain strict: parsed ingredient strings use `query:`, while confirmed vocabulary names use `passage:`. Both produce normalized 384-dimensional vectors in the same vector space.

### Vector storage

Vocabulary embeddings live only in Postgres, in `ingredients.embedding` (`vector(384)`). `GET /api/ingredients` deliberately omits them, so the device sync contains names, aliases, categories, and statuses but not vectors. The optional Dexie `VocabularyIngredient.embedding` property is dormant and retained only to avoid a client schema migration.

`nearestVocab` performs an exact top-two pgvector search over confirmed, non-null rows. The `<=>` operator returns cosine **distance**, so the query converts it to similarity with `1 - distance` before applying the `0.88` threshold and `0.02` runner-up gap. No ANN index is needed at the current vocabulary size.

---

## Signed-in vs anonymous

| Capability | Anonymous | Signed in |
|---|---|---|
| Vocabulary in Dexie (Fuse matching) | ✓ — pulled on startup via public `GET /api/ingredients` | ✓ delta-synced via the same route |
| Server embedding matching | ✓ — public `embed-match` route | ✓ |
| Provisional creation (local) | ✓ | ✓ |
| Provisional upsert to server | ✗ | ✓ |
| AI enrichment + passage embedding | ✗ | ✓ (and stuck provisionals retry on login) |

The vocab pull runs for everyone on startup (`useVocabSync` in `client-shell`), so anonymous users get local Fuse matching and can use the public server embed-match route. What they still miss is server-side persistence of the provisionals they create and AI enrichment of new entries — those stay login-gated. The full rationale is in [Local Storage & Sync](local-storage-and-sync.md#ingredient-vocabulary-stays-local-for-anonymous-users).

## Fixing or merging vocabulary rows

Vocabulary rows are shared by every user, and devices delta-sync them by `updated_at` — so a **fix** (a corrected `ua`, `en` casing) only needs an `UPDATE … SET updated_at = now()` and reaches devices on their next pull. A **merge** (folding a duplicate into its canonical row) does not: the delta pull never deletes, so devices keep the merged-away row and can keep matching against it. A merge therefore takes two steps, in order:

1. The server-side merge (a reviewed `scripts/local/` script): carry the duplicate's `en`/aliases into the canonical row's aliases, repoint `recipes.canonical_ingredient_ids` and `pantry.ingredient_id` (dropping a user's duplicate pantry row when they already stock the canonical one — the `(user_id, ingredient_id)` index forbids both), then delete the duplicate.
2. A release that bumps the `vocabReconciled_v<N>` key in `lib/db/reconcile-vocab.ts`, so every device clears its vocab, re-pulls it and re-resolves, once, only the recipes that still point at an id the fresh vocab no longer has. The server-side merge repoints its own recipe rows, so most recipes need nothing. Re-resolving every recipe instead runs one network round-trip, one list re-render and one sync push per recipe, which kept a phone with 125 recipes lagging for about 10 minutes after v2.29.0.

New rows come from `POST /api/ingredients/enrich`, whose prompt carries the known look-alike pairs (chives ≠ dill, cumin ≠ caraway) and keeps acronyms upper-case — extend that list when an audit finds a new confusion.
