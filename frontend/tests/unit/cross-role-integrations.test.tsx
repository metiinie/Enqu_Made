// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetchMock = vi.fn();
const refreshCartSnapshotMock = vi.fn();
let pathnameMock = "/shop";
let searchParamsStringMock = "txRef=tx_mock_001&provider=mock";
let cartSnapshotMock = {
  ready: true,
  isAuthenticated: false,
  user: null as null | {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: "CUSTOMER" | "SELLER" | "ADMIN";
    status: "ACTIVE" | "SUSPENDED";
    sellerStatus: "PENDING" | "APPROVED" | null;
    sellerSlug: string | null;
    createdAt: string;
  },
  quantitiesByProduct: {} as Record<string, number>,
  totalUnits: 0,
  wishlistedIds: new Set<string>(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => pathnameMock,
  useSearchParams: () => new URLSearchParams(searchParamsStringMock),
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

vi.mock("@/features/cart/use-cart-snapshot", () => ({
  useCartSnapshot: () => cartSnapshotMock,
  refreshCartSnapshot: () => refreshCartSnapshotMock(),
}));

import CheckoutResultPage from "@/app/checkout/result/page";
import { SiteHeader } from "@/components/layout/site-header";
import { SellerApplicationForm } from "@/features/seller/seller-application-form";
import type { OrderDetailDto } from "@/lib/auth-types";

function makeOrder(status: "PENDING_PAYMENT" | "PAID"): OrderDetailDto {
  return {
    id: "ord-mock-1",
    orderNumber: "EM-261210-REAL01",
    customerId: "u-buyer-1",
    status,
    paymentStatus: status === "PAID" ? "SUCCESS" : "PENDING",
    paymentProvider: "mock",
    txRef: "tx_mock_001",
    subtotalMinor: 150_000,
    deliveryFeeMinor: 10_000,
    discountMinor: 0,
    totalMinor: 160_000,
    currency: "ETB",
    shippingAddress: {
      fullName: "Yonas Buyer",
      phone: "+251922445566",
      city: "Addis Ababa",
      subCity: "Kirkos",
      line1: "Meskel Flower 8",
    },
    customerNote: null,
    reservedUntil: status === "PAID" ? null : "2026-12-10T02:00:00Z",
    placedAt: "2026-12-10T01:00:00Z",
    items: [],
    shipments: [],
    events: [],
    refunds: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  pathnameMock = "/shop";
  searchParamsStringMock = "txRef=tx_mock_001&provider=mock";
  cartSnapshotMock = {
    ready: true,
    isAuthenticated: false,
    user: null,
    quantitiesByProduct: {},
    totalUnits: 0,
    wishlistedIds: new Set<string>(),
  };
});

afterEach(() => {
  cleanup();
});

describe("Cross-role Buyer, Seller, Admin, and Mock Payment integrations", () => {
  it("completes the Mock Payment Sandbox flow on /checkout/result and syncs cart on PAID", async () => {
    pathnameMock = "/checkout/result";
    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/checkout/verify" && opts?.method === "POST") {
        return Promise.resolve(makeOrder("PENDING_PAYMENT"));
      }
      if (path === "/api/v1/checkout/mock-complete" && opts?.method === "POST") {
        return Promise.resolve(makeOrder("PAID"));
      }
      return Promise.resolve({});
    });

    render(<CheckoutResultPage />);

    // Initial server-side verify keeps order PENDING_PAYMENT and exposes Mock Sandbox buttons
    const approveBtn = await screen.findByRole("button", {
      name: /Simulate Verified Payment/i,
    });
    expect(approveBtn).toBeTruthy();
    expect(screen.getAllByText("EM-261210-REAL01").length).toBeGreaterThanOrEqual(1);

    // Buyer clicks Simulate Verified Payment -> transitions to PAID and refreshes cart snapshot
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/checkout/mock-complete",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ txRef: "tx_mock_001", outcome: "SUCCESS" }),
        })
      );
      expect(refreshCartSnapshotMock).toHaveBeenCalled();
    });

    expect(await screen.findByRole("link", { name: /EM-261210-REAL01/i })).toBeTruthy();
  });

  it("renders Seller Studio CTA when /sellers/my-application returns APPROVED and refreshes auth state", async () => {
    const authEvents: Event[] = [];
    const onAuthUpdated = (ev: Event) => authEvents.push(ev);
    window.addEventListener("enku:auth-updated", onAuthUpdated);

    apiFetchMock.mockImplementation((path: string) => {
      if (path === "/api/v1/sellers/my-application") {
        return Promise.resolve({
          application: {
            id: "sel-1",
            userId: "u-1",
            shopName: "Tigist Axum Silver",
            slug: "tigist-axum-silver",
            bio: "Sterling silver filigree.",
            city: "Addis Ababa",
            region: "Addis Ababa",
            profileImageUrl: null,
            coverImageUrl: null,
            contactPreference: null,
            status: "APPROVED",
            statusReason: null,
            appliedAt: "2026-12-10T00:00:00Z",
            approvedAt: "2026-12-10T00:05:00Z",
            verifiedAt: "2026-12-10T00:05:00Z",
            categories: [{ id: "cat-1", name: "Jewellery", slug: "jewellery" }],
            documentCount: 1,
          },
        });
      }
      return Promise.resolve([]);
    });

    try {
      render(
        <SellerApplicationForm
          categories={[
            {
              id: "cat-1",
              name: "Jewellery",
              slug: "jewellery",
              parentId: null,
              position: 0,
              isActive: true,
              createdAt: "2026-12-01T00:00:00Z",
            },
          ]}
        />
      );

      const studioLink = await screen.findByRole("link", { name: /Seller Studio/i });
      expect(studioLink.getAttribute("href")).toBe("/seller");
      expect(authEvents.length).toBe(1);
    } finally {
      window.removeEventListener("enku:auth-updated", onAuthUpdated);
    }
  });

  it("adapts SiteHeader navigation cleanly across Guest, approved Seller, and Admin roles", () => {
    // 1. Guest sees Become a Seller link
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: /Become a Seller/i })).toBeTruthy();
    cleanup();

    // 2. Approved Seller sees Seller Studio shortcut and does not see Become a Seller
    cartSnapshotMock = {
      ...cartSnapshotMock,
      isAuthenticated: true,
      user: {
        id: "u-sel",
        name: "Tigist",
        email: "tigist@gmail.com",
        phone: null,
        role: "SELLER",
        status: "ACTIVE",
        sellerStatus: "APPROVED",
        sellerSlug: "tigist-axum-silver",
        createdAt: "2026-12-10T00:00:00Z",
      },
    };
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: /Seller Studio/i }).getAttribute("href")).toBe(
      "/seller"
    );
    expect(screen.queryByRole("link", { name: /Become a Seller/i })).toBeNull();
    cleanup();

    // 3. Admin browsing storefront hides Become a Seller and keeps /admin unexposed in storefront nav
    cartSnapshotMock = {
      ...cartSnapshotMock,
      isAuthenticated: true,
      user: {
        id: "u-adm",
        name: "Enku Admin",
        email: "admin@gmail.com",
        phone: null,
        role: "ADMIN",
        status: "ACTIVE",
        sellerStatus: null,
        sellerSlug: null,
        createdAt: "2026-12-10T00:00:00Z",
      },
    };
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: /Account/i }).getAttribute("href")).toBe("/account");
    expect(screen.queryByRole("link", { name: /Become a Seller/i })).toBeNull();
  });
});
