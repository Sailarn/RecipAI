"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { scheduleIdle } from "@/lib/schedule-idle";
import {
  type AncestorEntry,
  ancestorChain,
  matchStackRoute,
  type StackRoute,
} from "@/lib/stack-routes";

export type StackEntry = {
  id: string;
  href: string;
  element: React.ReactNode;
  /** Shown at once, without the slide-in: the app reopened on it. */
  isRestored?: boolean;
};

type NavigationStackContextValue = {
  entries: StackEntry[];
  push: (href: string, element: React.ReactNode) => void;
  pop: () => void;
  reset: (href: string, element: React.ReactNode) => void;
  replaceTop: (href: string, element: React.ReactNode) => void;
  /**
   * Opens a stacked page over the current root page, with the pages between
   * them, from views already on the device. False when it doesn't belong there.
   */
  restore: (href: string) => boolean;
  canPop: boolean;
  /** The declared view for a stacked page's address, or null. */
  elementFor: (href: string) => React.ReactNode | null;
};

const NavigationStackContext =
  createContext<NavigationStackContextValue | null>(null);

// Module-level flag set synchronously before a native-back pop so PageStack
// can skip the slide-out animation (iOS/Chrome already animated it).
let _nativePopPending = false;
export const isNativePopPending = () => _nativePopPending;
export const clearNativePopPending = () => {
  _nativePopPending = false;
};

const NO_STACK_ROUTES: readonly StackRoute[] = [];

// True inside a page the stack rebuilt beneath the opened one. Such a page is
// rendered while the address bar still shows the opened page, so code that
// reads the address to decide what to do (the offline fallback) skips it.
const RebuiltPageContext = createContext(false);

export function useIsRebuiltPage(): boolean {
  return useContext(RebuiltPageContext);
}

/**
 * A page rebuilt beneath the opened one. It mounts once the browser is idle,
 * so it doesn't compete with the page the user actually opened.
 */
function RebuiltPage({ children }: { children: React.ReactNode }) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    let isActive = true;
    scheduleIdle(() => {
      if (isActive) setIsMounted(true);
    });
    return () => {
      isActive = false;
    };
  }, []);

  return (
    <RebuiltPageContext.Provider value={true}>
      {isMounted ? children : null}
    </RebuiltPageContext.Provider>
  );
}

function rebuiltEntries(
  ancestors: AncestorEntry[],
  topId: string,
): StackEntry[] {
  return ancestors.map((ancestor, index) => ({
    id: `${topId}-parent-${index}`,
    href: ancestor.href,
    element: <RebuiltPage>{ancestor.element}</RebuiltPage>,
  }));
}

/**
 * Where a back landed: the nearest entry under the top with the address bar's
 * path. A browser may jump over several entries in one back; without a match,
 * it is the entry beneath the top.
 */
function landedIndex(stack: StackEntry[]): number {
  const beneath = stack.slice(0, -1);
  const matched = beneath.findLastIndex(
    (entry) => entry.href === window.location.pathname,
  );
  return matched === -1 ? beneath.length - 1 : matched;
}

/**
 * The entry for a page reached without the stack (a cold open, a link, a
 * router navigation), with the pages it sits on rebuilt beneath it from the
 * stack routes. Rebuilt pages get fresh ids, so PageStack swaps them in
 * without an animation; the top entry keeps its own.
 */
function withAncestors(
  stackRoutes: readonly StackRoute[],
  entry: StackEntry,
): StackEntry[] {
  const ancestors = ancestorChain(stackRoutes, entry.href);
  return [...rebuiltEntries(ancestors, entry.id), entry];
}

/**
 * A router navigation (a restored page, router.replace, a tab) while the
 * route outlet keeps its element. Returns the new stack, or null to keep it:
 * - the outlet was popped off beneath rebuilt pages: it comes back as the
 *   only page (rebuilt over the pages beneath it, if any), or a tab switch
 *   would leave the rebuilt page on screen;
 * - the outlet now shows a stacked page: it keeps its id (no remount) and the
 *   pages beneath that page are rebuilt under it.
 */
function rerootLiveRoute(
  stackRoutes: readonly StackRoute[],
  stack: StackEntry[],
  live: { href: string; element: React.ReactNode },
): StackEntry[] | null {
  const liveEntry = stack.find((entry) => entry.element === live.element);
  if (!liveEntry) {
    return withAncestors(stackRoutes, {
      id: `nextjs-${Date.now()}`,
      ...live,
    });
  }
  const rerooted = withAncestors(stackRoutes, { ...liveEntry, ...live });
  return rerooted.length > 1 ? rerooted : null;
}

