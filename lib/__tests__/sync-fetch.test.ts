import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session-state", () => ({
  isSignedIn: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

import * as Sentry from "@sentry/nextjs";
import { isSignedIn } from "@/lib/auth/session-state";
import { KEEPALIVE_MAX_BODY_BYTES, syncFetch } from "../sync-fetch";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("syncFetch", () => {
  describe("when not signed in", () => {
    it("does not call fetch", () => {
      vi.mocked(isSignedIn).mockReturnValue(false);

      syncFetch("/api/test", { method: "POST" });

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("when signed in", () => {
    beforeEach(() => {
      vi.mocked(isSignedIn).mockReturnValue(true);
    });

    it("sends the write so the browser finishes it after the page closes", () => {
      syncFetch("/api/test", { method: "POST", body: '{"x":1}' });

      expect(fetchMock).toHaveBeenCalledWith("/api/test", {
        method: "POST",
        body: '{"x":1}',
        keepalive: true,
      });
    });

    it("sends a body over the browser's keepalive cap as a normal request", () => {
      const largeBody = "x".repeat(KEEPALIVE_MAX_BODY_BYTES + 1);

      syncFetch("/api/test", { method: "POST", body: largeBody });

      expect(fetchMock).toHaveBeenCalledWith("/api/test", {
        method: "POST",
        body: largeBody,
      });
    });

    it("resends as a normal request when the browser refuses keepalive", async () => {
      fetchMock
        .mockRejectedValueOnce(new TypeError("keepalive quota exceeded"))
        .mockResolvedValueOnce(new Response(null, { status: 200 }));

      syncFetch("/api/test", { method: "PATCH", body: '{"x":1}' });

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock).toHaveBeenLastCalledWith("/api/test", {
        method: "PATCH",
        body: '{"x":1}',
      });
    });

    it("measures the cap in bytes, not characters", () => {
      const cyrillicBody = "ї".repeat(KEEPALIVE_MAX_BODY_BYTES / 2 + 1);

      syncFetch("/api/test", { method: "PATCH", body: cyrillicBody });

      expect(fetchMock).toHaveBeenCalledWith("/api/test", {
        method: "PATCH",
        body: cyrillicBody,
      });
    });

    it("does not throw when fetch rejects (network error)", async () => {
      fetchMock.mockRejectedValue(new Error("network error"));

      expect(() => syncFetch("/api/test")).not.toThrow();
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    });

    it("does not call Sentry on network errors", async () => {
      fetchMock.mockRejectedValue(new Error("network error"));

      syncFetch("/api/test");
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it("captures a Sentry exception when the server returns a non-ok status", async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

      syncFetch("/api/test", { method: "POST" });

      await vi.waitFor(() =>
        expect(Sentry.captureException).toHaveBeenCalledOnce(),
      );
      const error = vi.mocked(Sentry.captureException).mock
        .calls[0][0] as Error;
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toContain("500");
      expect(error.message).toContain("/api/test");
    });

    it("does not capture transient upstream statuses (502/503/504)", async () => {
      for (const status of [502, 503, 504]) {
        fetchMock.mockResolvedValueOnce(new Response(null, { status }));
        syncFetch("/api/test", { method: "POST" });
      }

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it("does not capture a 404: the record is already gone on the server", async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

      syncFetch("/api/test", { method: "DELETE" });

      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it("does not call Sentry when the response is ok", async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

      syncFetch("/api/test");
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(Sentry.captureException).not.toHaveBeenCalled();
    });
  });
});
