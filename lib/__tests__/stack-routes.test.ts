import { describe, expect, it } from "vitest";
import {
  ancestorChain,
  matchStackRoute,
  type StackRoute,
} from "@/lib/stack-routes";

const TEST_ROUTES: StackRoute[] = [
  {
    pattern: /^\/([^/]+)\/recipes$/,
    element: ({ locale }) => `list:${locale}`,
  },
  {
    pattern: /^\/([^/]+)\/recipes\/(?!parse$)([^/]+)$/,
    parent: ({ locale }) => `/${locale}/recipes`,
    element: ({ params }) => `detail:${params[0]}`,
  },
  {
    pattern: /^\/([^/]+)\/recipes\/([^/]+)\/edit$/,
    parent: ({ locale, params }) => `/${locale}/recipes/${params[0]}`,
    element: ({ params }) => `edit:${params[0]}`,
  },
  {
    pattern: /^\/([^/]+)\/orphan$/,
    parent: ({ locale }) => `/${locale}/unregistered`,
    element: () => "orphan",
  },
];

describe("matchStackRoute", () => {
  it("returns the route with the locale and the remaining params", () => {
    const matched = matchStackRoute(TEST_ROUTES, "/en/recipes/abc/edit");

    expect(matched?.route).toBe(TEST_ROUTES[2]);
    expect(matched?.match).toEqual({ locale: "en", params: ["abc"] });
  });

  it("returns null for a path no route declares", () => {
    expect(matchStackRoute(TEST_ROUTES, "/en/recipes/parse")).toBeNull();
  });
});

describe("ancestorChain", () => {
  describe("for a root page", () => {
    it("is empty", () => {
      expect(ancestorChain(TEST_ROUTES, "/en/recipes")).toEqual([]);
    });
  });

  describe("for a page one level down", () => {
    it("holds its parent", () => {
      expect(ancestorChain(TEST_ROUTES, "/uk/recipes/abc")).toEqual([
        { href: "/uk/recipes", element: "list:uk" },
      ]);
    });
  });

  describe("for a page two levels down", () => {
    it("lists the ancestors from the root down", () => {
      expect(ancestorChain(TEST_ROUTES, "/en/recipes/abc/edit")).toEqual([
        { href: "/en/recipes", element: "list:en" },
        { href: "/en/recipes/abc", element: "detail:abc" },
      ]);
    });
  });

  describe("when the parent is not declared", () => {
    it("stops there instead of guessing", () => {
      expect(ancestorChain(TEST_ROUTES, "/en/orphan")).toEqual([]);
    });
  });

  describe("for an unknown path", () => {
    it("is empty", () => {
      expect(ancestorChain(TEST_ROUTES, "/en/nowhere")).toEqual([]);
    });
  });

  describe("when parents form a cycle", () => {
    it("stops at the depth limit", () => {
      const cyclic: StackRoute[] = [
        {
          pattern: /^\/([^/]+)\/a$/,
          parent: ({ locale }) => `/${locale}/b`,
          element: () => "a",
        },
        {
          pattern: /^\/([^/]+)\/b$/,
          parent: ({ locale }) => `/${locale}/a`,
          element: () => "b",
        },
      ];

      const chain = ancestorChain(cyclic, "/en/a");

      expect(chain.length).toBeLessThanOrEqual(5);
    });
  });
});
