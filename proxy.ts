import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { ensureAppAvailable } from "@/lib/maintenance";
import { routes } from "@/lib/routes";
import { defaultLocale, LEGACY_UKRAINIAN_LOCALE, locales } from "./i18n/config";
import {
  LOCALE_COOKIE_MAX_AGE_SECONDS,
  LOCALE_COOKIE_NAME,
} from "./i18n/locale-cookie";

const intlMiddleware = createMiddleware({
  locales,
  defaultLocale,
  localePrefix: "always",
  // next-intl's cookie is a session cookie by default; a language choice
  // should survive closing the browser.
  localeCookie: {
    name: LOCALE_COOKIE_NAME,
    maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS,
  },
});

const MAINTENANCE_EXEMPT_API_PREFIXES = ["/api/auth", "/api/manifest"];

function isExemptApiPath(pathname: string): boolean {
  return MAINTENANCE_EXEMPT_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

const LOCALE_ROOT_PATTERN = new RegExp(`^/(${locales.join("|")})/?$`);
const LEGACY_UKRAINIAN_PREFIX = new RegExp(
  `^/${LEGACY_UKRAINIAN_LOCALE}(?=/|$)`,
);

/**
 * Ukrainian pages moved from `/ua` to `/uk`. Installed apps launch, and shared
 * links point, at the old paths, so they redirect permanently.
 */
function redirectLegacyUkrainian(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  if (!LEGACY_UKRAINIAN_PREFIX.test(pathname)) return null;
  const target = request.nextUrl.clone();
  target.pathname = pathname.replace(LEGACY_UKRAINIAN_PREFIX, "/uk");
  return NextResponse.redirect(target, 308);
}

/**
 * The locale root (`/uk`) only ever redirects on to the recipes list, so
 * landing there costs an extra server round-trip. Cold launches used to pay it
 * twice: `/` → `/uk` (next-intl) → `/uk/recipes` (the page's own redirect).
 *
 * Extending the destination here collapses both hops into one. next-intl still
 * owns locale negotiation — we only lengthen the path it chose.
 */
function recipesListFor(localeRootPath: string): string {
  const locale = localeRootPath.replace(/^\/|\/$/g, "");
  return routes.recipes.list(locale);
}

function skipLocaleRoot(
  response: NextResponse,
  request: NextRequest,
): NextResponse {
  const redirectTarget = response.headers.get("location");

  if (redirectTarget) {
    const target = new URL(redirectTarget, request.nextUrl.origin);
    if (!LOCALE_ROOT_PATTERN.test(target.pathname)) return response;
    target.pathname = recipesListFor(target.pathname);
    // Mutating the header keeps next-intl's status and its NEXT_LOCALE cookie.
    response.headers.set("location", target.toString());
    return response;
  }

  if (!LOCALE_ROOT_PATTERN.test(request.nextUrl.pathname)) return response;
  const target = request.nextUrl.clone();
  target.pathname = recipesListFor(request.nextUrl.pathname);
  return NextResponse.redirect(target);
}

export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api")) {
    if (isExemptApiPath(pathname)) return NextResponse.next();

    const maintenance = await ensureAppAvailable();
    return maintenance ?? NextResponse.next();
  }

  return (
    redirectLegacyUkrainian(req) ?? skipLocaleRoot(intlMiddleware(req), req)
  );
}

export const config = {
  // `privacy` and `connector` are public documents outside the [locale] tree
  // (stable URLs for the AI connector directory listing).
  // `external-auth` is excluded: those pages live outside the [locale] tree
  // (no locale prefix), so the i18n middleware must not redirect them to
  // /<locale>/external-auth, which 404s.
  matcher: [
    "/((?!api|ingest|_next|_vercel|external-auth|privacy|connector|.*\\..*).*)",
    "/api/:path*",
  ],
};
