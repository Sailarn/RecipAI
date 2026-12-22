// Markers of the interstitial a bot-protection service serves instead of the
// page: Cloudflare's "Just a moment..." challenge and its block page, and the
// equivalents from PerimeterX, DataDome and Akamai. A scraper that comes back
// with one of these hasn't read the page, even though it got plenty of HTML,
// so it must count as a failure (and let the next scraper try). Only markers
// that appear on the interstitial itself: a normal page can embed a Turnstile
// widget (challenges.cloudflare.com), so that host is not one of them.
const BOT_CHECK_MARKERS = [
  "<title>Just a moment...</title>",
  "cf-chl-",
  "<title>Attention Required! | Cloudflare</title>",
  "Enable JavaScript and cookies to continue",
  "px-captcha",
  "captcha-delivery.com",
  "<title>Access Denied</title>",
];

/** The thrown message names a bot check, so friendlyParseError can map it. */
export const BOT_CHECK_ERROR = "returned a bot check page";

export function looksLikeBotCheck(html: string): boolean {
  return BOT_CHECK_MARKERS.some((marker) => html.includes(marker));
}
