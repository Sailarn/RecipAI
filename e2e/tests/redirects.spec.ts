import { type APIResponse, expect, test } from "@playwright/test";
import { routes } from "@/lib/routes";

/** The redirect target's path; the Location header may be relative. */
function redirectPath(response: APIResponse): string {
  return new URL(response.headers().location, response.url()).pathname;
}

// Installed apps launch, and shared links point, at these URLs, so a broken
// redirect strands real users. Checked at the HTTP level, without following.
test.describe("entry redirects @smoke", () => {
  test("the legacy /ua prefix moves permanently to /uk", async ({
    request,
  }) => {
    const response = await request.get("/ua/recipes/some-recipe", {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(308);
    expect(redirectPath(response)).toBe(
      routes.recipes.detail("uk", "some-recipe"),
    );
  });

  test("the site root opens the recipe list in the browser's language", async ({
    request,
  }) => {
    const response = await request.get("/", {
      maxRedirects: 0,
      headers: { "accept-language": "uk" },
    });

    expect(response.status()).toBe(307);
    expect(redirectPath(response)).toBe(routes.recipes.list("uk"));
  });

  test("a locale root skips straight to its recipe list", async ({
    request,
  }) => {
    const response = await request.get("/en", { maxRedirects: 0 });

    expect(response.status()).toBe(307);
    expect(redirectPath(response)).toBe(routes.recipes.list("en"));
  });
});
