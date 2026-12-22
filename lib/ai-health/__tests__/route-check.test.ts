import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { callDeepSeekJson, callGeminiJson, callOpenAiJson } from "@/lib/ai";
import { GROQ_MAX_BYTES, transcribeWithGroq } from "@/lib/transcribe/groq";
import {
  buildProbes,
  formatReport,
  HEALTH_CHECK_PROMPT,
  missingKeywords,
  runRouteCheck,
} from "../route-check";

vi.mock("@/lib/ai", () => ({
  INGREDIENT_MODEL_CHAIN: ["gemini-lite-test", "gemini-flash-test"],
  callGeminiJson: vi.fn(),
  callDeepSeekJson: vi.fn(),
  callOpenAiJson: vi.fn(),
}));
vi.mock("@/lib/transcribe/groq", () => ({
  GROQ_MAX_BYTES: 24 * 1024 * 1024,
  transcribeWithGroq: vi.fn(),
}));

const AUDIO = new ArrayBuffer(8);
const GOOD_TRANSCRIPT =
  "Mix two cups of flour with one egg and a pinch of salt, then bake for twenty minutes.";

function mockHealthyProviders() {
  vi.mocked(callGeminiJson).mockResolvedValue({ ok: true });
  vi.mocked(callDeepSeekJson).mockResolvedValue({ ok: true });
  vi.mocked(callOpenAiJson).mockResolvedValue({ ok: true });
  vi.mocked(transcribeWithGroq).mockResolvedValue(GOOD_TRANSCRIPT);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ai route check", () => {
  describe("healthy providers", () => {
    it("passes every provider", async () => {
      mockHealthyProviders();

      const results = await runRouteCheck(buildProbes(AUDIO));

      expect(results.map((result) => [result.provider, result.ok])).toEqual([
        ["gemini", true],
        ["deepseek", true],
        ["openai", true],
        ["groq", true],
      ]);
    });

    it("calls Gemini once with the lead ingredient model and the marked prompt", async () => {
      mockHealthyProviders();

      await runRouteCheck(buildProbes(AUDIO));

      expect(callGeminiJson).toHaveBeenCalledTimes(1);
      expect(callGeminiJson).toHaveBeenCalledWith(
        "gemini-lite-test",
        HEALTH_CHECK_PROMPT,
      );
      expect(HEALTH_CHECK_PROMPT).toContain("health check, not a user request");
    });

    it("sends the fixture to Groq as audio", async () => {
      mockHealthyProviders();

      await runRouteCheck(buildProbes(AUDIO));

      expect(transcribeWithGroq).toHaveBeenCalledWith(AUDIO, true);
    });
  });

  describe("failures", () => {
    it("fails a provider whose reply is not ok and still checks the rest", async () => {
      mockHealthyProviders();
      vi.mocked(callDeepSeekJson).mockResolvedValue({ ok: false });
      vi.mocked(callOpenAiJson).mockRejectedValue(
        new Error("OpenAI error: 401"),
      );

      const results = await runRouteCheck(buildProbes(AUDIO));

      const failed = results.filter((result) => !result.ok);
      expect(failed.map((result) => result.provider)).toEqual([
        "deepseek",
        "openai",
      ]);
      expect(failed[1].detail).toBe("OpenAI error: 401");
      expect(results).toHaveLength(4);
    });

    it("fails Groq when the transcript lacks a keyword", async () => {
      mockHealthyProviders();
      vi.mocked(transcribeWithGroq).mockResolvedValue("Mix flour with an egg.");

      const results = await runRouteCheck(buildProbes(AUDIO));

      const groq = results.filter((result) => result.provider === "groq");
      expect(groq[0].ok).toBe(false);
      expect(groq[0].detail).toContain("lacks salt");
    });
  });

  describe("missingKeywords", () => {
    it("ignores case", () => {
      expect(missingKeywords("FLOUR, Egg and Salt")).toEqual([]);
    });
  });

  describe("formatReport", () => {
    it("renders one table row per provider", () => {
      const report = formatReport([
        { provider: "gemini", ok: true, ms: 812, detail: "replied ok" },
        { provider: "groq", ok: false, ms: 90, detail: "a | b" },
      ]);

      expect(report.split("\n")).toEqual([
        "| Provider | Result | Time | Detail |",
        "|---|---|---|---|",
        "| gemini | ok | 812 ms | replied ok |",
        "| groq | FAILED | 90 ms | a / b |",
      ]);
    });
  });

  describe("fixture clip", () => {
    it("is a small mp3 Groq accepts", () => {
      const clip = readFileSync(join(__dirname, "../fixtures/recipe-line.mp3"));

      expect(clip.byteLength).toBeLessThan(GROQ_MAX_BYTES);
      expect(clip.subarray(0, 3).toString("latin1")).toBe("ID3");
    });
  });
});
