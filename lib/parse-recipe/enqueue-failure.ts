const SECONDS_PER_HOUR = 60 * 60;
const TOO_MANY_REQUESTS = 429;

/** A rate-limit window in hours, as the limit messages state it. */
export function windowHours(windowSeconds: number): number {
  return windowSeconds / SECONDS_PER_HOUR;
}

/** Why the server refused to queue an import, as the import page explains it. */
export type EnqueueFailure =
  | { kind: "rateLimited"; limit: number; windowHours: number; retryAt: Date }
  | { kind: "rateLimitedNoDetails" }
  | { kind: "serverFailed" };

interface RateLimitBody {
  limit?: unknown;
  windowSeconds?: unknown;
}

async function readRateLimitBody(response: Response): Promise<RateLimitBody> {
  try {
    return (await response.json()) as RateLimitBody;
  } catch {
    return {};
  }
}

/**
 * Read a failed enqueue response. A 429 carries the quota in its body (from
 * the server's rate-limit config) and the reset in Retry-After, so the page
 * can name both without its own copy of the numbers.
 */
export async function readEnqueueFailure(
  response: Response,
  now: number = Date.now(),
): Promise<EnqueueFailure> {
  if (response.status !== TOO_MANY_REQUESTS) return { kind: "serverFailed" };

  const { limit, windowSeconds } = await readRateLimitBody(response);
  const retryAfterSeconds = Number(response.headers.get("Retry-After"));
  if (
    typeof limit !== "number" ||
    typeof windowSeconds !== "number" ||
    !(retryAfterSeconds > 0)
  ) {
    return { kind: "rateLimitedNoDetails" };
  }
  return {
    kind: "rateLimited",
    limit,
    windowHours: windowHours(windowSeconds),
    retryAt: new Date(now + retryAfterSeconds * 1000),
  };
}
