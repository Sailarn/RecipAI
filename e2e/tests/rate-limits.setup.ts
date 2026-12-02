import { test as setup } from "@playwright/test";
import Redis from "ioredis";

// The app's rate limits count per IP and per user in Redis, and every test
// comes from the same IP and account. Clearing the counters at the start of a
// run keeps repeated local runs from tripping the 15-imports-per-hour guest
// limit. The e2e Redis is a throwaway container, so flushing it is safe.
const E2E_REDIS_URL = process.env.E2E_REDIS_URL ?? "redis://localhost:63799";

setup("reset rate-limit counters", async () => {
  const host = new URL(E2E_REDIS_URL).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing to flush a non-local Redis at "${host}".`);
  }
  const redis = new Redis(E2E_REDIS_URL);
  try {
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }
});
