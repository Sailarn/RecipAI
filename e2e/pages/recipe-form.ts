import type { Locator, Page } from "@playwright/test";

const MAX_FORM_TABS = 5;

// The edit form is a tabbed wizard: "Next" walks the tabs and "Save" only
// appears on the last one.
export class RecipeForm {
  readonly title: Locator;
  private readonly page: Page;
  private readonly nextButton: Locator;
  private readonly saveButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.title = page.locator("#title");
    this.nextButton = page.getByRole("button", { name: "Next", exact: true });
    this.saveButton = page.getByRole("button", { name: "Save", exact: true });
  }

  categoryButton(category: string): Locator {
    return this.page.getByRole("button", { name: category, exact: true });
  }

  async save(): Promise<void> {
    for (let tab = 0; tab < MAX_FORM_TABS; tab++) {
      if (await this.saveButton.isVisible()) break;
      await this.nextButton.click();
    }
    await this.saveButton.click();
  }
}
