// @vitest-environment happy-dom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  readLastLocation,
  saveLastLocation,
  setResumeEnabled,
} from "@/lib/resume/last-location";
import { useResumeLocation } from "../use-resume-location";

const { replace, pathnameState } = vi.hoisted(() => ({
  replace: vi.fn(),
  pathnameState: { current: "/en/recipes" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.current,
  useRouter: () => ({ replace }),
}));

function land(path: string) {
  pathnameState.current = path.split("?")[0];
  window.history.replaceState(null, "", path);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  replace.mockReset();
  land("/en/recipes");
});

describe("useResumeLocation", () => {
  describe("cold start", () => {
    it("reopens the saved page when the launch lands on the list", () => {
      saveLastLocation({ path: "/en/recipes/abc", scrollTop: 0 });

      renderHook(() => useResumeLocation());

      expect(replace).toHaveBeenCalledWith("/en/recipes/abc");
    });

    it("keeps the saved page until the restore has landed", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });

      renderHook(() => useResumeLocation());

      expect(readLastLocation()?.path).toBe("/en/pantry");
    });

    it("lets a link opened from outside win", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });
      land("/en/recipes/shared-id");

      renderHook(() => useResumeLocation());

      expect(replace).not.toHaveBeenCalled();
      expect(readLastLocation()?.path).toBe("/en/recipes/shared-id");
    });

    it("does nothing with the setting off", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });
      setResumeEnabled(false);

      renderHook(() => useResumeLocation());

      expect(replace).not.toHaveBeenCalled();
    });
  });

  describe("same tab", () => {
    it("does not restore again after a reload", () => {
      saveLastLocation({ path: "/en/pantry", scrollTop: 0 });
      sessionStorage.setItem("recipai:session-started", "1");

      renderHook(() => useResumeLocation());

      expect(replace).not.toHaveBeenCalled();
    });
  });

  describe("saving", () => {
    it("saves each page navigated to", () => {
      sessionStorage.setItem("recipai:session-started", "1");
      const { rerender } = renderHook(() => useResumeLocation());

      land("/en/profile");
      rerender();

      expect(readLastLocation()).toEqual({ path: "/en/profile", scrollTop: 0 });
    });

    it("saves the scroll when the app is hidden", () => {
      sessionStorage.setItem("recipai:session-started", "1");
      const scroller = document.createElement("div");
      scroller.dataset.pageScroll = "top";
      document.body.append(scroller);
      renderHook(() => useResumeLocation());

      scroller.scrollTop = 640;
      window.dispatchEvent(new Event("pagehide"));

      expect(readLastLocation()).toEqual({
        path: "/en/recipes",
        scrollTop: 640,
      });
      scroller.remove();
    });
  });
});
