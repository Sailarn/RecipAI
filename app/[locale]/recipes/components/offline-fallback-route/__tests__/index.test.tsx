/**
 * @vitest-environment happy-dom
 */
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineFallbackRoute } from "..";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
}));

const stack = vi.hoisted(() => ({
  isRebuiltPage: false,
  canPop: false,
  elementFor: (href: string) => <div>view of {href}</div>,
}));

vi.mock("@/lib/transitions", () => ({ useNavigate: () => navigation }));
vi.mock("@/lib/navigation-stack", () => ({
  useIsRebuiltPage: () => stack.isRebuiltPage,
  useNavigationStack: () => stack,
}));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("@/components/recipe-detail", () => ({
  RecipeDetail: ({ recipeId }: { recipeId: string }) => (
    <div>recipe {recipeId}</div>
  ),
}));

function openAt(pathname: string) {
  history.replaceState(null, "", pathname);
  render(<OfflineFallbackRoute />);
}

describe("OfflineFallbackRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stack.isRebuiltPage = false;
    stack.canPop = false;
  });

  it("makes way for the address's own view when the stack rebuilt the pages beneath", () => {
    stack.canPop = true;

    openAt("/en/recipes/abc/edit");

    expect(navigation.replace).toHaveBeenCalledWith(
      "/en/recipes/abc/edit",
      expect.anything(),
    );
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("does nothing in a list rebuilt beneath an opened recipe", () => {
    stack.isRebuiltPage = true;

    openAt("/en/recipes/abc/edit");

    expect(window.location.pathname).toBe("/en/recipes/abc/edit");
    expect(navigation.push).not.toHaveBeenCalled();
  });

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("does nothing when the list is opened at its own address", () => {
    openAt("/en/recipes");

    expect(window.location.pathname).toBe("/en/recipes");
    expect(navigation.push).not.toHaveBeenCalled();
  });

  describe("when the service worker served the list for a page it couldn't load", () => {
    it("opens the recipe the address points at, over the list", () => {
      openAt("/en/recipes/recipe-1");

      expect(navigation.push).toHaveBeenCalledWith(
        "/en/recipes/recipe-1",
        expect.objectContaining({
          props: { recipeId: "recipe-1", locale: "en" },
        }),
      );
    });

    it("puts the list's own address beneath the recipe, for Back", () => {
      const addressBeforePush: string[] = [];
      navigation.push.mockImplementation(() =>
        addressBeforePush.push(window.location.pathname),
      );

      openAt("/en/recipes/recipe-1");

      expect(addressBeforePush).toEqual(["/en/recipes"]);
    });

    it("opens the recipe behind an edit address too", () => {
      openAt("/en/recipes/recipe-1/edit");

      expect(navigation.push).toHaveBeenCalledWith(
        "/en/recipes/recipe-1",
        expect.anything(),
      );
    });

    it("shows the list at its own address for any other page", () => {
      openAt("/en/some/unknown/page");

      expect(window.location.pathname).toBe("/en/recipes");
      expect(navigation.push).not.toHaveBeenCalled();
    });
  });
});
