// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiFetchMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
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

import { AdminCartsMonitor } from "@/features/admin/admin-carts-monitor";
import { AdminEnquiriesManager } from "@/features/admin/admin-enquiries-manager";
import { AdminShell } from "@/features/admin/admin-shell";
import { SellersReviewQueue } from "@/features/admin/sellers-review-queue";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { ApiError } from "@/lib/api";

describe("Admin real-time cart notifications and customer/seller integrations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders notification bell with unread cart alert badge and allows marking notifications read", async () => {
    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/v1/admin/notifications?")) {
        return {
          items: [
            {
              id: "notif-1",
              kind: "CART_ADDED",
              severity: "ACTION",
              title: "Added to cart: Woven Mesob",
              message: "Guest shopper added 1x Woven Mesob from Enku Studio (ETB 1,050).",
              href: "/admin/carts",
              isRead: false,
              createdAt: "2026-12-10T20:00:00Z",
            },
          ],
          total: 1,
          unreadCount: 1,
          limit: 25,
          offset: 0,
        };
      }
      if (path === "/api/v1/admin/notifications/read-all" && opts?.method === "POST") {
        return { markedRead: 1 };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(
      <AdminShell user={{ name: "Admin Owner", email: "admin@enkumade.et", role: "ADMIN" }}>
        <div>Overview body</div>
      </AdminShell>
    );

    const bell = await screen.findByRole("button", { name: /Live Notifications \(1 unread\)/i });
    fireEvent.click(bell);

    expect(await screen.findByText("Added to cart: Woven Mesob")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/admin/notifications/read-all",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("loads live carts monitor and allows Admin to reply/update enquiries", async () => {
    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/v1/admin/carts")) {
        return {
          items: [
            {
              cartId: "c-1",
              userId: "u-1",
              customerName: "Abebe Kebede",
              customerEmail: "abebe@example.com",
              totalUnits: 2,
              subtotalMinor: 210_000,
              updatedAt: "2026-12-10T20:05:00Z",
              items: [
                {
                  productId: "p-1",
                  title: "Black Clay Jebena",
                  slug: "black-clay-jebena",
                  sellerId: "s-1",
                  sellerShopName: "Kechene Pottery",
                  sellerSlug: "kechene-pottery",
                  unitPriceMinor: 105_000,
                  quantity: 2,
                  lineTotalMinor: 210_000,
                  availableStock: 5,
                },
              ],
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        };
      }
      if (path.startsWith("/api/v1/admin/notifications")) {
        return {
          items: [
            {
              id: "n-cart-1",
              kind: "CART_ADDED",
              severity: "ACTION",
              title: "Added to cart: Black Clay Jebena",
              message: "Abebe Kebede added 2x Black Clay Jebena.",
              isRead: false,
              createdAt: "2026-12-10T20:05:00Z",
            },
          ],
          total: 1,
          unreadCount: 1,
          limit: 40,
          offset: 0,
        };
      }
      if (path.startsWith("/api/v1/admin/enquiries?") || path === "/api/v1/admin/enquiries?limit=100") {
        return {
          items: [
            {
              id: "enq-1",
              sellerId: "s-1",
              sellerShopName: "Kechene Pottery",
              sellerSlug: "kechene-pottery",
              productId: null,
              productTitle: null,
              name: "Hanna Buyer",
              email: "hanna@example.com",
              message: "Can you ship to Hawassa?",
              reply: null,
              status: "OPEN",
              createdAt: "2026-12-10T20:00:00Z",
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
        };
      }
      if (path === "/api/v1/admin/enquiries/enq-1" && opts?.method === "PATCH") {
        return {
          id: "enq-1",
          sellerId: "s-1",
          sellerShopName: "Kechene Pottery",
          sellerSlug: "kechene-pottery",
          productId: null,
          productTitle: null,
          name: "Hanna Buyer",
          email: "hanna@example.com",
          message: "Can you ship to Hawassa?",
          reply: "Yes, Hawassa delivery is available.",
          status: "ANSWERED",
          createdAt: "2026-12-10T20:00:00Z",
        };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(
      <>
        <AdminCartsMonitor />
        <AdminEnquiriesManager />
      </>
    );

    expect(await screen.findByText("Abebe Kebede")).toBeTruthy();
    expect(screen.getByText("Subtotal: ETB 2,100")).toBeTruthy();

    const replyInput = await screen.findByPlaceholderText(/Send admin response to customer/i);
    fireEvent.change(replyInput, { target: { value: "Yes, Hawassa delivery is available." } });
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));

    expect(await screen.findByText("Yes, Hawassa delivery is available.")).toBeTruthy();
  });

  it("triggers guest cart add telemetry when a hydrated guest updates cart snapshot", async () => {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me") {
        throw new ApiError(401, "UNAUTHENTICATED", "Guest");
      }
      if (path === "/api/v1/cart/events/add") {
        return { recorded: true, notificationId: "n-guest" };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    await refreshCartSnapshot();
    const { setSnapshotProductQuantityOptimistic } = await import(
      "@/features/cart/use-cart-snapshot"
    );
    setSnapshotProductQuantityOptimistic("prod-guest-1", 1, 5);

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/cart/events/add",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ productId: "prod-guest-1", quantity: 1, addedQuantity: 1 }),
        })
      );
    });
  });

  it("displays National ID and Business License inline previews and lightbox in SellersReviewQueue", async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn().mockReturnValue("blob:mock-doc-preview");
    URL.revokeObjectURL = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Blob(["mock-image-bytes"], { type: "image/jpeg" }), {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      })
    );
    const windowOpenSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    try {
      apiFetchMock.mockImplementation(async (path: string) => {
        if (path.startsWith("/api/v1/admin/sellers?")) {
          return {
            items: [
              {
                id: "seller-1",
                userId: "user-1",
                applicantName: "Dawit Maker",
                applicantEmail: "dawit@example.com",
                shopName: "Sheba Loom",
                slug: "sheba-loom",
                bio: "Handwoven Ethiopian cotton goods.",
                city: "Addis Ababa",
                region: "Addis Ababa",
                profileImageUrl: "/api/v1/uploads/public/sellers/u1/photo.jpg",
                contactPreference: "Phone",
                ownerFullName: "Dawit Maker",
                contactPhone: "+251911000111",
                workshopAddress: "Bole Woreda 3",
                nationalIdNumber: "FIN-12345",
                businessLicenseNumber: "BL-998877",
                yearsExperience: 7,
                status: "PENDING",
                statusReason: null,
                appliedAt: "2026-12-10T20:00:00Z",
                approvedAt: null,
                verifiedAt: null,
                categories: [],
                documents: [
                  {
                    id: "doc-id",
                    kind: "ID",
                    originalFilename: "fayda-id.jpg",
                    signedUrl: "/api/v1/uploads/private/seller-docs/u1/fayda-id.jpg?expires=9999999999&sig=ok",
                    createdAt: "2026-12-10T20:00:00Z",
                  },
                  {
                    id: "doc-lic",
                    kind: "BUSINESS_LICENSE",
                    originalFilename: "trade-license.jpg",
                    signedUrl:
                      "/api/v1/uploads/private/seller-docs/u1/trade-license.jpg?expires=9999999999&sig=ok",
                    createdAt: "2026-12-10T20:00:00Z",
                  },
                ],
              },
            ],
            total: 1,
            limit: 100,
            offset: 0,
          };
        }
        if (path === "/api/v1/admin/overview") {
          return {
            totalUsers: 5,
            totalCategories: 6,
            activeCategories: 6,
            unconfirmedSettingsCount: 0,
            commissionConfigured: true,
            pendingSellersCount: 1,
          };
        }
        if (path === "/api/v1/admin/reports") {
          return { approvedSellersCount: 1 };
        }
        if (path === "/api/v1/admin/sellers/seller-1/documents/doc-id/url") {
          return {
            signedUrl:
              "/api/v1/uploads/private/seller-docs/u1/fayda-id.jpg?expires=9999999999&sig=fresh",
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

      render(<SellersReviewQueue />);

      // Wait for inspector + inline document cards
      expect(await screen.findByText("National / Fayda ID")).toBeTruthy();
      expect(screen.getByText("Business License")).toBeTruthy();
      expect(screen.getByAltText("National / Fayda ID for Sheba Loom")).toBeTruthy();
      expect(screen.getByAltText("Business License for Sheba Loom")).toBeTruthy();

      // Click Preview button for National ID -> opens inline dialog without window.open
      fireEvent.click(screen.getByRole("button", { name: "Preview National / Fayda ID" }));

      const dialog = await screen.findByRole("dialog", {
        name: "National / Fayda ID — Sheba Loom",
      });
      expect(dialog).toBeTruthy();
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/v1/admin/sellers/seller-1/documents/doc-id/content",
          expect.objectContaining({ credentials: "include" })
        );
      });
      expect(windowOpenSpy).not.toHaveBeenCalled();
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      fetchSpy.mockRestore();
      windowOpenSpy.mockRestore();
    }
  });
});
