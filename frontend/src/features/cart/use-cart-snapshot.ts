"use client";

import { useEffect, useState } from "react";

import { ApiError, apiFetch } from "@/lib/api";
import type { AuthUser, CartDto, PublicProductSummaryDto } from "@/lib/auth-types";
import {
  clearGuestCart,
  pushCartMergeWarnings,
  readGuestCart,
  setGuestCartItemQuantity,
} from "@/lib/guest-cart";

export interface CartSnapshotState {
  ready: boolean;
  user: AuthUser | null;
  isAuthenticated: boolean;
  quantitiesByProduct: Record<string, number>;
  totalUnits: number;
  wishlistedIds: ReadonlySet<string>;
}

let currentState: CartSnapshotState = {
  ready: false,
  user: null,
  isAuthenticated: false,
  quantitiesByProduct: {},
  totalUnits: 0,
  wishlistedIds: new Set<string>(),
};

const listeners = new Set<() => void>();
let inflightRefresh: Promise<CartSnapshotState> | null = null;
let globalEventsBound = false;

export function broadcastAdminEvent(): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const channel = new BroadcastChannel("enku_admin_events");
    channel.postMessage({ type: "admin_notification_refresh", ts: Date.now() });
    channel.close();
  } catch {
    // BroadcastChannel is best-effort only
  }
}

export function notifyGuestCartAdded(
  productId: string,
  quantity: number,
  addedQuantity: number
): void {
  if (typeof window === "undefined" || addedQuantity <= 0 || quantity <= 0) {
    return;
  }
  void Promise.resolve()
    .then(() =>
      apiFetch("/api/v1/cart/events/add", {
        method: "POST",
        body: JSON.stringify({ productId, quantity, addedQuantity }),
      })
    )
    .then(() => {
      broadcastAdminEvent();
    })
    .catch(() => {
      // Notification is non-blocking so local 0ms guest cart updates never stall
    });
}

interface PendingProductSync {
  desiredQty: number;
  confirmedQty: number;
  maxStock?: number;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  onError?: (message: string) => void;
}

const pendingSyncByProduct = new Map<string, PendingProductSync>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function recomputeTotalUnits(quantitiesByProduct: Record<string, number>): number {
  let sum = 0;
  for (const qty of Object.values(quantitiesByProduct)) {
    if (qty > 0) sum += qty;
  }
  return sum;
}

function setOptimisticQuantityInMemory(productId: string, nextQty: number): void {
  const nextMap = { ...currentState.quantitiesByProduct };
  if (nextQty <= 0) {
    delete nextMap[productId];
  } else {
    nextMap[productId] = nextQty;
  }
  currentState = {
    ...currentState,
    quantitiesByProduct: nextMap,
    totalUnits: recomputeTotalUnits(nextMap),
  };
  emitChange();
}

function buildStateFromCartDto(
  user: AuthUser,
  cart: CartDto,
  wishlistedIds: ReadonlySet<string> = currentState.wishlistedIds
): CartSnapshotState {
  const quantitiesByProduct: Record<string, number> = {};
  for (const line of cart.items) {
    quantitiesByProduct[line.productId] = line.quantity;
  }
  // Preserve any newer optimistic quantities still awaiting background sync
  for (const [pid, entry] of pendingSyncByProduct.entries()) {
    if (entry.timer !== null || entry.inFlight) {
      if (entry.desiredQty <= 0) {
        delete quantitiesByProduct[pid];
      } else {
        quantitiesByProduct[pid] = entry.desiredQty;
      }
    }
  }
  return {
    ready: true,
    user,
    isAuthenticated: true,
    quantitiesByProduct,
    totalUnits: recomputeTotalUnits(quantitiesByProduct),
    wishlistedIds,
  };
}

function buildStateFromGuestStorage(): CartSnapshotState {
  const guestItems = readGuestCart();
  const quantitiesByProduct: Record<string, number> = {};
  for (const line of guestItems) {
    quantitiesByProduct[line.productId] = line.quantity;
  }
  // Preserve any newer optimistic quantities still awaiting background sync (e.g. while !ready)
  for (const [pid, entry] of pendingSyncByProduct.entries()) {
    if (entry.timer !== null || entry.inFlight) {
      if (entry.desiredQty <= 0) {
        delete quantitiesByProduct[pid];
      } else {
        quantitiesByProduct[pid] = entry.desiredQty;
      }
    }
  }
  return {
    ready: true,
    user: null,
    isAuthenticated: false,
    quantitiesByProduct,
    totalUnits: recomputeTotalUnits(quantitiesByProduct),
    wishlistedIds: new Set<string>(),
  };
}

export function applyServerCartToSnapshot(cart: CartDto): void {
  if (!currentState.user) {
    void refreshCartSnapshot();
    return;
  }
  currentState = buildStateFromCartDto(currentState.user, cart);
  emitChange();
}

