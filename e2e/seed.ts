/**
 * Seeds the throwaway e2e database with the test account.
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

assertLocalDatabase();
await seedTestUser();
process.stdout.write(`Seeded e2e user ${TEST_USER.email}.\n`);
process.exit(0);
