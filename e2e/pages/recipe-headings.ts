import type { Locator, Page } from "@playwright/test";

// Recipe titles in tests share a prefix ("E2E recipe 1a2b3c4d" and its
// "(edited)" variant), so every title match is exact.

/** A recipe's card on the list; its title is a level-2 heading. */
export function recipeCard(page: Page, title: string): Locator {
  return page.getByRole("heading", { level: 2, name: title, exact: true });
}

/**
 * The open recipe's own title. The list stays mounted under the detail view
 * (stack navigation), so this is the level-1 heading.
 */
export function recipeTitle(page: Page, title: string): Locator {
  return page.getByRole("heading", { level: 1, name: title, exact: true });
}
