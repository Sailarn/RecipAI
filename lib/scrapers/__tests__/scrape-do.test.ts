import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchHtmlWithScrapeDo } from "../scrape-do";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SCRAPE_DO_TOKEN", "test-token");
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fetchHtmlWithScrapeDo", () => {
  it("calls the API over HTTPS with the encoded target URL", async () => {
    fetchMock.mockResolvedValue(new Response("<html>recipe</html>"));

    await fetchHtmlWithScrapeDo("https://site.test/r?a=1");

    const [calledUrl] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(
      "https://api.scrape.do/?token=test-token&url=https%3A%2F%2Fsite.test%2Fr%3Fa%3D1&render=true",
    );
  });

  it("returns the page HTML", async () => {
    fetchMock.mockResolvedValue(new Response("<html>recipe</html>"));

    await expect(fetchHtmlWithScrapeDo("https://site.test/r")).resolves.toBe(
      "<html>recipe</html>",
    );
  });

  describe("failures", () => {
    it("throws without a token", async () => {
      vi.stubEnv("SCRAPE_DO_TOKEN", "");

      await expect(
        fetchHtmlWithScrapeDo("https://site.test/r"),
      ).rejects.toThrow("SCRAPE_DO_TOKEN not configured");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("throws on an error status", async () => {
      fetchMock.mockResolvedValue(
        new Response("", { status: 502, statusText: "Bad Gateway" }),
      );

      await expect(
        fetchHtmlWithScrapeDo("https://site.test/r"),
      ).rejects.toThrow("scrape.do error: Bad Gateway");
    });

    it("throws when the site served a bot check instead of the page", async () => {
      fetchMock.mockResolvedValue(
        new Response("<html><title>Just a moment...</title></html>"),
      );

      await expect(
        fetchHtmlWithScrapeDo("https://site.test/r"),
      ).rejects.toThrow("scrape.do returned a bot check page");
    });
  });
});
