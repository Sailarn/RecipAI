/**
 * @vitest-environment happy-dom
 */

import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigationMock = vi.hoisted(() => ({ pathname: "/en/recipes" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMock.pathname,
}));

import {
  clearNativePopPending,
  isNativePopPending,
  NavigationStackProvider,
  useNavigationStack,
} from "@/lib/navigation-stack";
import type { StackRoute } from "@/lib/stack-routes";

const STACK_ROUTES: StackRoute[] = [
  { pattern: /^\/([^/]+)\/recipes$/, element: () => <div>Recipe list</div> },
  {
    pattern: /^\/([^/]+)\/recipes\/([^/]+)$/,
    parent: ({ locale }) => `/${locale}/recipes`,
    element: () => <div>Recipe detail</div>,
  },
  {
    pattern: /^\/([^/]+)\/recipes\/([^/]+)\/edit$/,
    parent: ({ locale, params }) => `/${locale}/recipes/${params[0]}`,
    element: () => <div>Recipe detail</div>,
  },
];

function StackControls() {
  const stack = useNavigationStack();

  return (
    <>
      <span data-testid="entries">{stack.entries.length}</span>
      <span data-testid="top-content">
        {stack.entries[stack.entries.length - 1]?.element}
      </span>
      <button
        type="button"
        onClick={() => stack.push("/en/recipes/1", <div>Recipe</div>)}
      >
        Push
      </button>
      <button type="button" onClick={stack.pop}>
        Pop
      </button>
      <button
        type="button"
        onClick={() => stack.replaceTop("/en/recipes/2", <div>Owned copy</div>)}
      >
        ReplaceTop
      </button>
    </>
  );
}

function renderProvider(currentPage: ReactNode = <div>Recipes</div>) {
  return render(
    <NavigationStackProvider
      initialHref="/en/recipes"
      currentPage={currentPage}
    >
      <StackControls />
    </NavigationStackProvider>,
  );
}

function renderColdOpen(href: string) {
  navigationMock.pathname = href;
  return render(
    <NavigationStackProvider
      initialHref={href}
      currentPage={<div>Opened page</div>}
      stackRoutes={STACK_ROUTES}
    >
      <StackControls />
    </NavigationStackProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  navigationMock.pathname = "/en/recipes";
  clearNativePopPending();
  history.replaceState(null, "", "/en/recipes");
});

