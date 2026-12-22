/**
 * Seeds the throwaway e2e database with the test accounts, the finished
 * parses that let import tests hit the parse cache instead of the AI, and a
 * few confirmed ingredients for the pantry.
 *
 *   bun run e2e:seed
 *
 * Idempotent. Runs with NODE_ENV=test, so Bun loads .env.test and never
 * .env.local; the host check below is a second guard, because the only real
 * database is production.
 */
import { hashPassword } from "better-auth/crypto";
import { db } from "@/db";
import { account, user } from "@/db/schema/auth";
import { ingredients } from "@/db/schema/ingredients";
import { parseJobs } from "@/db/schema/parse-jobs";
import { INGREDIENT_STATUS, PARSE_JOB_STATUS } from "@/lib/db/schema";
import { normalizeSourceUrl } from "@/lib/parse-recipe/normalize-url";
import { PARSER_VERSION } from "@/lib/parse-recipe/parser-version";
import { CACHED_PARSES, cachedParseResult } from "./data/parsed-recipes";
import { TEST_ACCOUNTS, type TestAccount } from "./data/users";
import { SEEDED_INGREDIENTS } from "./data/vocabulary";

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

async function seedUser(testUser: TestAccount): Promise<void> {
  const now = new Date();
  await db
    .insert(user)
    .values({
      id: testUser.id,
      name: testUser.name,
      email: testUser.email,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const passwordHash = await hashPassword(testUser.password);
  await db
    .insert(account)
    .values({
      id: `${testUser.id}-credential`,
      accountId: testUser.id,
      providerId: "credential",
      userId: testUser.id,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: account.id,
      set: { password: passwordHash, updatedAt: now },
    });
}

async function seedCachedParses(): Promise<void> {
  for (const { jobId, url } of Object.values(CACHED_PARSES)) {
    const row = {
      url,
      normalizedUrl: normalizeSourceUrl(url),
      parserVersion: PARSER_VERSION,
      status: PARSE_JOB_STATUS.DONE,
      result: cachedParseResult(url),
    };
    await db
      .insert(parseJobs)
      .values({ id: jobId, ...row })
      .onConflictDoUpdate({ target: parseJobs.id, set: row });
  }
}

async function seedVocabulary(): Promise<void> {
  for (const { id, ...entry } of Object.values(SEEDED_INGREDIENTS)) {
    const row = {
      ...entry,
      aliasesEn: [...entry.aliasesEn],
      aliasesUa: [...entry.aliasesUa],
      status: INGREDIENT_STATUS.CONFIRMED,
      updatedAt: new Date(),
    };
    await db
      .insert(ingredients)
      .values({ id, ...row })
      .onConflictDoUpdate({ target: ingredients.id, set: row });
  }
}

assertLocalDatabase();
for (const account of TEST_ACCOUNTS) await seedUser(account);
await seedCachedParses();
await seedVocabulary();
process.stdout.write("Seeded the e2e users, cached parses and vocabulary.\n");
process.exit(0);
