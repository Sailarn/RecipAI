import type { Locator, Page } from "@playwright/test";

/** The app's bottom navigation bar, present on every main screen. */
export class BottomNav {
  readonly root: Locator;

  constructor(page: Page) {
    this.root = page.getByRole("navigation");
  }

  tab(name: "Recipes" | "AI Import" | "Profile"): Locator {
    return this.root.getByRole("button", { name });
  }
}