export function NavigationStackProvider({
  children,
  initialHref,
  currentPage,
  stackRoutes = NO_STACK_ROUTES,
}: {
  children: React.ReactNode;
  initialHref: string;
  currentPage: React.ReactNode;
  stackRoutes?: readonly StackRoute[];
}) {
  const pathname = usePathname();
  const [initialEntries] = useState<StackEntry[]>(() =>
    withAncestors(stackRoutes, {
      id: "root",
      href: initialHref,
      element: currentPage,
    }),
  );

  const entriesRef = useRef<StackEntry[]>(initialEntries);
  const [entries, setEntries] = useState<StackEntry[]>(initialEntries);
  const programmaticPopPending = useRef(false);
  const popQueued = useRef(false);

  const updateEntries = useCallback((next: StackEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  // Prevents the pathname sync from resetting the stack when we call
  // history.pushState ourselves (Next.js intercepts it and updates usePathname).
  const stackPushing = useRef(false);

  // How many pages at the bottom of the stack have no browser history entry yet.
  const unwrittenCount = useRef(0);

  // Gives the top page and the one beneath it their browser history entries, so
  // a back gesture or the back button lands on the page beneath. Only that one:
  // iOS's back swipe jumps over entries a script added without a tap, so with
  // the whole chain written, a swipe on a reopened edit page went past the
  // recipe to the list. The entry below is written when a back lands (popstate).
  // Entries carry Next.js's own state for the current page: Next.js then leaves
  // its router alone (a null state would make it re-route through every rebuilt
  // URL and reset the stack), and a later back restores that state.
  const writeHistory = useCallback(
    (stack: StackEntry[], topState: unknown = history.state) => {
      unwrittenCount.current = Math.max(0, stack.length - 2);
      if (stack.length < 2) return;
      const [beneath, top] = stack.slice(-2);
      history.replaceState(history.state, "", beneath.href);
      history.pushState(topState, "", top.href);
    },
    [],
  );

  useEffect(() => {
    if (initialEntries.length > 1) writeHistory(initialEntries);
  }, [initialEntries, writeHistory]);

  // Tracks the last currentPage written into an entry via this sync effect.
  // Initialized to currentPage so the first navigation can detect stale content.
  const lastSyncedPage = useRef<React.ReactNode>(currentPage);

  // Always-current refs so push() sees the latest pathname/page without needing
  // them as callback deps (which would recreate push on every navigation).
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const currentPageRef = useRef<React.ReactNode>(currentPage);
  currentPageRef.current = currentPage;

  // Sync with real Next.js navigations (Link, router.push, etc.).
  useEffect(() => {
    if (stackPushing.current) {
      stackPushing.current = false;
      lastSyncedPage.current = currentPage;
      return;
    }
    const prev = entriesRef.current;
    const top = prev[prev.length - 1];

    if (top?.href === pathname) {
      // No navigation occurred, or currentPage updated before pathname (Case B).
      // In Case B the next effect run will fire with the new pathname and do
      // the RESET with the already-correct currentPage — nothing to do here.
      return;
    }

    // pathname changed → navigation. But if currentPage hasn't updated yet
    // (stale: it still equals the last synced value), defer: don't create an
    // entry with the wrong element. The effect will re-fire when currentPage
    // catches up and we'll do the RESET then with the correct element.
    // In the app currentPage is Next.js's route outlet, one element that
    // renders whichever route is current, so it stays "stale" across router
    // navigations; rerootLiveRoute handles those.
    if (currentPage === lastSyncedPage.current) {
      const rerooted = rerootLiveRoute(stackRoutes, prev, {
        href: pathname,
        element: currentPage,
      });
      if (rerooted) {
        updateEntries(rerooted);
        writeHistory(rerooted);
      }
      return;
    }

    lastSyncedPage.current = currentPage;
    const next = withAncestors(stackRoutes, {
      id: `nextjs-${Date.now()}`,
      href: pathname,
      element: currentPage,
    });
    updateEntries(next);
    writeHistory(next);
  }, [pathname, currentPage, updateEntries, stackRoutes, writeHistory]);

  // Handle native back gesture / browser back button.
  // We do NOT re-push the URL (no absorb) — that caused extra history entries,
  // required extra back-swipes to exit the app, and produced double animations.
  // Instead we just drop the pages it left and let Next.js handle the URL naturally.
  // The pathname sync guard (top.href === pathname) prevents the stack from
  // being reset when Next.js processes the same popstate.
  const pop = useCallback(() => {
    const pageBeneath = entriesRef.current.length - 2;
    if (pageBeneath < 0) return;
    // A back is on its way to the last written entry: the one below it is
    // written when that back lands, so a second back waits for it.
    if (
      programmaticPopPending.current &&
      pageBeneath <= unwrittenCount.current
    ) {
      popQueued.current = true;
      return;
    }
    programmaticPopPending.current = true;
    history.back();
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const prev = entriesRef.current;
      if (prev.length <= 1) return; // nothing to pop, let the browser navigate
      if (programmaticPopPending.current) {
        programmaticPopPending.current = false;
      } else {
        _nativePopPending = true;
      }
      const next = prev.slice(0, landedIndex(prev) + 1);
      updateEntries(next);
      const landedOnLastWritten = next.length - 1 <= unwrittenCount.current;
      if (unwrittenCount.current > 0 && landedOnLastWritten) writeHistory(next);
      if (popQueued.current) {
        popQueued.current = false;
        pop();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [updateEntries, writeHistory, pop]);

  const push = useCallback(
    (href: string, element: React.ReactNode) => {
      const id = `${Date.now()}-${Math.random()}`;

      // Race-condition guard: the sync effect is async (useEffect), so if the
      // user triggers a push immediately after a router.push tab-switch, the
      // stack top may still carry the previous page's URL. Correct it in-place
      // (preserving the entry's id so PageStack still detects an isPush) before
      // appending the new entry, so pop() navigates back to the right page.
      const currentEntries = entriesRef.current;
      const top = currentEntries[currentEntries.length - 1];
      let baseEntries = currentEntries;
      if (top && top.href !== pathnameRef.current && currentPageRef.current) {
        baseEntries = [
          {
            id: top.id,
            href: pathnameRef.current,
            element: currentPageRef.current,
          },
        ];
        unwrittenCount.current = 0;
        updateEntries(baseEntries);
      }

      stackPushing.current = true;
      history.pushState(null, "", href);
      updateEntries([...baseEntries, { id, href, element }]);
    },
    [updateEntries],
  );

  const restore = useCallback(
    (href: string) => {
      const [root, ...pushed] = entriesRef.current;
      const [rootAncestor, ...between] = ancestorChain(stackRoutes, href);
      const matched = matchStackRoute(stackRoutes, href);
      if (pushed.length > 0 || !matched || rootAncestor?.href !== root.href) {
        return false;
      }
      const id = `restored-${Date.now()}`;
      const next = [
        root,
        ...rebuiltEntries(between, id),
        {
          id,
          href,
          element: matched.route.element(matched.match),
          isRestored: true,
        },
      ];
      stackPushing.current = true;
      // A null state tells Next.js about the new address, as push() does.
      writeHistory(next, null);
      updateEntries(next);
      return true;
    },
    [stackRoutes, updateEntries, writeHistory],
  );

  const reset = useCallback(
    (href: string, element: React.ReactNode) => {
      stackPushing.current = true;
      history.pushState(null, "", href);
      unwrittenCount.current = 0;
      updateEntries([{ id: `${Date.now()}`, href, element }]);
    },
    [updateEntries],
  );

  // Swaps the top entry's element in place — same slot, same history depth —
  // instead of pushing a new one. Uses replaceState (not pushState) so the
  // entry beneath (e.g. the recipes list under a shared-recipe-turned-owned
  // view) stays exactly one "back" away. The new id forces PageStack to
  // unmount the old element rather than re-rendering it with new props, so
  // stale local state (e.g. a frozen "Saving..." button) can't linger.
  const replaceTop = useCallback(
    (href: string, element: React.ReactNode) => {
      const id = `${Date.now()}-${Math.random()}`;
      const current = entriesRef.current;
      const next =
        current.length > 0
          ? [...current.slice(0, -1), { id, href, element }]
          : [{ id, href, element }];

      stackPushing.current = true;
      history.replaceState(null, "", href);
      updateEntries(next);
    },
    [updateEntries],
  );

  const elementFor = useCallback(
    (href: string) => {
      const matched = matchStackRoute(stackRoutes, href);
      return matched ? matched.route.element(matched.match) : null;
    },
    [stackRoutes],
  );

  // Memoized so consumers (every useNavigate caller) re-render on a stack
  // change, not on every render of the provider's parent.
  const value = useMemo(
    () => ({
      entries,
      push,
      pop,
      reset,
      replaceTop,
      restore,
      canPop: entries.length > 1,
      elementFor,
    }),
    [entries, push, pop, reset, replaceTop, restore, elementFor],
  );

  return (
    <NavigationStackContext.Provider value={value}>
      {children}
    </NavigationStackContext.Provider>
  );
}

export function useNavigationStack() {
  const context = useContext(NavigationStackContext);
  if (!context)
    throw new Error("useNavigationStack outside NavigationStackProvider");
  return context;
}
