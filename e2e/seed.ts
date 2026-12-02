/**
 * Seeds the throwaway e2e database with the test account and the finished
 * parses that let import tests hit the parse cache instead of the AI.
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
import { parseJobs } from "@/db/schema/parse-jobs";
import { PARSE_JOB_STATUS } from "@/lib/db/schema";
import { normalizeSourceUrl } from "@/lib/parse-recipe/normalize-url";
import { PARSER_VERSION } from "@/lib/parse-recipe/parser-version";
import { CACHED_PARSES, cachedParseResult } from "./data/parsed-recipes";
import { TEST_USER } from "./data/users";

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

async function seedTestUser(): Promise<void> {
  const now = new Date();
  await db
    .insert(user)
    .values({
      id: TEST_USER.id,
      name: TEST_USER.name,
      email: TEST_USER.email,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const passwordHash = await hashPassword(TEST_USER.password);
  await db
    .insert(account)
    .values({
      id: `${TEST_USER.id}-credential`,
      accountId: TEST_USER.id,
      providerId: "credential",
      userId: TEST_USER.id,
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

assertLocalDatabase();
await seedTestUser();
await seedCachedParses();
process.stdout.write(`Seeded e2e user ${TEST_USER.email} and cached parses.\n`);
process.exit(0);
