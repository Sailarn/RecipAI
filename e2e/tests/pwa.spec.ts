import { expect, test } from "@playwright/test";
import { routes } from "@/lib/routes";

const LOCALE = "en";

type ManifestIcon = { src: string; sizes: string };

test.describe("installable PWA @smoke", () => {
  test("the page links a valid manifest whose icons all load", async ({
    page,
  }) => {
    await page.goto(routes.recipes.list(LOCALE));
    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .getAttribute("href");

    expect(manifestHref).toBeTruthy();
    const response = await page.request.get(manifestHref ?? "");
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      name: expect.any(String),
      short_name: "RecipAI",
      display: "standalone",
      start_url: expect.any(String),
    });
    const iconSizes = manifest.icons.map((icon: ManifestIcon) => icon.sizes);
    expect(iconSizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons as ManifestIcon[]) {
      const iconResponse = await page.request.get(icon.src);
      expect(iconResponse.ok(), `icon ${icon.src}`).toBe(true);
    }
  });

  test("the service worker registers and activates", async ({ page }) => {
    await page.goto(routes.recipes.list(LOCALE));

    const activeScript = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.active?.scriptURL ?? null;
    });

    expect(activeScript).toMatch(/\/sw\.js$/);
  });
});
