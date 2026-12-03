import * as Sentry from "@sentry/nextjs";
import { maintenanceErrorFromResponse } from "@/lib/api/api-fetch";
import { isSignedIn } from "@/lib/auth/session-state";

/**
 * Fire-and-forget fetch gated on auth state.
 *
 * - No-ops when the user is not signed in (avoids 401 noise from offline-first flows).
 * - Network errors (offline, aborted) are silently swallowed — expected in an offline-first app.
 * - Maintenance 503s are expected (admin-initiated) and swallowed without noise.
 * - Transient upstream-availability blips (502/503/504) are swallowed too — they
 *   fire during deploys, Pi restarts, and cold starts, not from payload bugs.
 * - 404s are swallowed: the record is already gone on the server (deleted from
 *   another device), and the next reconcile settles the local copy.
 * - Other HTTP errors (non-ok responses) are captured by Sentry — these indicate server or payload bugs.
 *
 * Returns a promise that always resolves (never rejects) once the request
 * settles, so callers can sequence dependent syncs without handling errors.
 */
const NOT_FOUND = 404;
const TRANSIENT_STATUSES = [502, 503, 504];
const EXPECTED_STATUSES = new Set([NOT_FOUND, ...TRANSIENT_STATUSES]);

/**
 * Browsers cap the bodies of keepalive requests in flight from one page at
 * 64 KiB in total and reject a request over it; stay a little under.
 */
export const KEEPALIVE_MAX_BODY_BYTES = 60 * 1024;

function fitsKeepalive(body: RequestInit["body"]): boolean {
  if (body === undefined || body === null) return true;
  if (typeof body !== "string") return false;
  return new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BODY_BYTES;
}

/**
 * Send with keepalive where the body allows, so a write still reaches the
 * server when the user closes or reloads the page right after saving. A
 * keepalive request the browser refuses (the shared quota is spent) is sent
 * again as a normal one.
 */
function sendSurvivingPageClose(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  if (!fitsKeepalive(init?.body)) return fetch(url, init);
  return fetch(url, { ...init, keepalive: true }).catch(() => fetch(url, init));
}

export function syncFetch(url: string, init?: RequestInit): Promise<void> {
  if (!isSignedIn()) return Promise.resolve();
  return sendSurvivingPageClose(url, init)
    .then(async (res) => {
      if (res.ok) return;
      if (await maintenanceErrorFromResponse(res)) return;
      if (EXPECTED_STATUSES.has(res.status)) return;
      Sentry.captureException(
        new Error(`Sync ${init?.method ?? "GET"} ${url} → ${res.status}`),
      );
    })
    .catch(() => {});
}
