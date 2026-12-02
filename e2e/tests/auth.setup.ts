import { existsSync } from "node:fs";
import {
  expect,
  request as requestFactory,
  test as setup,
} from "@playwright/test";
import { signedInState, TEST_ACCOUNTS, type TestAccount } from "../data/users";

async function hasLiveSession(
  baseURL: string,
  account: TestAccount,
): Promise<boolean> {
  const stateFile = signedInState(account);
  if (!existsSync(stateFile)) return false;
  const context = await requestFactory.newContext({
    baseURL,
    storageState: stateFile,
  });
  const response = await context.get("/api/auth/get-session");
  const session = response.ok() ? await response.json() : null;
  await context.dispose();
  return session?.user?.email === account.email;
}

// Email sign-in has no screen in the app (users sign in with Google, passkeys
// or Telegram), so each test account's session is created through the auth API
// once and reused by every test. A still-valid saved session is kept: the
// endpoint allows only 5 sign-ins a minute, which back-to-back runs would hit.
for (const account of TEST_ACCOUNTS) {
  setup(`sign in ${account.email}`, async ({ baseURL }) => {
    if (await hasLiveSession(baseURL ?? "", account)) return;
    const context = await requestFactory.newContext({ baseURL });
    const response = await context.post("/api/auth/sign-in/email", {
      data: { email: account.email, password: account.password },
    });
    expect(response.status()).toBe(200);
    await context.storageState({ path: signedInState(account) });
    await context.dispose();
  });
}
