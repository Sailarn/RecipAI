import type { Page } from "@playwright/test";
import { routes } from "@/lib/routes";
import { expect, test } from "../fixtures";
import { deletePasskeys } from "../support/database";
import { addVirtualAuthenticator } from "../support/virtual-authenticator";

const LOCALE = "en";

// Profile shows its card once the account and passkey lists arrive from the
// server. In a full parallel run those took over 5 s, the default assertion
// timeout, and the test failed on a healthy page still showing its skeleton.
const PROFILE_DATA_TIMEOUT_MS = 15_000;

// The provider name's parent is its row in "Connected accounts".
function passkeyRow(page: Page) {
  return page.getByText("Passkey", { exact: true }).locator("..");
}

async function addPasskeyInProfile(page: Page): Promise<void> {
  await addVirtualAuthenticator(page);
  await page.goto(routes.profile(LOCALE));
  const registered = page.waitForResponse(
    (response) =>
      response.url().includes("/passkey/verify-registration") && response.ok(),
  );
  await passkeyRow(page).getByRole("button", { name: "Connect" }).click();
  await registered;
}

test.describe("passkey", () => {
  // Both tests change the test user's one passkey list.
  test.describe.configure({ mode: "serial" });
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "The virtual authenticator is a Chrome DevTools feature",
  );

  test.afterEach(({ account }) => deletePasskeys(account.id));

  test("can be added in the profile and used to sign back in @smoke", async ({
    page,
    account,
  }) => {
    await addPasskeyInProfile(page);
    await page.reload();
    await expect(passkeyRow(page).getByText("Connected")).toBeVisible({
      timeout: PROFILE_DATA_TIMEOUT_MS,
    });

    await page.context().clearCookies();
    await page.goto(routes.login(LOCALE));
    await page.getByRole("button", { name: "Continue with Passkey" }).click();

    await expect(page).toHaveURL(routes.recipes.list(LOCALE));
    await page.goto(routes.profile(LOCALE));
    await expect(page.getByText(account.email)).toBeVisible({
      timeout: PROFILE_DATA_TIMEOUT_MS,
    });
  });

  test("shows as connected right after it is added", async ({ page }) => {
    await addPasskeyInProfile(page);

    await expect(passkeyRow(page).getByText("Connected")).toBeVisible({
      timeout: PROFILE_DATA_TIMEOUT_MS,
    });
  });
});
