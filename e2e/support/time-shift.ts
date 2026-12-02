import type { Page } from "@playwright/test";

// From the next page load on, Date.now() in this page runs ahead by `ms`, as if
// the user came back later. Only Date.now() moves: Playwright's full fake clock
// swaps the Date class itself, which breaks dates already stored in IndexedDB.
// The sync grace window is measured with Date.now(), so that is all it needs.
export async function comeBackLater(page: Page, ms: number): Promise<void> {
  await page.addInitScript((offset) => {
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() + offset;
  }, ms);
}
