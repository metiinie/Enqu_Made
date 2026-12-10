// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetchMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/cart",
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
import { CartView } from "@/features/cart/cart-view";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { ApiError } from "@/lib/api";
import { GUEST_CART_STORAGE_KEY, readGuestCart, writeGuestCart } from "@/lib/guest-cart";

function makeCartDto(quantity: number) {
  return {
    items: [
      {
        productId: "prod-1",
        slug: "product-5e1bcd",
        title: "የ አንገት ሃብል",
        sellerShopName: "Enku Artisan Studio",
        sellerSlug: "enku-artisan-studio",
        unitPriceMinor: 1_500_000,
        quantity,
        lineTotalMinor: 1_500_000 * quantity,
        availableStock: 10,
        isAvailable: true,
        unavailableReason: null,
        primaryImageUrl: null,
      },
    ],
    subtotalMinor: 1_500_000 * quantity,
    currency: "ETB",
  };
}

describe("CartView and SiteHeader synchronized updates", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    consoleErrorSpy.mockRestore();
  });

  it("increments and decrements guest cart quantity without updating SiteHeader during CartView render", async () => {
    writeGuestCart([{ productId: "prod-1", quantity: 3 }]);

    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me") {
        throw new ApiError(401, "UNAUTHENTICATED", "Auth required");
      }
      if (path === "/api/v1/cart") {
        throw new ApiError(401, "UNAUTHENTICATED", "Auth required");
      }
      if (path === "/api/v1/cart/quote") {
        return makeCartDto(3);
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();

    render(
      <StrictMode>
        <SiteHeader />
        <CartView />
      </StrictMode>
    );

    const increaseBtn = await screen.findByRole("button", {
      name: /Increase quantity of የ አንገት ሃብል/i,
    });
    expect(screen.getByRole("link", { name: /Cart \(3 items\)/i })).toBeTruthy();

    fireEvent.click(increaseBtn);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Cart \(4 items\)/i })).toBeTruthy();
    });
    expect(readGuestCart()).toEqual([{ productId: "prod-1", quantity: 4 }]);

    const decreaseBtn = screen.getByRole("button", {
      name: /Decrease quantity of የ አንገት ሃብል/i,
    });
    fireEvent.click(decreaseBtn);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Cart \(3 items\)/i })).toBeTruthy();
    });
    expect(readGuestCart()).toEqual([{ productId: "prod-1", quantity: 3 }]);

    const reactSetStateInRenderErrors = consoleErrorSpy.mock.calls.filter((args: unknown[]) =>
      args.some(
        (arg) =>
          typeof arg === "string" &&
          arg.includes("Cannot update a component")
      )
    );
    expect(reactSetStateInRenderErrors).toEqual([]);
  });

  it("increments authenticated buyer cart quantity without updating SiteHeader during CartView render", async () => {
    window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);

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
      if (path === "/api/v1/cart" && (!opts?.method || opts.method === "GET")) {
        return makeCartDto(2);
      }
      if (path === "/api/v1/account/wishlist") {
        return [];
      }
      if (path === "/api/v1/cart/items/prod-1" && opts?.method === "PUT") {
        const body = JSON.parse(String(opts.body)) as { quantity: number };
        return makeCartDto(body.quantity);
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();

    render(
      <StrictMode>
        <SiteHeader />
        <CartView />
      </StrictMode>
    );

    const increaseBtn = await screen.findByRole("button", {
      name: /Increase quantity of የ አንገት ሃብል/i,
    });
    expect(screen.getByRole("link", { name: /Cart \(2 items\)/i })).toBeTruthy();

    fireEvent.click(increaseBtn);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Cart \(3 items\)/i })).toBeTruthy();
    });

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/cart/items/prod-1",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ quantity: 3 }),
        })
      );
    });

    const reactSetStateInRenderErrors = consoleErrorSpy.mock.calls.filter((args: unknown[]) =>
      args.some(
        (arg) =>
          typeof arg === "string" &&
          arg.includes("Cannot update a component")
      )
    );
    expect(reactSetStateInRenderErrors).toEqual([]);
  });

  it("clears guest cart cleanly and rolls back authenticated cart + header badge on server error", async () => {
    // 1. Guest clear cart
    writeGuestCart([{ productId: "prod-1", quantity: 3 }]);
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me" || path === "/api/v1/cart") {
        throw new ApiError(401, "UNAUTHENTICATED", "Auth required");
      }
      if (path === "/api/v1/cart/quote") {
        return makeCartDto(3);
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();
    const { unmount } = render(
      <StrictMode>
        <SiteHeader />
        <CartView />
      </StrictMode>
    );

    const clearBtn = await screen.findByRole("button", { name: /Clear cart/i });
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(readGuestCart()).toEqual([]);
      expect(screen.getByRole("link", { name: /^Cart$/i })).toBeTruthy();
    });
    unmount();

    // 2. Authenticated rollback on PUT error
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
      if (path === "/api/v1/cart" && (!opts?.method || opts.method === "GET")) {
        return makeCartDto(2);
      }
      if (path === "/api/v1/account/wishlist") {
        return [];
      }
      if (path === "/api/v1/cart/items/prod-1" && opts?.method === "PUT") {
        throw new ApiError(409, "INSUFFICIENT_STOCK", "Stock changed");
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();
    render(
      <StrictMode>
        <SiteHeader />
        <CartView />
      </StrictMode>
    );

    const increaseBtn = await screen.findByRole("button", {
      name: /Increase quantity of የ አንገት ሃብል/i,
    });
    fireEvent.click(increaseBtn);

    await waitFor(() => {
      expect(screen.getByText(/Stock changed/i)).toBeTruthy();
      expect(screen.getByRole("link", { name: /Cart \(2 items\)/i })).toBeTruthy();
    });

    const reactSetStateInRenderErrors = consoleErrorSpy.mock.calls.filter((args: unknown[]) =>
      args.some(
        (arg) =>
          typeof arg === "string" &&
          arg.includes("Cannot update a component")
      )
    );
    expect(reactSetStateInRenderErrors).toEqual([]);
  });
});
