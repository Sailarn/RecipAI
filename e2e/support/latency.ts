import type { Page } from "@playwright/test";

/**
 * Delays every API response by `delayMs`, like a slow mobile network, so a
 * test sees the app wait on its sync and save writes instead of a localhost
 * that answers in a few milliseconds.
 */
export async function withApiLatency(
  page: Page,
  delayMs: number,
): Promise<void> {
  await page.route("**/api/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.continue();
  });
}
