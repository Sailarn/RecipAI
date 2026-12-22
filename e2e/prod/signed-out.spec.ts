import { expect, test } from "@playwright/test";
import { api, routes } from "@/lib/routes";

const LOCALE = "en";

type ManifestIcon = { src: string; sizes: string };

test.describe("production, signed out", () => {
  test("serves the expected build", async ({ request }) => {
    const response = await request.get(api.build);

    expect(response.ok()).toBe(true);
    const { buildId } = await response.json();
    const expected = process.env.EXPECTED_BUILD_ID;
    if (expected) {
      expect(buildId).toBe(expected);
    } else {
      expect(buildId).toMatch(/^[0-9a-f]{12}$/);
    }
  });

  for (const path of [
    routes.recipes.list(LOCALE),
    routes.pantry(LOCALE),
    routes.profile(LOCALE),
  ]) {
    test(`page ${path} loads with the bottom navigation`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.ok()).toBe(true);
      await expect(page.getByRole("navigation").first()).toBeVisible();
    });
  }

  test("the manifest and its icons load", async ({ page }) => {
    await page.goto(routes.recipes.list(LOCALE));
    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");

    const response = await page.request.get(manifestHref ?? "");
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest.short_name).toBe("RecipAI");
    for (const icon of manifest.icons as ManifestIcon[]) {
      const iconResponse = await page.request.get(icon.src);
      expect(iconResponse.ok(), `icon ${icon.src}`).toBe(true);
    }
  });

  test("the service worker activates", async ({ page }) => {
    await page.goto(routes.recipes.list(LOCALE));

    const activeScript = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.scriptURL ?? null;
    });

    expect(activeScript).toMatch(/\/sw\.js$/);
  });

  for (const path of [
    api.recipesSync,
    api.pantry,
    api.collections,
    api.parseQueueActive,
    api.mcpConnections,
  ]) {
    test(`${path} refuses an anonymous request`, async ({ request }) => {
      const response = await request.get(path);

      expect(response.status()).toBe(401);
    });
  }
});
