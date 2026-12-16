import { expect, type Locator, type Page } from "@playwright/test";
import { routes } from "@/lib/routes";

export class ImportPage {
  readonly urlField: Locator;
  readonly importButton: Locator;
  readonly openRecipeButton: Locator;
  readonly parseAnotherButton: Locator;
  readonly error: Locator;

  constructor(private readonly page: Page) {
    this.urlField = page.getByRole("textbox", { name: "Recipe URL" });
    this.importButton = page.getByRole("button", { name: /Import with AI/ });
    this.openRecipeButton = page.getByRole("button", { name: "Open recipe" });
    this.parseAnotherButton = page.getByRole("button", {
      name: "Parse another",
    });
    // The page's own alert, not the toast region's empty one.
    this.error = page.getByRole("alert").filter({ hasText: /\S/ });
  }

  async open(locale: string): Promise<void> {
    await this.page.goto(routes.recipes.parse(locale));
  }

  async importUrl(url: string): Promise<void> {
    // A fill that lands before the page hydrates is wiped when React takes
    // over the field, leaving the button disabled. Fill until the value sticks.
    await expect(async () => {
      await this.urlField.fill(url);
      await expect(this.importButton).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await this.importButton.click();
  }

  status(text: string): Locator {
    return this.page.getByText(text, { exact: true }).first();
  }
}
