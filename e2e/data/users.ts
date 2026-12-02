/**
 * The e2e test accounts. It exists only in the throwaway database from
 * e2e/compose.yaml, created by e2e/seed.ts, so these are test values, not
 * secrets.
 */
export const TEST_USER = {
  id: "e2e-user",
  name: "E2E Tester",
  email: "e2e@recipai.test",
  password: "e2e-password-not-a-secret",
} as const;

/** A second account, for checking that one user can't reach another's data. */
export const OTHER_USER = {
  id: "e2e-other-user",
  name: "E2E Other",
  email: "e2e-other@recipai.test",
  password: "e2e-other-password-not-a-secret",
} as const;

export type TestAccount = typeof TEST_USER | typeof OTHER_USER;

/** Where the setup project saves the test user's signed-in cookies. */
export const SIGNED_IN_STATE = "e2e/.auth/user.json";
