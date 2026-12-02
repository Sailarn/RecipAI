import { existsSync } from "node:fs";
import {
  type APIRequestContext,
  expect,
  request as requestFactory,
  test as setup,
} from "@playwright/test";
import { TEST_USER } from "../data/users";

export const SIGNED_IN_STATE = "e2e/.auth/user.json";

async function hasLiveSession(baseURL: string): Promise<boolean> {
  if (!existsSync(SIGNED_IN_STATE)) return false;
  const context = await requestFactory.newContext({
    baseURL,
    storageState: SIGNED_IN_STATE,
  });
  const response = await context.get("/api/auth/get-session");
  const session = response.ok() ? await response.json() : null;
  await context.dispose();
  return session?.user?.email === TEST_USER.email;
}

async function signIn(request: APIRequestContext): Promise<void> {
  const response = await request.post("/api/auth/sign-in/email", {
    data: { email: TEST_USER.email, password: TEST_USER.password },
  });
  expect(response.status()).toBe(200);
  await request.storageState({ path: SIGNED_IN_STATE });
}

// Email sign-in has no screen in the app (users sign in with Google, passkeys
// or Telegram), so the session is created through the auth API and reused by
// every signed-in test. A still-valid saved session is kept: the endpoint
// allows only 5 sign-ins a minute, which back-to-back local runs would exceed.
setup("sign in the test user", async ({ request, baseURL }) => {
  if (await hasLiveSession(baseURL ?? "")) return;
  await signIn(request);
});