describe("NavigationStackProvider", () => {
  it("consumes the pushed browser entry on a programmatic pop", () => {
    const backSpy = vi.spyOn(history, "back").mockImplementation(() => {});
    const pushStateSpy = vi.spyOn(history, "pushState");
    renderProvider();

    act(() => screen.getByRole("button", { name: "Push" }).click());
    expect(screen.getByTestId("entries")).toHaveTextContent("2");

    act(() => screen.getByRole("button", { name: "Pop" }).click());

    expect(backSpy).toHaveBeenCalledOnce();
    expect(pushStateSpy).toHaveBeenCalledOnce();

    act(() => window.dispatchEvent(new PopStateEvent("popstate")));
    expect(screen.getByTestId("entries")).toHaveTextContent("1");
    expect(isNativePopPending()).toBe(false);
  });

  it("marks a browser-initiated pop as native", () => {
    renderProvider();
    act(() => screen.getByRole("button", { name: "Push" }).click());

    act(() => window.dispatchEvent(new PopStateEvent("popstate")));

    expect(screen.getByTestId("entries")).toHaveTextContent("1");
    expect(isNativePopPending()).toBe(true);
  });

  describe("replaceTop", () => {
    it("swaps the top entry's element without changing the stack depth", () => {
      const replaceStateSpy = vi.spyOn(history, "replaceState");
      const pushStateSpy = vi.spyOn(history, "pushState");
      renderProvider();

      act(() => screen.getByRole("button", { name: "Push" }).click());
      expect(screen.getByTestId("entries")).toHaveTextContent("2");
      pushStateSpy.mockClear();

      act(() => screen.getByRole("button", { name: "ReplaceTop" }).click());

      // Same depth — the entry below (recipes list) is still exactly one pop away.
      expect(screen.getByTestId("entries")).toHaveTextContent("2");
      expect(screen.getByTestId("top-content")).toHaveTextContent("Owned copy");
      expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/en/recipes/2");
      // Doesn't add a new history entry — that's the whole point.
      expect(pushStateSpy).not.toHaveBeenCalled();
    });

    it("pops straight to the entry beneath after a replaceTop, not back to the replaced one", () => {
      const backSpy = vi.spyOn(history, "back").mockImplementation(() => {});
      renderProvider();

      act(() => screen.getByRole("button", { name: "Push" }).click());
      act(() => screen.getByRole("button", { name: "ReplaceTop" }).click());
      act(() => screen.getByRole("button", { name: "Pop" }).click());

      expect(backSpy).toHaveBeenCalledOnce();
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));
      expect(screen.getByTestId("entries")).toHaveTextContent("1");
    });
  });

  describe("a router navigation while the route outlet keeps its element", () => {
    // In the app currentPage is Next.js's route outlet: one element that
    // renders whichever route is current.
    const routeOutlet = <div>Route outlet</div>;

    function renderOutletAt(href: string) {
      navigationMock.pathname = href;
      const ui = () => (
        <NavigationStackProvider
          initialHref={href}
          currentPage={routeOutlet}
          stackRoutes={STACK_ROUTES}
        >
          <StackControls />
        </NavigationStackProvider>
      );
      const view = render(ui());
      return {
        navigateTo(pathname: string) {
          navigationMock.pathname = pathname;
          view.rerender(ui());
        },
      };
    }

    it("rebuilds the pages beneath a stacked page it lands on", () => {
      const pushStateSpy = vi.spyOn(history, "pushState");
      const app = renderOutletAt("/en/recipes");

      app.navigateTo("/en/recipes/abc");

      expect(screen.getByTestId("entries")).toHaveTextContent("2");
      expect(screen.getByTestId("top-content")).toHaveTextContent(
        "Route outlet",
      );
      expect(pushStateSpy.mock.calls.map((call) => call[2])).toEqual([
        "/en/recipes/abc",
      ]);
    });

    it("leaves the stack alone on a page with nothing beneath", () => {
      const app = renderOutletAt("/en/recipes");

      app.navigateTo("/en/profile");

      expect(screen.getByTestId("entries")).toHaveTextContent("1");
      expect(screen.getByTestId("top-content")).toHaveTextContent(
        "Route outlet",
      );
    });

    it("brings the outlet back once it was popped off a rebuilt page", () => {
      vi.spyOn(history, "back").mockImplementation(() => {});
      const app = renderOutletAt("/en/recipes/abc");
      act(() => screen.getByRole("button", { name: "Pop" }).click());
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));
      app.navigateTo("/en/recipes");

      app.navigateTo("/en/profile");

      expect(screen.getByTestId("entries")).toHaveTextContent("1");
      expect(screen.getByTestId("top-content")).toHaveTextContent(
        "Route outlet",
      );
    });
  });

  describe("cold open on a stacked page", () => {
    it("rebuilds the pages beneath the opened one", () => {
      renderColdOpen("/en/recipes/abc/edit");

      expect(screen.getByTestId("entries")).toHaveTextContent("3");
      expect(screen.getByTestId("top-content")).toHaveTextContent(
        "Opened page",
      );
    });

    it("gives every rebuilt page its own browser history entry", () => {
      const replaceStateSpy = vi.spyOn(history, "replaceState");
      const pushStateSpy = vi.spyOn(history, "pushState");

      renderColdOpen("/en/recipes/abc/edit");

      expect(replaceStateSpy).toHaveBeenCalledWith(
        history.state,
        "",
        "/en/recipes",
      );
      expect(pushStateSpy.mock.calls.map((call) => call[2])).toEqual([
        "/en/recipes/abc",
        "/en/recipes/abc/edit",
      ]);
    });

    it("pops back to the rebuilt page beneath", async () => {
      vi.spyOn(history, "back").mockImplementation(() => {});
      renderColdOpen("/en/recipes/abc");

      act(() => screen.getByRole("button", { name: "Pop" }).click());
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));

      expect(screen.getByTestId("entries")).toHaveTextContent("1");
      await waitFor(() =>
        expect(screen.getByTestId("top-content")).toHaveTextContent(
          "Recipe list",
        ),
      );
    });

    it("mounts a rebuilt page only once the browser is idle", async () => {
      vi.spyOn(history, "back").mockImplementation(() => {});
      renderColdOpen("/en/recipes/abc");

      act(() => screen.getByRole("button", { name: "Pop" }).click());
      act(() => window.dispatchEvent(new PopStateEvent("popstate")));

      expect(screen.queryByText("Recipe list")).toBeNull();
      expect(await screen.findByText("Recipe list")).toBeTruthy();
    });

    it("leaves history alone for a root page", () => {
      const pushStateSpy = vi.spyOn(history, "pushState");

      renderColdOpen("/en/recipes");

      expect(screen.getByTestId("entries")).toHaveTextContent("1");
      expect(pushStateSpy).not.toHaveBeenCalled();
    });
  });
});
