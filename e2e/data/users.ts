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

/** The account the mobile-safari project signs in as, so browser projects
 * running side by side never share recipes, imports or passkeys. */
export const MOBILE_USER = {
  id: "e2e-mobile-user",
  name: "E2E Mobile",
  email: "e2e-mobile@recipai.test",
  password: "e2e-mobile-password-not-a-secret",
} as const;

/** A second account, for checking that one user can't reach another's data. */
export const OTHER_USER = {
  id: "e2e-other-user",
  name: "E2E Other",
  email: "e2e-other@recipai.test",
  password: "e2e-other-password-not-a-secret",
} as const;

/**
 * Accounts no other test opens, one per browser project, for a test that
 * leaves a recipe needing its ingredients re-linked: any device of the same
 * account that starts meanwhile re-links it first, which takes the scenario
 * away. Every other test signs in as TEST_USER or MOBILE_USER.
 */
export const RELINK_USER = {
  id: "e2e-relink-user",
  name: "E2E Relink",
  email: "e2e-relink@recipai.test",
  password: "e2e-relink-password-not-a-secret",
} as const;

export const RELINK_MOBILE_USER = {
  id: "e2e-relink-mobile-user",
  name: "E2E Relink Mobile",
  email: "e2e-relink-mobile@recipai.test",
  password: "e2e-relink-mobile-password-not-a-secret",
} as const;

/** Owns the production-sized recipe set (bun run e2e:volume). */
export const VOLUME_USER = {
  id: "e2e-volume-user",
  name: "E2E Volume",
  email: "e2e-volume@recipai.test",
  password: "e2e-volume-password-not-a-secret",
} as const;

export type TestAccount =
  | typeof TEST_USER
  | typeof MOBILE_USER
  | typeof OTHER_USER
  | typeof RELINK_USER
  | typeof RELINK_MOBILE_USER
  | typeof VOLUME_USER;

export const TEST_ACCOUNTS: readonly TestAccount[] = [
  TEST_USER,
  MOBILE_USER,
  OTHER_USER,
  RELINK_USER,
  RELINK_MOBILE_USER,
  VOLUME_USER,
];

/** Where the setup project saves an account's signed-in cookies. */
export function signedInState(account: TestAccount): string {
  return `e2e/.auth/${account.id}.json`;
}
