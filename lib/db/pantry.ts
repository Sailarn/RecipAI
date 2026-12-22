import { api } from "@/lib/routes";
import { syncFetch } from "@/lib/sync-fetch";
import { generateId } from "@/lib/utils";
import { db } from "./db";
import type { PantryItem, VocabularyIngredient } from "./schema";
import { createSyncQueue } from "./sync-queue";

const sendInOrder = createSyncQueue();

export async function getPantryItems(): Promise<PantryItem[]> {
  return db.pantry.toArray();
}

// Sync a pantry row to the server. Includes the ingredient record so the route
// can upsert it before the pantry row — prevents FK violations when the
// ingredient hasn't synced to Postgres yet (provisional race condition or
// canonical sync gap).
async function pantryUpsertRequest(item: PantryItem): Promise<RequestInit> {
  let ingredientData: VocabularyIngredient | undefined;
  if (item.ingredientId) {
    ingredientData = await db.ingredients.get(item.ingredientId);
  }
  const { syncedAt: _deviceOnly, ...row } = item;
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...row, ingredientData: ingredientData ?? null }),
  };
}

async function syncPantryUpsert(item: PantryItem): Promise<void> {
  const request = await pantryUpsertRequest(item);
  sendInOrder(item.id, () => syncFetch(api.pantry, request));
}

/** Sends one pantry row to the server; resolves to whether it was stored. */
export async function uploadPantryItem(item: PantryItem): Promise<boolean> {
  const response = await fetch(api.pantry, await pantryUpsertRequest(item));
  return response.ok;
}

/**
 * Rows this device added but never synced (while signed out, or offline) that
 * the server doesn't have yet. A row the server already has, by id or by
 * ingredient, is left to the server's copy, and a row that synced before and
 * is gone from the server was removed elsewhere.
 */
export function findUnsyncedPantryItems(
  local: PantryItem[],
  server: PantryItem[],
): PantryItem[] {
  const serverIds = new Set(server.map((item) => item.id));
  const serverIngredientIds = new Set(
    server.map((item) => item.ingredientId).filter(Boolean),
  );
  return local.filter(
    (item) =>
      !item.syncedAt &&
      !serverIds.has(item.id) &&
      !(item.ingredientId && serverIngredientIds.has(item.ingredientId)),
  );
}

export async function addPantryItem(
  input: Omit<PantryItem, "id" | "addedAt" | "qty" | "unit" | "cat"> & {
    qty?: number;
    unit?: string;
    cat?: string;
  },
): Promise<string> {
  const item: Omit<PantryItem, "id" | "addedAt"> = {
    ...input,
    qty: input.qty ?? 1,
    unit: input.unit ?? "pcs",
    cat: input.cat ?? "Other",
  };

  // One row per (user, ingredient): if this ingredient is already in the
  // pantry, update that row in place rather than inserting a duplicate. Items
  // without an ingredientId (free text) are always added fresh.
  if (item.ingredientId) {
    const existing = await db.pantry
      .where("ingredientId")
      .equals(item.ingredientId)
      .first();
    if (existing) {
      const merged: PantryItem = { ...existing, ...item, id: existing.id };
      await db.pantry.put(merged);
      await syncPantryUpsert(merged);
      return existing.id;
    }
  }

  const id = generateId();
  const pantryItem: PantryItem = { ...item, id, addedAt: new Date() };
  await db.pantry.add(pantryItem);
  await syncPantryUpsert(pantryItem);
  return id;
}

export async function removePantryItem(id: string): Promise<void> {
  await db.pantry.delete(id);
  sendInOrder(id, () =>
    syncFetch(api.pantry, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }),
  );
}

export async function togglePantryItem(id: string): Promise<void> {
  const item = await db.pantry.get(id);
  if (!item) return;
  const updated = { ...item, on: !item.on };
  await db.pantry.update(id, { on: updated.on });
  await syncPantryUpsert(updated);
}

// One transaction, so a failed write rolls the clear back instead of leaving
// the device with an empty pantry until the next sync.
export async function replacePantry(items: PantryItem[]): Promise<void> {
  await db.transaction("rw", db.pantry, async () => {
    await db.pantry.clear();
    await db.pantry.bulkPut(items);
  });
}