export async function refreshCartSnapshot(): Promise<CartSnapshotState> {
  if (typeof window === "undefined") {
    return currentState;
  }
  if (inflightRefresh) {
    return inflightRefresh;
  }
  // Immediately hydrate guest quantities from localStorage before network check so
  // initial guest UI has 0 ms latency
  if (!currentState.ready) {
    const guestInitial = buildStateFromGuestStorage();
    if (guestInitial.totalUnits > 0) {
      currentState = { ...guestInitial, ready: false };
      emitChange();
    }
  }

  inflightRefresh = (async () => {
    try {
      let user: AuthUser;
      try {
        user = await apiFetch<AuthUser>("/api/v1/auth/me");
      } catch {
        currentState = buildStateFromGuestStorage();
        emitChange();
        return currentState;
      }

      const leftoverGuest = readGuestCart();
      let accountCart: CartDto | null = null;
      if (leftoverGuest.length > 0) {
        try {
          const merged = await apiFetch<CartDto>("/api/v1/cart/merge", {
            method: "POST",
            body: JSON.stringify({ items: leftoverGuest }),
          });
          if (merged.warnings && merged.warnings.length > 0) {
            pushCartMergeWarnings(merged.warnings);
          }
          clearGuestCart();
          accountCart = merged;
        } catch {
          accountCart = await apiFetch<CartDto>("/api/v1/cart").catch(() => null);
        }
      } else {
        accountCart = await apiFetch<CartDto>("/api/v1/cart").catch(() => null);
      }

      const wishlistSet = await apiFetch<PublicProductSummaryDto[]>("/api/v1/account/wishlist")
        .then((items) => new Set(items.map((i) => i.id)))
        .catch(() => new Set<string>());

      if (accountCart) {
        currentState = buildStateFromCartDto(user, accountCart, wishlistSet);
      } else {
        currentState = {
          ready: true,
          user,
          isAuthenticated: true,
          quantitiesByProduct: currentState.isAuthenticated
            ? currentState.quantitiesByProduct
            : {},
          totalUnits: currentState.isAuthenticated ? currentState.totalUnits : 0,
          wishlistedIds: wishlistSet,
        };
      }
      emitChange();
      return currentState;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

async function flushProductSync(productId: string): Promise<void> {
  const entry = pendingSyncByProduct.get(productId);
  if (!entry || entry.inFlight) return;
  entry.timer = null;
  entry.inFlight = true;

  if (!currentState.ready) {
    try {
      await refreshCartSnapshot();
    } catch {
      // Ignore refresh failure; guest fallback below will handle unauthenticated state
    }
  }

  if (!currentState.isAuthenticated || !currentState.user) {
    const guestTarget = entry.desiredQty;
    const prevGuestQty = entry.confirmedQty;
    const maxStock = entry.maxStock;
    entry.inFlight = false;
    entry.confirmedQty = guestTarget;
    pendingSyncByProduct.delete(productId);
    setGuestCartItemQuantity(productId, guestTarget, maxStock);
    currentState = buildStateFromGuestStorage();
    emitChange();
    if (guestTarget > prevGuestQty) {
      notifyGuestCartAdded(productId, guestTarget, guestTarget - prevGuestQty);
    }
    return;
  }

  const targetQty = entry.desiredQty;

  try {
    const updatedCart =
      targetQty <= 0
        ? await apiFetch<CartDto>(`/api/v1/cart/items/${productId}`, {
            method: "DELETE",
          })
        : await apiFetch<CartDto>(`/api/v1/cart/items/${productId}`, {
            method: "PUT",
            body: JSON.stringify({ quantity: targetQty }),
          });

    entry.inFlight = false;
    const prevConfirmed = entry.confirmedQty;
    entry.confirmedQty = targetQty;
    if (targetQty > prevConfirmed) {
      broadcastAdminEvent();
    }

    // If the user clicked +/- again while the request was in flight, send the latest value once
    if (entry.desiredQty !== targetQty) {
      void flushProductSync(productId);
      return;
    }

    pendingSyncByProduct.delete(productId);
    if (currentState.user) {
      currentState = buildStateFromCartDto(currentState.user, updatedCart);
      emitChange();
    }
  } catch (err) {
    entry.inFlight = false;
    const rollbackQty = entry.confirmedQty;
    const errorCallback = entry.onError;
    pendingSyncByProduct.delete(productId);
    setOptimisticQuantityInMemory(productId, rollbackQty);
    const msg = err instanceof ApiError ? err.message : "Unable to update cart.";
    errorCallback?.(msg);
  }
}

/**
 * Updates cart quantity in 0 ms optimistically and coalesces rapid +/- clicks
 * into a single background network request with rollback on server error.
 */
export function setSnapshotProductQuantityOptimistic(
  productId: string,
  nextQty: number,
  availableStock: number,
  onError?: (message: string) => void
): void {
  const maxStock = availableStock > 0 ? availableStock : undefined;
  const clamped =
    availableStock > 0 ? Math.max(0, Math.min(nextQty, availableStock)) : Math.max(0, nextQty);

  const existing = pendingSyncByProduct.get(productId);
  const confirmedQty =
    existing !== undefined
      ? existing.confirmedQty
      : (currentState.quantitiesByProduct[productId] ?? 0);

  // Instant 0 ms UI update across button & SiteHeader badge
  setOptimisticQuantityInMemory(productId, clamped);

  // If already known to be a guest, persist directly in localStorage in 0 ms with zero blocking HTTP calls
  if (currentState.ready && !currentState.isAuthenticated) {
    setGuestCartItemQuantity(productId, clamped, maxStock);
    if (clamped > confirmedQty) {
      notifyGuestCartAdded(productId, clamped, clamped - confirmedQty);
    }
    return;
  }

  // Mutate the existing sync entry in-place so an in-flight flushProductSync call
  // observes the latest desiredQty instead of reading a stale object reference.
  if (existing) {
    if (existing.timer) {
      clearTimeout(existing.timer);
      existing.timer = null;
    }
    existing.desiredQty = clamped;
    existing.maxStock = maxStock;
    existing.onError = onError;
    if (!existing.inFlight) {
      existing.timer = setTimeout(() => {
        void flushProductSync(productId);
      }, 120);
    }
    return;
  }

  const syncEntry: PendingProductSync = {
    desiredQty: clamped,
    confirmedQty,
    maxStock,
    timer: null,
    inFlight: false,
    onError,
  };
  pendingSyncByProduct.set(productId, syncEntry);
  syncEntry.timer = setTimeout(() => {
    void flushProductSync(productId);
  }, 120);
}

/**
 * Adjusts a product's cart quantity by a relative delta (+1 / -1) against the latest
 * in-memory snapshot quantity so rapid clicks never lose increments before re-render.
 */
export function adjustSnapshotProductQuantityOptimistic(
  productId: string,
  delta: number,
  availableStock: number,
  onError?: (message: string) => void
): void {
  const currentQty = currentState.quantitiesByProduct[productId] ?? 0;
  setSnapshotProductQuantityOptimistic(productId, currentQty + delta, availableStock, onError);
}

export async function toggleSnapshotWishlist(
  productId: string
): Promise<{ saved: boolean; unauthenticated: boolean }> {
  if (!currentState.ready) {
    await refreshCartSnapshot();
  }
  if (!currentState.isAuthenticated) {
    return { saved: false, unauthenticated: true };
  }

  const wasSaved = currentState.wishlistedIds.has(productId);
  const nextSaved = !wasSaved;

  // 0 ms optimistic update
  const optimisticSet = new Set(currentState.wishlistedIds);
  if (nextSaved) {
    optimisticSet.add(productId);
  } else {
    optimisticSet.delete(productId);
  }
  currentState = { ...currentState, wishlistedIds: optimisticSet };
  emitChange();

  try {
    if (nextSaved) {
      await apiFetch<void>(`/api/v1/account/wishlist/${productId}`, { method: "POST" });
    } else {
      await apiFetch<void>(`/api/v1/account/wishlist/${productId}`, { method: "DELETE" });
    }
    return { saved: nextSaved, unauthenticated: false };
  } catch (err) {
    // Roll back on failure
    const rollbackSet = new Set(currentState.wishlistedIds);
    if (wasSaved) {
      rollbackSet.add(productId);
    } else {
      rollbackSet.delete(productId);
    }
    currentState = { ...currentState, wishlistedIds: rollbackSet };
    emitChange();
    if (err instanceof ApiError && err.status === 401) {
      return { saved: false, unauthenticated: true };
    }
    return { saved: wasSaved, unauthenticated: false };
  }
}

function bindWindowListenersOnce(): void {
  if (globalEventsBound || typeof window === "undefined") return;
  globalEventsBound = true;

  window.addEventListener("enku:cart-updated", () => {
    if (currentState.ready && !currentState.isAuthenticated) {
      currentState = buildStateFromGuestStorage();
      emitChange();
    } else {
      void refreshCartSnapshot();
    }
  });

  window.addEventListener("enku:auth-updated", () => {
    pendingSyncByProduct.clear();
    void refreshCartSnapshot();
  });

  window.addEventListener("storage", (ev) => {
    if (ev.key === "enku_guest_cart_v1" && !currentState.isAuthenticated) {
      currentState = buildStateFromGuestStorage();
      emitChange();
    }
  });
}

export function useCartSnapshot(): CartSnapshotState {
  const [snapshot, setSnapshot] = useState<CartSnapshotState>(currentState);

  useEffect(() => {
    bindWindowListenersOnce();
    const onUpdate = () => setSnapshot(currentState);
    listeners.add(onUpdate);

    if (!currentState.ready) {
      void refreshCartSnapshot();
    } else {
      setSnapshot(currentState);
    }

    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return snapshot;
}
