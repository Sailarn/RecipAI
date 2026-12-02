import { expect, test as setup } from "@playwright/test";
import { TEST_USER } from "../data/users";

export const SIGNED_IN_STATE = "e2e/.auth/user.json";

// Email sign-in has no screen in the app (users sign in with Google, passkeys
// or Telegram), so the session is created through the auth API once and
// reused by every signed-in test.
setup("sign in the test user", async ({ request }) => {
  const response = await request.post("/api/auth/sign-in/email", {
    data: { email: TEST_USER.email, password: TEST_USER.password },
  });

  expect(response.ok()).toBe(true);
  await request.storageState({ path: SIGNED_IN_STATE });
});
