import { describe, expect, it } from "vitest";
import { readEnqueueFailure } from "../enqueue-failure";

const NOW = Date.parse("2026-12-03T14:00:00.000Z");

function rateLimitedResponse(body: object, retryAfter?: string) {
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: retryAfter ? { "Retry-After": retryAfter } : undefined,
  });
}

describe("readEnqueueFailure", () => {
  it("reads the quota and the reset time from a 429", async () => {
    const response = rateLimitedResponse(
      { error: "Too many requests", limit: 15, windowSeconds: 7200 },
      "1200",
    );

    const failure = await readEnqueueFailure(response, NOW);

    expect(failure).toEqual({
      kind: "rateLimited",
      limit: 15,
      windowHours: 2,
      retryAt: new Date(NOW + 1200 * 1000),
    });
  });

  it("still reports a rate limit when the 429 lacks the details", async () => {
    const response = rateLimitedResponse({ error: "Too many requests" });

    const failure = await readEnqueueFailure(response, NOW);

    expect(failure).toEqual({ kind: "rateLimitedNoDetails" });
  });

  it("reports a rate limit when the 429 body isn't JSON", async () => {
    const response = new Response("Too many", { status: 429 });

    const failure = await readEnqueueFailure(response, NOW);

    expect(failure).toEqual({ kind: "rateLimitedNoDetails" });
  });

  it("reports any other status as the server failing", async () => {
    const response = new Response(null, { status: 500 });

    const failure = await readEnqueueFailure(response, NOW);

    expect(failure).toEqual({ kind: "serverFailed" });
  });
});
