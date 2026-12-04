import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  refreshCartSnapshot,
  setSnapshotProductQuantityOptimistic,
} from "@/features/cart/use-cart-snapshot";
import {
  addGuestCartItem,
  clearGuestCart,
  consumeCartMergeWarnings,
  parseGuestCartJson,
  pushCartMergeWarnings,
  readGuestCart,
  setGuestCartItemQuantity,
} from "@/lib/guest-cart";
import { evaluateRouteAccess } from "@/lib/route-access";

function installMemoryWebStorage() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();

  const makeStorage = (map: Map<string, string>): Storage => ({
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  });

  vi.stubGlobal("window", {
    localStorage: makeStorage(local),
    sessionStorage: makeStorage(session),
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
  });
}

describe("guest cart and checkout guard", () => {
  beforeEach(() => {
    installMemoryWebStorage();
    clearGuestCart();
  });

  it("parses only valid productId and positive integer quantities", () => {
    const raw = JSON.stringify([
      { productId: "prod-1", quantity: 2, injectedPriceMinor: 1 },
      { productId: "prod-2", quantity: 0 },
      { productId: "prod-3", quantity: 1.5 },
      null,
    ]);
    expect(parseGuestCartJson(raw)).toEqual([{ productId: "prod-1", quantity: 2 }]);
    expect(parseGuestCartJson("invalid-json")).toEqual([]);
  });

  it("caps guest cart additions and quantity updates to availableStock", () => {
    addGuestCartItem("unique-painting", 1, 1);
    addGuestCartItem("unique-painting", 1, 1);
    expect(readGuestCart()).toEqual([{ productId: "unique-painting", quantity: 1 }]);

    setGuestCartItemQuantity("basket", 5, 3);
    expect(readGuestCart()).toEqual([
      { productId: "unique-painting", quantity: 1 },
      { productId: "basket", quantity: 3 },
    ]);

    setGuestCartItemQuantity("unique-painting", 0, 1);
    expect(readGuestCart()).toEqual([{ productId: "basket", quantity: 3 }]);
  });

  it("stores, deduplicates, and consumes cart merge warnings once", () => {
    pushCartMergeWarnings(["Skipped own-shop item", "Adjusted stock"]);
    pushCartMergeWarnings(["Skipped own-shop item"]);
    expect(consumeCartMergeWarnings()).toEqual(["Skipped own-shop item", "Adjusted stock"]);
    expect(consumeCartMergeWarnings()).toEqual([]);
  });

  it("redirects unauthenticated guests from /checkout to /login?next=%2Fcheckout", () => {
    expect(evaluateRouteAccess("/checkout", null)).toEqual({
      allowed: false,
      redirectTo: "/login?next=%2Fcheckout",
    });
    expect(evaluateRouteAccess("/checkout", { role: "CUSTOMER" })).toEqual({ allowed: true });
  });

  it("applies 0ms optimistic +/- cart updates for guests without network calls", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "UNAUTHENTICATED", message: "Auth required" } }),
      })
    );

    const initial = await refreshCartSnapshot();
    expect(initial.isAuthenticated).toBe(false);
    expect(initial.totalUnits).toBe(0);

    // Rapid 0 ms clicks: 1 -> 2 -> 3 (capped at stock = 3)
    setSnapshotProductQuantityOptimistic("prod-fast", 1, 3);
    setSnapshotProductQuantityOptimistic("prod-fast", 2, 3);
    setSnapshotProductQuantityOptimistic("prod-fast", 4, 3);
    expect(readGuestCart()).toEqual([{ productId: "prod-fast", quantity: 3 }]);

    // Instant decrement to 0 removes item immediately
    setSnapshotProductQuantityOptimistic("prod-fast", 0, 3);
    expect(readGuestCart()).toEqual([]);
  });
});
