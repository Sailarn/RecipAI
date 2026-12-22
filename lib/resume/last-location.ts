// Where the user was when the app went away (closed, killed by iOS, phone
// restarted), so a cold start can reopen there. Device-only, in localStorage.
// Docs: docs/explanation/decisions.md "Open where I left off".

const LOCATION_KEY = "recipai:last-location";
const ENABLED_KEY = "recipai:resume-enabled";
// Set once per tab: sessionStorage survives a reload but not a cold start
// (a new tab, a relaunched PWA, a restarted phone).
const SESSION_KEY = "recipai:session-started";

export type LastLocation = { path: string; scrollTop: number };

function isSafePath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.startsWith("/\\")
  );
}

export function isResumeEnabled(): boolean {
  return localStorage.getItem(ENABLED_KEY) !== "off";
}

/** Turning it off forgets the saved location. */
export function setResumeEnabled(enabled: boolean): void {
  if (enabled) {
    localStorage.removeItem(ENABLED_KEY);
    return;
  }
  localStorage.setItem(ENABLED_KEY, "off");
  localStorage.removeItem(LOCATION_KEY);
}

export function saveLastLocation(location: LastLocation): void {
  if (!isResumeEnabled() || !isSafePath(location.path)) return;
  localStorage.setItem(LOCATION_KEY, JSON.stringify(location));
}

export function readLastLocation(): LastLocation | null {
  const raw = localStorage.getItem(LOCATION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LastLocation>;
    if (!isSafePath(parsed.path)) return null;
    const scrollTop =
      typeof parsed.scrollTop === "number" && parsed.scrollTop > 0
        ? parsed.scrollTop
        : 0;
    return { path: parsed.path, scrollTop };
  } catch {
    return null;
  }
}

/** True the first time it is called in a tab, false after (and after reloads). */
export function startSession(): boolean {
  if (sessionStorage.getItem(SESSION_KEY)) return false;
  sessionStorage.setItem(SESSION_KEY, "1");
  return true;
}

/**
 * The saved location to reopen on a cold start, or null. Only an app launch
 * restores: the launch lands on the recipe list, so any other landing page
 * is a link opened from outside (a share, Telegram, a bookmark), and it wins.
 */
export function locationToRestore(
  landingPath: string,
  entryPaths: string[],
): LastLocation | null {
  if (!isResumeEnabled() || !entryPaths.includes(landingPath)) return null;
  const saved = readLastLocation();
  if (!saved) return null;
  const savedPathname = saved.path.split(/[?#]/)[0];
  if (savedPathname === landingPath && saved.scrollTop === 0) return null;
  return saved;
}
