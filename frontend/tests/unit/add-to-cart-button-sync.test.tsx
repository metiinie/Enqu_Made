// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetchMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/shop",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
  };
});

import { SiteHeader } from "@/components/layout/site-header";
import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { ApiError } from "@/lib/api";
import { readGuestCart } from "@/lib/guest-cart";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeServerCart(quantity: number) {
  return {
    items:
      quantity > 0
        ? [
            {
              productId: "prod-1",
              slug: "woven-basket",
              title: "Woven Basket",
              sellerShopName: "Enku Studio",
              sellerSlug: "enku-studio",
              unitPriceMinor: 100_000,
              quantity,
              lineTotalMinor: 100_000 * quantity,
              availableStock: 10,
              isAvailable: true,
              unavailableReason: null,
              primaryImageUrl: null,
            },
          ]
        : [],
    subtotalMinor: 100_000 * quantity,
    currency: "ETB",
  };
}

function getButtonStepperQty(): string | null {
  const plusBtn = screen.getByRole("button", { name: /Increase cart quantity/i });
  return plusBtn.parentElement?.textContent?.trim() ?? null;
}

describe("AddToCartButton (+/-) on shop page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  // Runs first while snapshot state is initially unready (!ready)
  it("preserves optimistic guest +/- clicks made before initial auth check settles", async () => {
    const authDeferred = createDeferred<never>();

    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me") {
        return authDeferred.promise;
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(
      <StrictMode>
        <SiteHeader />
        <AddToCartButton productId="prod-1" availableStock={10} size="sm" iconCircle />
      </StrictMode>
    );

    // Click Add to cart (1) and + (2) before /api/v1/auth/me returns 401
    fireEvent.click(screen.getByRole("button", { name: /Add to cart/i }));
    fireEvent.click(screen.getByRole("button", { name: /Increase cart quantity/i }));

    expect(getButtonStepperQty()).toBe("2");
    expect(screen.getByRole("link", { name: /Cart \(2 items\)/i })).toBeTruthy();

    // Now auth check settles as guest (401)
    authDeferred.reject(new ApiError(401, "UNAUTHENTICATED", "Auth required"));

    await waitFor(() => {
      expect(readGuestCart()).toEqual([{ productId: "prod-1", quantity: 2 }]);
    });

    // Quantity must remain 2 without snapping back to 0 or 1
    expect(getButtonStepperQty()).toBe("2");
    expect(screen.getByRole("link", { name: /Cart \(2 items\)/i })).toBeTruthy();
  });

  it("does not snap back to previous quantity when clicking + or - while a server PUT is in flight", async () => {
    const firstPut = createDeferred<ReturnType<typeof makeServerCart>>();
    const secondPut = createDeferred<ReturnType<typeof makeServerCart>>();
    const thirdDelete = createDeferred<ReturnType<typeof makeServerCart>>();
    const mutationCalls: Array<{ method: string; body?: unknown }> = [];

    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path === "/api/v1/auth/me") {
        return {
          id: "u-buyer-1",
          name: "Hanna Buyer",
          email: "hanna@example.com",
          phone: null,
          role: "CUSTOMER",
          status: "ACTIVE",
          sellerStatus: null,
          sellerSlug: null,
          createdAt: "2026-12-10T00:00:00Z",
        };
      }
      if (path === "/api/v1/cart") {
        return makeServerCart(0);
      }
      if (path === "/api/v1/account/wishlist") {
        return [];
      }
      if (path === "/api/v1/cart/items/prod-1") {
        const method = opts?.method ?? "PUT";
        const body = opts?.body ? JSON.parse(String(opts.body)) : undefined;
        mutationCalls.push({ method, body });
        if (mutationCalls.length === 1) return firstPut.promise;
        if (mutationCalls.length === 2) return secondPut.promise;
        return thirdDelete.promise;
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();

    render(
      <StrictMode>
        <SiteHeader />
        <AddToCartButton productId="prod-1" availableStock={10} size="sm" iconCircle />
      </StrictMode>
    );

    // Click Add to cart -> quantity 1
    fireEvent.click(screen.getByRole("button", { name: /Add to cart/i }));
    expect(getButtonStepperQty()).toBe("1");
    expect(screen.getByRole("link", { name: /Cart \(1 items?\)/i })).toBeTruthy();

    // Wait for first PUT (quantity: 1) to start and be in flight
    await waitFor(() => {
      expect(mutationCalls).toHaveLength(1);
    });
    expect(mutationCalls[0]).toEqual({ method: "PUT", body: { quantity: 1 } });

    // While first PUT is still in flight, click + twice (1 -> 2 -> 3)
    const plusBtn = screen.getByRole("button", { name: /Increase cart quantity/i });
    fireEvent.click(plusBtn);
    fireEvent.click(plusBtn);

    expect(getButtonStepperQty()).toBe("3");
    expect(screen.getByRole("link", { name: /Cart \(3 items\)/i })).toBeTruthy();

    // First PUT resolves with quantity 1: UI MUST stay at 3 (no snap-back) and flush quantity 3
    firstPut.resolve(makeServerCart(1));

    await waitFor(() => {
      expect(mutationCalls).toHaveLength(2);
    });
    expect(mutationCalls[1]).toEqual({ method: "PUT", body: { quantity: 3 } });
    expect(getButtonStepperQty()).toBe("3");
    expect(screen.getByRole("link", { name: /Cart \(3 items\)/i })).toBeTruthy();

    // While second PUT (quantity 3) is in flight, decrement down to 0
    const minusBtn = screen.getByRole("button", { name: /Decrease cart quantity/i });
    fireEvent.click(minusBtn);
    fireEvent.click(minusBtn);
    fireEvent.click(minusBtn);

    expect(screen.getByRole("button", { name: /Add to cart/i })).toBeTruthy();

    // Second PUT resolves with 3: UI MUST NOT snap back to 3 and must flush DELETE
    secondPut.resolve(makeServerCart(3));

    await waitFor(() => {
      expect(mutationCalls).toHaveLength(3);
    });
    expect(mutationCalls[2]).toEqual({ method: "DELETE", body: undefined });
    expect(screen.getByRole("button", { name: /Add to cart/i })).toBeTruthy();

    thirdDelete.resolve(makeServerCart(0));
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /^Cart$/i })).toBeTruthy();
    });
  });
});
