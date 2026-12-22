import type { ReactNode } from "react";

// Which pages sit on top of which. When the app opens straight on a stacked
// page (a link, a Telegram deep link, "Open where I left off"), the navigation
// stack rebuilds the pages beneath it from these declarations, so back pops
// with the slide animation instead of a plain page change. A stacked page is
// added by declaring it in the app's route list
// (components/client-shell/stack-routes.tsx); nothing else changes.

export type StackRouteMatch = { locale: string; params: string[] };

export interface StackRoute {
  /** Matches a pathname. The first group is the locale, the rest are params. */
  pattern: RegExp;
  /** The page beneath this one. Absent for a root (tab) page. */
  parent?: (match: StackRouteMatch) => string;
  /** The view rendered when this page is rebuilt beneath another one. */
  element: (match: StackRouteMatch) => ReactNode;
}

export type AncestorEntry = { href: string; element: ReactNode };

const MAX_STACK_DEPTH = 5;

export function matchStackRoute(
  stackRoutes: readonly StackRoute[],
  pathname: string,
): { route: StackRoute; match: StackRouteMatch } | null {
  for (const route of stackRoutes) {
    const result = route.pattern.exec(pathname);
    if (!result) continue;
    const [, locale, ...params] = result;
    return { route, match: { locale, params } };
  }
  return null;
}

/** The pages beneath `pathname`, root first. Empty for a root or unknown page. */
export function ancestorChain(
  stackRoutes: readonly StackRoute[],
  pathname: string,
): AncestorEntry[] {
  const ancestors: AncestorEntry[] = [];
  let current = matchStackRoute(stackRoutes, pathname);
  while (current?.route.parent && ancestors.length < MAX_STACK_DEPTH) {
    const parentHref = current.route.parent(current.match);
    const parent = matchStackRoute(stackRoutes, parentHref);
    if (!parent) break;
    ancestors.unshift({
      href: parentHref,
      element: parent.route.element(parent.match),
    });
    current = parent;
  }
  return ancestors;
}
