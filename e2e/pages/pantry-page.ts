import { expect, type Locator, type Page } from "@playwright/test";

/** The pantry screen and its add-ingredient picker. */
export class PantryPage {
  readonly heading: Locator;
  readonly subtitle: Locator;
  readonly emptyState: Locator;
  readonly addButton: Locator;
  readonly picker: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole("heading", { level: 1, name: "Pantry" });
    this.subtitle = page.getByTestId("pantry-subtitle");
    this.emptyState = page.getByTestId("pantry-empty");
    this.addButton = page.getByRole("button", { name: "Add pantry item" });
    this.picker = page.getByTestId("add-pantry-picker");
  }

  /** Picks ingredients by name in the picker and adds them in one go. */
  async add(...names: string[]): Promise<void> {
    await this.addButton.click();
    for (const name of names) {
      await this.picker.getByRole("button", { name, exact: true }).click();
    }
    await this.picker
      .getByRole("button", { name: /^Add \d+ items? to Pantry$/ })
      .click();
    await expect(this.picker).toBeHidden();
  }

  item(name: string): Locator {
    return this.page.getByText(name, { exact: true });
  }

  async markOutOfStock(name: string): Promise<void> {
    await this.row(name)
      .getByRole("button", { name: "Mark as out of stock" })
      .click();
  }

  async remove(name: string): Promise<void> {
    await this.page.getByRole("button", { name: `Remove ${name}` }).click();
  }

  private row(name: string): Locator {
    return this.page
      .locator("div")
      .filter({ has: this.item(name) })
      .filter({
        has: this.page.getByRole("button", { name: `Remove ${name}` }),
      })
      .last();
  }
}
