import { CartItem, MenuItem } from '../types';
import type { BootstrapResponse } from '../services/api';

/**
 * Maps backend stored carts into frontend MenuItem-backed CartItem records.
 */
export function mapStoredCarts(
  rawCarts: BootstrapResponse['carts'],
  menuItems: MenuItem[]
): Record<string, CartItem[]> {
  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const nextCarts: Record<string, CartItem[]> = {};

  for (const [restId, storedList] of Object.entries(rawCarts)) {
    const mapped = storedList
      .map((entry) => {
        const found = menuMap.get(entry.id);
        const item: MenuItem = found ?? {
          id: entry.id,
          restaurantId: restId,
          name: entry.name,
          description: entry.description,
          price: entry.price,
          category: entry.category,
          isVeg: entry.isVeg,
          imageUrl: entry.imageUrl,
        };
        return { item, quantity: entry.quantity };
      })
      .filter((c) => c.quantity > 0);

    if (mapped.length > 0) {
      nextCarts[restId] = mapped;
    }
  }

  return nextCarts;
}

/**
 * Reconciles polled backend carts with in-memory carts without overwriting
 * restaurants that currently have a local cart mutation in flight.
 */
export function mergeServerCarts(
  localCarts: Record<string, CartItem[]>,
  serverCarts: Record<string, CartItem[]>,
  pendingRestaurantIds: ReadonlySet<string>
): Record<string, CartItem[]> {
  const merged: Record<string, CartItem[]> = {};
  const allKeys = new Set([
    ...Object.keys(serverCarts),
    ...Array.from(pendingRestaurantIds),
  ]);

  for (const restId of allKeys) {
    if (pendingRestaurantIds.has(restId)) {
      const localItems = localCarts[restId] ?? [];
      if (localItems.length > 0) {
        merged[restId] = localItems;
      }
    } else {
      const serverItems = serverCarts[restId] ?? [];
      if (serverItems.length > 0) {
        merged[restId] = serverItems;
      }
    }
  }

  return merged;
}

export function cartsEqual(
  a: Record<string, CartItem[]>,
  b: Record<string, CartItem[]>
): boolean {
  const keysA = Object.keys(a).filter((k) => (a[k]?.length ?? 0) > 0);
  const keysB = Object.keys(b).filter((k) => (b[k]?.length ?? 0) > 0);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    const listA = a[k] ?? [];
    const listB = b[k] ?? [];
    if (listA.length !== listB.length) return false;
    for (let i = 0; i < listA.length; i++) {
      if (
        listA[i].item.id !== listB[i].item.id ||
        listA[i].quantity !== listB[i].quantity
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Race-condition guard preventing out-of-order async responses (from rapid
 * persona switches or superseded background polls) from overwriting newer state.
 */
export function shouldCommitSyncResult(params: {
  aborted: boolean;
  capturedEpoch: number;
  currentEpoch: number;
  capturedUserId: string;
  currentUserId: string;
  startedSeq: number;
  currentSeq: number;
  force: boolean;
}): boolean {
  const {
    aborted,
    capturedEpoch,
    currentEpoch,
    capturedUserId,
    currentUserId,
    startedSeq,
    currentSeq,
    force,
  } = params;

  if (aborted) return false;
  if (capturedEpoch !== currentEpoch) return false;
  if (capturedUserId !== currentUserId) return false;
  if (!force && startedSeq !== currentSeq) return false;
  return true;
}
