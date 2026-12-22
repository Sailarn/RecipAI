import { afterEach, describe, expect, it, vi } from "vitest";
import { HF_EMBED_MODEL, makeHfProvider } from "../hf-provider";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function answer(body: unknown, status = 200) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe("makeHfProvider", () => {
  it("asks for the e5 model with the e5 prefix and the token", async () => {
    const fetchMock = answer([[3, 4]]);

    await makeHfProvider("hf-test-token").embed(["garlic"], "passage");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://router.huggingface.co/hf-inference/models/${HF_EMBED_MODEL}/pipeline/feature-extraction`,
    );
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer hf-test-token");
    expect(JSON.parse(init?.body as string)).toEqual({
      inputs: ["passage: garlic"],
    });
  });

  it("returns one normalized vector per input", async () => {
    answer([
      [3, 4],
      [0, 2],
    ]);

    const vectors = await makeHfProvider("token").embed(
      ["salt", "basil"],
      "query",
    );

    expect(vectors).toEqual([
      [0.6, 0.8],
      [0, 1],
    ]);
  });

  it("mean-pools a per-token answer before normalizing", async () => {
    answer([
      [
        [2, 0],
        [4, 0],
      ],
    ]);

    const vectors = await makeHfProvider("token").embed(["salt"], "query");

    expect(vectors).toEqual([[1, 0]]);
  });

  it("passes an unexpected answer through for the chain to reject", async () => {
    answer({ error: "Model is loading" });

    const vectors = await makeHfProvider("token").embed(["salt"], "query");

    expect(vectors).toEqual({ error: "Model is loading" });
  });

  it("throws on a non-OK response", async () => {
    answer({ error: "Unauthorized" }, 401);

    await expect(
      makeHfProvider("token").embed(["salt"], "query"),
    ).rejects.toThrow("Hugging Face returned 401");
  });

  it("throws without calling out when no token is set", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(makeHfProvider("").embed(["salt"], "query")).rejects.toThrow(
      "HF_TOKEN is not set",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts and throws when the API exceeds the timeout", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          (init as RequestInit).signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );

    const pending = makeHfProvider("token").embed(["salt"], "query");
    const assertion = expect(pending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);

    await assertion;
  });
});
