"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { locales } from "@/i18n/config";
import { useNavigationStack } from "@/lib/navigation-stack";
import {
  type LastLocation,
  locationToRestore,
  saveLastLocation,
  startSession,
} from "@/lib/resume/last-location";
import { routes } from "@/lib/routes";

// The page an app launch lands on (pwa-launch.html and the site root both
// redirect here). Anything else on a cold start is a link opened from outside.
const ENTRY_PATHS = locales.map((locale) => routes.recipes.list(locale));
// Content (the recipe list from IndexedDB, a recipe page) renders after the
// navigation, so the scroll is retried until the page is tall enough.
const SCROLL_RESTORE_TIMEOUT_MS = 3000;

/** The scroll container of the page on top of the stack (components/page-stack). */
function topScroller(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-page-scroll="top"]');
}

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function saveCurrentLocation(): void {
  saveLastLocation({
    path: currentPath(),
    scrollTop: Math.round(topScroller()?.scrollTop ?? 0),
  });
}

// A page just navigated to starts at the top. Reading the scroller here could
// catch the previous page's container mid-transition.
function saveNewPage(): void {
  saveLastLocation({ path: currentPath(), scrollTop: 0 });
}

function restoreScroll(scrollTop: number): void {
  if (scrollTop === 0) return;
  const startedAt = Date.now();
  const attempt = () => {
    const scroller = topScroller();
    if (scroller) {
      scroller.scrollTop = scrollTop;
      if (Math.abs(scroller.scrollTop - scrollTop) < 2) return;
    }
    if (Date.now() - startedAt < SCROLL_RESTORE_TIMEOUT_MS) {
      requestAnimationFrame(attempt);
    }
  };
  requestAnimationFrame(attempt);
}

/**
 * "Open where I left off" (Profile, on by default): remembers the page and
 * its scroll on every navigation and whenever the app is hidden, and on a
 * cold start that landed on the recipe list, reopens there.
 */
export function useResumeLocation(): void {
  const pathname = usePathname();
  const router = useRouter();
  const { restore } = useNavigationStack();
  const pendingRestore = useRef<LastLocation | null>(null);

  useEffect(() => {
    if (!startSession()) return;
    const saved = locationToRestore(window.location.pathname, ENTRY_PATHS);
    if (!saved) return;
    if (saved.path === currentPath()) {
      restoreScroll(saved.scrollTop);
      return;
    }
    pendingRestore.current = saved;
    // The stack opens a page over the list from views already on the device.
    // The router asks the server for it first, which on a phone took seconds.
    if (!restore(saved.path)) router.replace(saved.path);
  }, [router, restore]);

  useEffect(() => {
    const pending = pendingRestore.current;
    if (pending && pending.path.split(/[?#]/)[0] === pathname) {
      pendingRestore.current = null;
      restoreScroll(pending.scrollTop);
      return;
    }
    if (pending) return;
    saveNewPage();
  }, [pathname]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveCurrentLocation();
    };
    window.addEventListener("pagehide", saveCurrentLocation);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", saveCurrentLocation);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
}
