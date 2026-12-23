import {
  BOT_CHECK_ERROR,
  looksLikeBotCheck,
  ScrapeBlockedError,
} from "./bot-check";

// What scrape.do answers when the site turned its proxies away.
const BLOCKED_STATUSES = new Set([403, 502]);

async function requestPage(url: string, mode: string): Promise<string> {
  const token = process.env.SCRAPE_DO_TOKEN;
  if (!token) throw new Error("SCRAPE_DO_TOKEN not configured");

  // HTTPS: the token travels in the query string.
  const scrapeUrl = `https://api.scrape.do/?token=${token}&url=${encodeURIComponent(url)}&${mode}`;

  const response = await fetch(scrapeUrl, {
    method: "GET",
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  });

  if (!response.ok) {
    const message = `scrape.do error: ${response.statusText}`;
    throw BLOCKED_STATUSES.has(response.status)
      ? new ScrapeBlockedError(message)
      : new Error(message);
  }

  const html = await response.text();
  if (looksLikeBotCheck(html)) {
    throw new ScrapeBlockedError(`scrape.do ${BOT_CHECK_ERROR}`);
  }
  return html;
}

/** Datacenter proxy with browser rendering: 5 credits. */
export function fetchHtmlWithScrapeDo(url: string): Promise<string> {
  return requestPage(url, "render=true");
}

/**
 * Residential proxy, which bot protection rarely challenges: 10 credits. Not
 * rendered (that would cost 25), so a page built in the browser comes back thin.
 */
export function fetchHtmlWithScrapeDoPremium(url: string): Promise<string> {
  return requestPage(url, "super=true");
}
