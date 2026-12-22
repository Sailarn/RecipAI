/**
 * @vitest-environment happy-dom
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDocumentTitle } from "../use-document-title";

beforeEach(() => {
  document.title = "RecipAI";
});

describe("useDocumentTitle", () => {
  it("sets the tab title while the view is shown", () => {
    renderHook(() => useDocumentTitle("Borscht"));

    expect(document.title).toBe("Borscht");
  });

  it("puts the previous title back when the view goes away", () => {
    const { unmount } = renderHook(() => useDocumentTitle("Borscht"));

    unmount();

    expect(document.title).toBe("RecipAI");
  });

  it("follows a title change, such as a renamed recipe", () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: "Borscht" },
    });

    rerender({ title: "Green borscht" });

    expect(document.title).toBe("Green borscht");
  });

  it("leaves the title alone while there is none yet", () => {
    renderHook(() => useDocumentTitle(null));

    expect(document.title).toBe("RecipAI");
  });
});
