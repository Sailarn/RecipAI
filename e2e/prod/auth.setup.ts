import { expect, test as setup } from "@playwright/test";
import { SMOKE_STATE, smokeCredentials } from "./smoke-account";

// Email sign-in has no screen in the app, so the session comes from the auth
// API. The endpoint allows 5 sign-ins a minute; one run signs in once.
setup("sign in the smoke account", async ({ request }) => {
  const credentials = smokeCredentials();
  setup.skip(!credentials, "SMOKE_ACCOUNT_EMAIL/PASSWORD are not set");
  if (!credentials) return;

  const response = await request.post("/api/auth/sign-in/email", {
    data: credentials,
  });

  expect(response.status(), "smoke account sign-in").toBe(200);
  await request.storageState({ path: SMOKE_STATE });
});
