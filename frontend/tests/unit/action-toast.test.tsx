// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetchMock, pushMock, refreshMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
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

import { ActionToastViewport } from "@/components/ui/action-toast";
import { ProductsModerationQueue } from "@/features/admin/products-moderation-queue";
import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { ProductForm } from "@/features/seller/product-form";
import { clearActionToasts, showActionToast } from "@/lib/action-toast";
import { ApiError } from "@/lib/api";

describe("ActionToastViewport & confirmation feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    clearActionToasts();
  });

  afterEach(() => {
    clearActionToasts();
    cleanup();
  });

  it("deduplicates toast updates cleanly and allows dismissal", async () => {
    render(<ActionToastViewport />);

    showActionToast({
      dedupeKey: "cart-update",
      title: "Added to cart",
      message: "1 in your cart.",
    });
    expect(await screen.findByText("Added to cart")).toBeTruthy();

    showActionToast({
      dedupeKey: "cart-update",
      title: "Cart updated",
      message: "2 in your cart.",
    });
    expect(await screen.findByText("Cart updated")).toBeTruthy();
    expect(screen.queryByText("Added to cart")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss Cart updated" }));
    expect(screen.queryByText("Cart updated")).toBeNull();
  });

  it("shows confirmation toast when customer adds an item to cart", async () => {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me") {
        throw new ApiError(401, "UNAUTHENTICATED", "Guest");
      }
      if (path === "/api/v1/cart/events/add") {
        return { recorded: true, notificationId: "n-1" };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(
      <>
        <ActionToastViewport />
        <AddToCartButton productId="prod-1" availableStock={5} />
      </>
    );

    fireEvent.click(screen.getByRole("button", { name: /Add to cart/i }));
    expect(await screen.findByText("Added to cart")).toBeTruthy();
  });

  it("shows confirmation toast when seller submits a product and when admin approves it", async () => {
    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path === "/api/v1/categories") {
        return [{ id: "cat-1", name: "Pottery", slug: "pottery" }];
      }
      if (path === "/api/v1/settings/public") {
        return { productsRequireReview: true, commissionBps: 500 };
      }
      if (path === "/api/v1/seller/products" && opts?.method === "POST") {
        return {
          id: "p-1",
          title: "Clay Jebena",
          slug: "clay-jebena",
          categoryId: "cat-1",
          description: "Traditional black clay jebena pot.",
          priceMinor: 105000,
          basePriceMinor: 100000,
          commissionBps: 500,
          commissionMinor: 5000,
          stock: 3,
          status: "PENDING_REVIEW",
          images: [],
        };
      }
      if (path.startsWith("/api/v1/admin/products?")) {
        return {
          items: [
            {
              id: "p-1",
              title: "Clay Jebena",
              slug: "clay-jebena",
              sellerShopName: "Kechene Clay",
              sellerSlug: "kechene-clay",
              sellerStatus: "APPROVED",
              categoryId: "cat-1",
              description: "Traditional black clay jebena pot.",
              priceMinor: 105000,
              basePriceMinor: 100000,
              commissionBps: 500,
              commissionMinor: 5000,
              stock: 3,
              status: "PENDING_REVIEW",
              statusReason: null,
              images: [{ id: "img-1", url: "/api/v1/uploads/public/p.jpg", alt: "Jebena", position: 0 }],
              createdAt: "2026-12-10T20:00:00Z",
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
        };
      }
      if (path === "/api/v1/admin/products/p-1/moderation" && opts?.method === "POST") {
        return { id: "p-1", title: "Clay Jebena", status: "PUBLISHED" };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    const { unmount } = render(
      <>
        <ActionToastViewport />
        <ProductForm />
      </>
    );

    fireEvent.change(await screen.findByLabelText(/Product title/i), {
      target: { value: "Clay Jebena" },
    });
    fireEvent.change(screen.getByLabelText(/Your base price/i), {
      target: { value: "1000" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Traditional black clay jebena pot." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save draft/i }));

    expect(await screen.findByText("Product submitted for review")).toBeTruthy();
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalled();
    });

    unmount();
    clearActionToasts();

    render(
      <>
        <ActionToastViewport />
        <ProductsModerationQueue />
      </>
    );

    const approveBtn = await screen.findByRole("button", { name: /Approve & publish/i });
    fireEvent.click(approveBtn);
    expect(await screen.findByText("Product approved & published!")).toBeTruthy();
  });
});
