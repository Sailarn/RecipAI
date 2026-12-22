import { afterEach, describe, expect, it, vi } from "vitest";
import { parseProviders } from "../index";

const CREDENTIALS = { sharedSecret: "secret", hfToken: "hf-test-token" };

afterEach(() => vi.unstubAllEnvs());

describe("parseProviders", () => {
  it("builds a local provider from 'local'", () => {
    const providers = parseProviders("local", CREDENTIALS);

    expect(providers.map((provider) => provider.name)).toEqual(["local"]);
  });

  it("builds ordered http providers from a comma list", () => {
    const providers = parseProviders(
      "http:https://a.example,http:https://b.example",
      CREDENTIALS,
    );

    expect(providers.map((provider) => provider.name)).toEqual([
      "http:https://a.example",
      "http:https://b.example",
    ]);
  });

  it("builds the Hugging Face provider from 'hf', in chain order", () => {
    const providers = parseProviders("hf,local", CREDENTIALS);

    expect(providers.map((provider) => provider.name)).toEqual(["hf", "local"]);
  });

  it("rejects an unknown provider", () => {
    expect(() => parseProviders("gemini", CREDENTIALS)).toThrow(
      "Unknown embed provider: gemini",
    );
  });

  it("returns no providers for an empty config", () => {
    expect(parseProviders("", CREDENTIALS)).toEqual([]);
  });
});
