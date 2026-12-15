import { LOCALE_COOKIE_NAME } from "@/i18n/locale-cookie";
import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";

test.describe("language", () => {
  test("switches the interface between English and Ukrainian @smoke", async ({
    page,
  }) => {
    await page.goto(routes.profile("en"));

    await page.getByRole("button", { name: /Language/ }).click();

    await expect(page).toHaveURL(routes.profile("uk"));
    await expect(
      page.getByRole("heading", { level: 1, name: "Профіль" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Рецепти" })).toBeVisible();

    await page.getByRole("button", { name: /Мова/ }).click();

    await expect(page).toHaveURL(routes.profile("en"));
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
  });

  test("remembers the chosen language on the next visit", async ({ page }) => {
    await page.goto(routes.profile("en"));
    await page.getByRole("button", { name: /Language/ }).click();
    await expect(page).toHaveURL(routes.profile("uk"));

    await page.goto("/");

    await expect(page).toHaveURL(routes.recipes.list("uk"));
    const cookies = await page.context().cookies();
    const localeCookie = cookies.find(
      (cookie) => cookie.name === LOCALE_COOKIE_NAME,
    );
    const halfAYearFromNow = Date.now() / 1000 + 180 * 24 * 60 * 60;
    expect(localeCookie?.expires).toBeGreaterThan(halfAYearFromNow);
  });
});
