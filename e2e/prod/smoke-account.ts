// The production smoke account: an email and password login like the
// connector reviewers' account, created by a script the owner runs (see
// docs/qa/smoke-checklist.md). Its credentials only exist as CI secrets, so
// the signed-in checks skip when they are absent.
export const SMOKE_STATE = "e2e/.auth/prod-smoke.json";
export const SMOKE_RECIPE_TITLE = "Smoke test pancakes";

export function smokeCredentials(): { email: string; password: string } | null {
  const email = process.env.SMOKE_ACCOUNT_EMAIL;
  const password = process.env.SMOKE_ACCOUNT_PASSWORD;
  return email && password ? { email, password } : null;
}
