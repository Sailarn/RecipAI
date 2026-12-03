import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session-state", () => ({
  isSignedIn: vi.fn().mockReturnValue(true),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

import type { Recipe } from "../schema";
import { syncCreate, syncDelete, syncUpdate } from "../supabase-sync";

const mockFetch = vi.fn();

beforeEach(() => {
  mockFetch.mockClear();
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockResolvedValue(new Response());
});

afterEach(async () => {
  // Drain any in-flight create barriers so they don't leak into the next test.
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

const mockRecipe: Recipe = {
  id: "recipe-1",
  title: "Test Recipe",
  servings: 4,
  ingredients: [],
  instructions: [],
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

describe("syncCreate", () => {
  it("sends POST to /api/recipes with recipe as JSON body", () => {
    syncCreate(mockRecipe);

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledWith("/api/recipes", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mockRecipe),
    });
  });

  it("does not throw when fetch rejects", async () => {
    mockFetch.mockRejectedValue(new Error("Network error"));

    expect(() => syncCreate(mockRecipe)).not.toThrow();
    // allow the rejected promise to settle without unhandled rejection
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalled());
  });
});

describe("syncUpdate", () => {
  it("sends PATCH to /api/recipes/:id with updates as JSON body", () => {
    const updates = { title: "Updated Title", servings: 6 };
    syncUpdate("recipe-1", updates);

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledWith("/api/recipes/recipe-1", {
      method: "PATCH",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
  });

  it("uses the correct recipe id in the URL", () => {
    syncUpdate("abc-123", { title: "New" });

    const url = mockFetch.mock.calls[0][0];
    expect(url).toBe("/api/recipes/abc-123");
  });

  it("does not throw when fetch rejects", async () => {
    mockFetch.mockRejectedValue(new Error("Network error"));

    expect(() => syncUpdate("recipe-1", { title: "X" })).not.toThrow();
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalled());
  });
});

describe("create barrier (serialization)", () => {
  it("delays a recipe's PATCH until its create POST resolves", async () => {
    let resolveCreate: (value: Response) => void = () => {};
    const createInFlight = new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });
    mockFetch.mockReturnValueOnce(createInFlight);
    mockFetch.mockResolvedValue(new Response());

    syncCreate(mockRecipe);
    syncUpdate("recipe-1", { title: "X" });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]?.method).toBe("POST");

    resolveCreate(new Response());

    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(mockFetch.mock.calls[1][1]?.method).toBe("PATCH");
  });

  it("holds an undo's re-create until the delete has landed", async () => {
    let resolveDelete: (value: Response) => void = () => {};
    mockFetch.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveDelete = resolve;
      }),
    );

    syncDelete("recipe-1");
    syncCreate(mockRecipe);

    expect(mockFetch).toHaveBeenCalledTimes(1);

    resolveDelete(new Response());

    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(mockFetch.mock.calls[1][1]?.method).toBe("POST");
  });

  it("sends a PATCH immediately when no create is pending", () => {
    syncUpdate("no-create-recipe", { title: "X" });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][1]?.method).toBe("PATCH");
  });
});

describe("syncDelete", () => {
  it("sends DELETE to /api/recipes/:id", () => {
    syncDelete("recipe-1");

    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledWith("/api/recipes/recipe-1", {
      method: "DELETE",
      keepalive: true,
    });
  });

  it("uses the correct recipe id in the URL", () => {
    syncDelete("xyz-456");

    const url = mockFetch.mock.calls[0][0];
    expect(url).toBe("/api/recipes/xyz-456");
  });

  it("does not throw when fetch rejects", async () => {
    mockFetch.mockRejectedValue(new Error("Network error"));

    expect(() => syncDelete("recipe-1")).not.toThrow();
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalled());
  });
});
