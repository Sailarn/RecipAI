import { existsSync } from "node:fs";
import {
  expect,
  request as requestFactory,
  test as setup,
} from "@playwright/test";
import {
  signedInState,
  TEST_ACCOUNTS,
  type TestAccount,
  VOLUME_USER,
} from "../data/users";

// better-auth only lets a session younger than a day add a passkey (its
// default freshAge), so a saved session is renewed once it is half a day old.
const MAX_SESSION_AGE_MS = 12 * 60 * 60 * 1000;

// The sign-in rate limit window (lib/auth/auth.ts, "/sign-in/email").
const SIGN_IN_WINDOW_SECONDS = 60;

async function hasFreshSession(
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
  if (session?.user?.email !== account.email) return false;
  const createdAt = new Date(session.session.createdAt).getTime();
  return Date.now() - createdAt < MAX_SESSION_AGE_MS;
}

// Email sign-in has no screen in the app (users sign in with Google, passkeys
// or Telegram), so each test account's session is created through the auth API
// once and reused by every test. A saved session that is still fresh is kept:
// the endpoint allows only 5 sign-ins a minute, which back-to-back runs would hit.
// The volume account is only signed in for volume runs (E2E_VOLUME), so a fresh
// CI run stays at five sign-ins.
const accountsToSignIn = TEST_ACCOUNTS.filter(
  (account) => account !== VOLUME_USER || Boolean(process.env.E2E_VOLUME),
);

for (const account of accountsToSignIn) {
  setup(`sign in ${account.email}`, async ({ baseURL }) => {
    if (await hasFreshSession(baseURL ?? "", account)) return;
    const context = await requestFactory.newContext({ baseURL });
    const signIn = () =>
      context.post("/api/auth/sign-in/email", {
        data: { email: account.email, password: account.password },
      });
    let response = await signIn();
    // A sixth fresh sign-in inside a minute (a volume run) gets 429: wait out
    // the window the server names, then try once more.
    if (response.status() === 429) {
      const retryAfterSeconds = Number(
        response.headers()["x-retry-after"] ?? SIGN_IN_WINDOW_SECONDS,
      );
      setup.setTimeout((retryAfterSeconds + 30) * 1000);
      await new Promise((resolve) =>
        setTimeout(resolve, (retryAfterSeconds + 1) * 1000),
      );
      response = await signIn();
    }
    expect(response.status()).toBe(200);
    await context.storageState({ path: signedInState(account) });
    await context.dispose();
  });
}
