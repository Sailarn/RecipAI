import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

vi.mock("@/lib/auth/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
}));

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/db/schema/recipes", () => ({
  recipes: {},
}));

import { db } from "@/db";
import { auth } from "@/lib/auth/auth";
import { DELETE, GET, PATCH } from "../route";

const mockSession = { user: { id: "user-1" } };

function makeGetRequest(id: string) {
  return {
    req: new Request(
      `http://localhost/api/recipes/${id}`,
    ) as unknown as NextRequest,
    params: { params: Promise.resolve({ id }) },
  };
}

function setupSelectChain(rows: unknown[]) {
  const mockLimit = vi.fn().mockResolvedValue(rows);
  const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit });
  const mockFrom = vi.fn().mockReturnValue({ where: mockWhere });
  vi.mocked(db.select).mockReturnValue({ from: mockFrom } as any);
  return { mockFrom, mockWhere, mockLimit };
}

function makePatchRequest(id: string, body: object) {
  return {
    req: new Request(`http://localhost/api/recipes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }) as unknown as NextRequest,
    params: { params: Promise.resolve({ id }) },
  };
}

function makeDeleteRequest(id: string) {
  return {
    req: new Request(`http://localhost/api/recipes/${id}`, {
      method: "DELETE",
    }) as unknown as NextRequest,
    params: { params: Promise.resolve({ id }) },
  };
}

function setupUpdateChain(matchedRows: Array<{ id: string }> = [{ id: "r1" }]) {
  const mockReturning = vi.fn().mockResolvedValue(matchedRows);
  const mockWhere = vi.fn().mockReturnValue({ returning: mockReturning });
  const mockSet = vi.fn().mockReturnValue({ where: mockWhere });
  vi.mocked(db.update).mockReturnValue({ set: mockSet } as any);
  return { mockSet, mockWhere };
}

function setupDeleteChain(matchedRows: Array<{ id: string }> = [{ id: "r1" }]) {
  const mockReturning = vi.fn().mockResolvedValue(matchedRows);
  const mockWhere = vi.fn().mockReturnValue({ returning: mockReturning });
  vi.mocked(db.delete).mockReturnValue({ where: mockWhere } as any);
  return { mockWhere };
}

describe("GET /api/recipes/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as any);
    const { req, params } = makeGetRequest("r1");

    const res = await GET(req, params);

    expect(res.status).toBe(401);
  });

  it("returns the owner's recipe when found", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const row = { id: "r1", title: "Mine", userId: "user-1" };
    setupSelectChain([row]);
    const { req, params } = makeGetRequest("r1");

    const res = await GET(req, params);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipe: row });
  });

  it("returns 404 when the recipe is not the user's / does not exist", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    setupSelectChain([]);
    const { req, params } = makeGetRequest("r1");

    const res = await GET(req, params);

    expect(res.status).toBe(404);
  });

  it("scopes the lookup to the authenticated user", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockWhere } = setupSelectChain([{ id: "r1" }]);
    const { req, params } = makeGetRequest("r1");

    await GET(req, params);

    expect(mockWhere).toHaveBeenCalled();
  });
});

describe("PATCH /api/recipes/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as any);
    const { req, params } = makePatchRequest("r1", { title: "Updated" });

    const res = await PATCH(req, params);

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: "Unauthorized" });
  });

  it("returns ok:true when authenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    setupUpdateChain();
    const { req, params } = makePatchRequest("r1", { title: "Updated" });

    const res = await PATCH(req, params);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });
  });

  it("returns 404 when no recipe of the user's matches", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    setupUpdateChain([]);
    const { req, params } = makePatchRequest("missing", { title: "Updated" });

    const res = await PATCH(req, params);

    expect(res.status).toBe(404);
  });

  it("sets updatedAt timestamp on update", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", { title: "Updated" });

    await PATCH(req, params);

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Updated",
        updatedAt: expect.any(Date),
      }),
    );
  });

  it("keeps updatedAt for a write of only the ingredient links", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", {
      canonicalIngredientIds: ["salt", ""],
      unrecognizedIngredients: ["to taste"],
    });

    await PATCH(req, params);

    const setArg = mockSet.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(setArg.canonicalIngredientIds).toEqual(["salt", ""]);
    expect(setArg).not.toHaveProperty("updatedAt");
  });

  it("sets updatedAt when an edit comes with the links", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", {
      title: "Edited",
      canonicalIngredientIds: ["salt"],
    });

    await PATCH(req, params);

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ updatedAt: expect.any(Date) }),
    );
  });

  it("coerces a string createdAt to a Date so Drizzle never crashes (keep-mine snapshot)", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", {
      title: "Kept",
      createdAt: "2026-06-15T10:00:00.000Z",
      updatedAt: "2026-06-15T10:05:00.000Z",
    });

    await PATCH(req, params);

    const setArg = mockSet.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(typeof setArg.createdAt).not.toBe("string");
    expect(setArg.updatedAt).toBeInstanceOf(Date);
  });

  it("scopes update to the authenticated user", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockWhere } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", { title: "Updated" });

    await PATCH(req, params);

    // .where() must be called (scopes by id AND userId)
    expect(mockWhere).toHaveBeenCalled();
  });

  it("ignores public visibility from normal updates", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const { req, params } = makePatchRequest("r1", { isPublic: true });

    await PATCH(req, params);

    expect(mockSet.mock.calls[0]?.[0]).not.toHaveProperty("isPublic");
  });

  it("updates the section catalog atomically with recipe content", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockSet } = setupUpdateChain();
    const sections = [{ id: "dough", name: "Dough", order: 0 }];
    const { req, params } = makePatchRequest("r1", { sections });

    await PATCH(req, params);

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ sections, updatedAt: expect.any(Date) }),
    );
  });
});

describe("DELETE /api/recipes/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as any);
    const { req, params } = makeDeleteRequest("r1");

    const res = await DELETE(req, params);

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: "Unauthorized" });
  });

  it("returns ok:true when authenticated", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    setupDeleteChain();
    const { req, params } = makeDeleteRequest("r1");

    const res = await DELETE(req, params);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });
  });

  it("returns 404 when no recipe of the user's matches", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    setupDeleteChain([]);
    const { req, params } = makeDeleteRequest("missing");

    const res = await DELETE(req, params);

    expect(res.status).toBe(404);
  });

  it("scopes delete to the authenticated user", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(mockSession as any);
    const { mockWhere } = setupDeleteChain();
    const { req, params } = makeDeleteRequest("r1");

    await DELETE(req, params);

    expect(mockWhere).toHaveBeenCalled();
  });
});
