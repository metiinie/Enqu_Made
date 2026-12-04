/**
 * Browser guest cart storage (stores ONLY productId & integer quantity — never prices).
 * Automatically merges into the server-side account cart upon sign-in or registration.
 */

import { apiFetch } from "@/lib/api";
import type { CartDto } from "@/lib/auth-types";

export const GUEST_CART_STORAGE_KEY = "enku_guest_cart_v1";
export const CART_MERGE_WARNINGS_KEY = "enku_cart_merge_warnings_v1";

export interface GuestCartItem {
  productId: string;
  quantity: number;
}

export function notifyCartUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("enku:cart-updated"));
  }
}

export function notifyAuthUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("enku:auth-updated"));
  }
}

export function pushCartMergeWarnings(warnings: string[]): void {
  if (typeof window === "undefined" || warnings.length === 0) return;
  try {
    const existingRaw = window.sessionStorage.getItem(CART_MERGE_WARNINGS_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as string[]) : [];
    const merged = Array.from(new Set([...(Array.isArray(existing) ? existing : []), ...warnings]));
    window.sessionStorage.setItem(CART_MERGE_WARNINGS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore sessionStorage quota/security errors
  }
}

export function consumeCartMergeWarnings(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(CART_MERGE_WARNINGS_KEY);
    if (!raw) return [];
    window.sessionStorage.removeItem(CART_MERGE_WARNINGS_KEY);
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function parseGuestCartJson(raw: string | null): GuestCartItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cleaned: GuestCartItem[] = [];
    for (const entry of parsed) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as GuestCartItem).productId === "string" &&
        Number.isInteger((entry as GuestCartItem).quantity) &&
        (entry as GuestCartItem).quantity > 0
      ) {
        cleaned.push({
          productId: (entry as GuestCartItem).productId,
          quantity: (entry as GuestCartItem).quantity,
        });
      }
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function readGuestCart(): GuestCartItem[] {
  if (typeof window === "undefined") return [];
  return parseGuestCartJson(window.localStorage.getItem(GUEST_CART_STORAGE_KEY));
}

export function writeGuestCart(items: GuestCartItem[]): void {
  if (typeof window === "undefined") return;
  const filtered = items.filter((i) => i.quantity > 0);
  if (filtered.length === 0) {
    window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  } else {
    window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(filtered));
  }
  notifyCartUpdated();
}

export function addGuestCartItem(productId: string, delta = 1, maxStock?: number): GuestCartItem[] {
  const cap =
    typeof maxStock === "number" && Number.isFinite(maxStock)
      ? Math.max(0, Math.min(99, Math.floor(maxStock)))
      : 99;
  if (cap <= 0) {
    return readGuestCart();
  }
  const current = readGuestCart();
  const idx = current.findIndex((i) => i.productId === productId);
  if (idx >= 0 && current[idx]) {
    current[idx] = {
      productId,
      quantity: Math.min(cap, current[idx].quantity + delta),
    };
  } else if (delta > 0) {
    current.push({ productId, quantity: Math.min(cap, delta) });
  }
  writeGuestCart(current);
  return current;
}

export function setGuestCartItemQuantity(
  productId: string,
  quantity: number,
  maxStock?: number
): GuestCartItem[] {
  const cap =
    typeof maxStock === "number" && Number.isFinite(maxStock)
      ? Math.max(0, Math.min(99, Math.floor(maxStock)))
      : 99;
  const clamped = Math.min(cap, Math.floor(quantity));
  const current = readGuestCart();
  const next =
    clamped <= 0
      ? current.filter((i) => i.productId !== productId)
      : current.some((i) => i.productId === productId)
        ? current.map((i) => (i.productId === productId ? { productId, quantity: clamped } : i))
        : [...current, { productId, quantity: clamped }];
  writeGuestCart(next);
  return next;
}

export function clearGuestCart(): void {
  writeGuestCart([]);
}

export async function mergeGuestCartIntoAccount(): Promise<CartDto | null> {
  const guestItems = readGuestCart();
  if (guestItems.length === 0) {
    notifyAuthUpdated();
    notifyCartUpdated();
    return null;
  }
  try {
    const merged = await apiFetch<CartDto>("/api/v1/cart/merge", {
      method: "POST",
      body: JSON.stringify({ items: guestItems }),
    });
    if (merged.warnings && merged.warnings.length > 0) {
      pushCartMergeWarnings(merged.warnings);
    }
    clearGuestCart();
    notifyAuthUpdated();
    notifyCartUpdated();
    return merged;
  } catch {
    notifyAuthUpdated();
    notifyCartUpdated();
    // Keep guest cart intact if network call fails so nothing is lost
    return null;
  }
}
