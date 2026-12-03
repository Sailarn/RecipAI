import type { Locale } from "./config";

/** The cookie next-intl's middleware reads to pick a locale for `/`. */
export const LOCALE_COOKIE_NAME = "NEXT_LOCALE";

/** A language choice outlives the browser session. */
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * Store the locale the user picked. Switching language is a client-side
 * navigation, which never lets the middleware set the cookie, so the next
 * visit to `/` would otherwise fall back to the browser language.
 */
export function rememberLocale(locale: Locale): void {
  // biome-ignore lint/suspicious/noDocumentCookie: the middleware reads this cookie server-side
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}
