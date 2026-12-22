import { describe, expect, it } from "vitest";
import { looksLikeBotCheck } from "../bot-check";

describe("looksLikeBotCheck", () => {
  describe("interstitial pages", () => {
    it.each([
      ["Cloudflare challenge", "<title>Just a moment...</title>"],
      [
        "Cloudflare challenge script",
        '<script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1?ray=1" class="cf-chl-x"></script>',
      ],
      [
        "Cloudflare block page",
        "<title>Attention Required! | Cloudflare</title>",
      ],
      [
        "Cloudflare cookie notice",
        "<p>Enable JavaScript and cookies to continue</p>",
      ],
      ["PerimeterX", '<div id="px-captcha"></div>'],
      [
        "DataDome",
        '<iframe src="https://geo.captcha-delivery.com/captcha/"></iframe>',
      ],
      ["Akamai", "<title>Access Denied</title>"],
    ])("detects a %s", (_name, html) => {
      expect(looksLikeBotCheck(`<html>${html}</html>`)).toBe(true);
    });
  });

  describe("real pages", () => {
    it("passes a recipe page", () => {
      const html =
        "<html><head><title>Banana bread</title></head><body><h1>Banana bread</h1><ul><li>3 bananas</li></ul></body></html>";

      expect(looksLikeBotCheck(html)).toBe(false);
    });

    it("passes a page that embeds a Turnstile widget in its comment form", () => {
      const html =
        '<html><head><title>Banana bread</title><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></head><body><h1>Banana bread</h1></body></html>';

      expect(looksLikeBotCheck(html)).toBe(false);
    });
  });
});
