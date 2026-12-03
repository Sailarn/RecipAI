/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { LOCALE_COOKIE_NAME, rememberLocale } from "../locale-cookie";

describe("rememberLocale", () => {
  afterEach(() => {
    // biome-ignore lint/suspicious/noDocumentCookie: clears the cookie under test
    document.cookie = `${LOCALE_COOKIE_NAME}=; path=/; max-age=0`;
  });

  it("stores the locale in the cookie the middleware reads", () => {
    rememberLocale("uk");

    expect(document.cookie).toContain(`${LOCALE_COOKIE_NAME}=uk`);
  });

  it("replaces an earlier choice", () => {
    rememberLocale("uk");

    rememberLocale("en");

    expect(document.cookie).toContain(`${LOCALE_COOKIE_NAME}=en`);
    expect(document.cookie).not.toContain(`${LOCALE_COOKIE_NAME}=uk`);
  });
});
