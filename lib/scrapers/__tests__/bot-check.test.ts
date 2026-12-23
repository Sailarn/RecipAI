import { describe, expect, it } from "vitest";
import { looksLikeBotCheck } from "../bot-check";

describe("looksLikeBotCheck", () => {
  describe("interstitial pages", () => {
    it.each([
      ["Cloudflare challenge", "<title>Just a moment...</title>"],
      [
        "Cloudflare challenge script",
        '<script>window._cf_chl_opt = {cvId: "3", cType: "managed"};</script>',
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

    // klopotenko.com: once a scraper's browser renders the comment form's
    // widget, its hidden input carries a "cf-chl-widget-" id.
    it("passes a page whose Turnstile widget has been rendered", () => {
      const html =
        '<html><head><title>Лазанья</title></head><body><h1>Лазанья</h1><input type="hidden" name="cf-turnstile-response" id="cf-chl-widget-6qeaw_response"></body></html>';

      expect(looksLikeBotCheck(html)).toBe(false);
    });
  });
});
