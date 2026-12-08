// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FRONTEND_ROOT = resolve(__dirname, "../..");
const SRC_ROOT = resolve(FRONTEND_ROOT, "src");

const pushMock = vi.fn();
const refreshMock = vi.fn();
const apiFetchMock = vi.fn();
const publicApiFetchMock = vi.fn();
const serverApiFetchMock = vi.fn();
const getServerSessionUserMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/seller",
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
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

vi.mock("@/lib/server-api", () => ({
  publicApiFetch: (...args: unknown[]) => publicApiFetchMock(...args),
  serverApiFetch: (...args: unknown[]) => serverApiFetchMock(...args),
  getServerSessionUser: (...args: unknown[]) => getServerSessionUserMock(...args),
}));

import { ProductForm } from "@/features/seller/product-form";
import { SellerApplicationForm } from "@/features/seller/seller-application-form";
import { RequestRefundForm } from "@/features/orders/request-refund-form";
import AccountOrderDetailPage from "@/app/account/orders/[id]/page";
import LeaderboardPage from "@/app/(public)/leaderboard/page";
import ProductDetailPage from "@/app/(public)/products/[slug]/page";
import ArtisanShopPage from "@/app/(public)/artisans/[slug]/page";
import SellerDashboardOverviewPage from "@/app/seller/page";
import SellerOrdersPage from "@/app/seller/orders/page";
import SellerPayoutsPage from "@/app/seller/payouts/page";
import SellerPerformancePage from "@/app/seller/performance/page";
import SellerEnquiriesPage from "@/app/seller/enquiries/page";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { GUEST_CART_STORAGE_KEY } from "@/lib/guest-cart";
import { uploadSignedFile } from "@/lib/uploads";
import { middleware } from "@/middleware";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Batch 5 remediation checks", () => {
  it("provides not-found.tsx, global-error.tsx without raw hex colors, and prebuild .next cleanup", () => {
    const pkg = JSON.parse(readFileSync(resolve(FRONTEND_ROOT, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.prebuild).toBeTruthy();
    expect(pkg.scripts?.prebuild).toContain(".next");

    const notFoundPath = resolve(SRC_ROOT, "app/not-found.tsx");
    const globalErrorPath = resolve(SRC_ROOT, "app/global-error.tsx");
    expect(existsSync(notFoundPath)).toBe(true);
    expect(existsSync(globalErrorPath)).toBe(true);

    const notFoundSrc = readFileSync(notFoundPath, "utf8");
    const globalErrorSrc = readFileSync(globalErrorPath, "utf8");
    expect(notFoundSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(globalErrorSrc).toContain('"use client"');
    expect(globalErrorSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("sends clearLeadTime: true when clearing lead time on product edit", async () => {
    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/categories") {
        return Promise.resolve([{ id: "cat-1", name: "Textiles", slug: "textiles" }]);
      }
      if (path === "/api/v1/seller/products/prod-1" && (!opts || opts.method !== "PATCH")) {
        return Promise.resolve({
          id: "prod-1",
          sellerId: "sel-1",
          categoryId: "cat-1",
          categoryName: "Textiles",
          title: "Handwoven Scarf",
          slug: "handwoven-scarf",
          description: "Handwoven Ethiopian cotton scarf.",
          materials: "Cotton",
          dimensions: "200x70 cm",
          attributes: null,
          priceMinor: 120000,
          currency: "ETB",
          stock: 5,
          leadTimeDays: 7,
          status: "PUBLISHED",
          statusReason: null,
          publishedAt: null,
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
          images: [{ id: "img-1", url: "https://example.com/scarf.jpg", alt: "Scarf", position: 0 }],
        });
      }
      if (path === "/api/v1/seller/products/prod-1" && opts?.method === "PATCH") {
        return Promise.resolve({ id: "prod-1" });
      }
      return Promise.resolve({});
    });

    render(<ProductForm productId="prod-1" />);

    const leadInput = await screen.findByPlaceholderText("Leave blank if ready to ship");
    expect((leadInput as HTMLInputElement).value).toBe("7");

    fireEvent.change(leadInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      const patchCall = apiFetchMock.mock.calls.find(
        ([path, opts]) =>
          path === "/api/v1/seller/products/prod-1" && (opts as RequestInit | undefined)?.method === "PATCH"
      );
      expect(patchCall).toBeDefined();
      const body = JSON.parse(String((patchCall![1] as RequestInit).body)) as Record<string, unknown>;
      expect(body.leadTimeDays).toBeNull();
      expect(body.clearLeadTime).toBe(true);
    });
  });

  it("allows NEEDS_INFO seller resubmission to reuse previously uploaded documents", async () => {
    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/sellers/my-application") {
        return Promise.resolve({
          application: {
            id: "sel-1",
            userId: "u-1",
            shopName: "Lalibela Loom",
            slug: "lalibela-loom",
            bio: "Handwoven cotton goods crafted in Lalibela.",
            city: "Lalibela",
            region: "Amhara",
            profileImageUrl: null,
            coverImageUrl: null,
            contactPreference: null,
            status: "NEEDS_INFO",
            statusReason: "Please clarify craft origin.",
            appliedAt: "2026-12-01T00:00:00Z",
            approvedAt: null,
            verifiedAt: null,
            categories: [{ id: "cat-1", name: "Textiles", slug: "textiles" }],
            documentCount: 2,
          },
        });
      }
      if (path === "/api/v1/sellers/apply" && opts?.method === "POST") {
        return Promise.resolve({ id: "sel-1", status: "PENDING" });
      }
      return Promise.resolve({});
    });

    render(
      <SellerApplicationForm
        categories={[{ id: "cat-1", name: "Textiles", slug: "textiles", parentId: null, slugPath: "textiles" } as never]}
      />
    );

    const submitBtn = await screen.findByRole("button", { name: /Resubmit application/i });
    expect(screen.getByText(/2 previously uploaded verification document/i)).toBeTruthy();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const applyCall = apiFetchMock.mock.calls.find(([path]) => path === "/api/v1/sellers/apply");
      expect(applyCall).toBeDefined();
      const body = JSON.parse(String((applyCall![1] as RequestInit).body)) as {
        documents: unknown[];
      };
      expect(body.documents).toEqual([]);
    });
  });

  it("uses order paymentProvider instead of hardcoded provider=mock on order detail", async () => {
    getServerSessionUserMock.mockResolvedValue({
      id: "buyer-1",
      name: "Buyer",
      email: "buyer@example.com",
      role: "CUSTOMER",
    });
    serverApiFetchMock.mockResolvedValue({
      id: "ord-1",
      orderNumber: "ENK-1001",
      customerId: "buyer-1",
      status: "PENDING_PAYMENT",
      paymentStatus: "INITIATED",
      subtotalMinor: 100000,
      deliveryFeeMinor: 10000,
      discountMinor: 0,
      totalMinor: 110000,
      currency: "ETB",
      shippingAddress: { fullName: "Buyer", city: "Addis Ababa" },
      customerNote: null,
      reservedUntil: null,
      placedAt: "2026-12-01T10:00:00Z",
      txRef: "tx-chapa-99",
      paymentProvider: "chapa",
      items: [],
      shipments: [],
      events: [],
      refunds: [],
    });

    const el = await AccountOrderDetailPage({ params: Promise.resolve({ id: "ord-1" }) });
    render(el);

    const link = screen.getByRole("link", { name: /Complete payment/i });
    expect(link.getAttribute("href")).toBe("/checkout/result?txRef=tx-chapa-99&provider=chapa");
    expect(link.getAttribute("href")).not.toContain("provider=mock");
  });

  it("supports entering a custom partial refund ETB amount in RequestRefundForm", async () => {
    apiFetchMock.mockResolvedValue({});

    render(<RequestRefundForm orderId="ord-1" orderItemId="item-1" maxRefundableMinor={50000} />);

    fireEvent.click(screen.getByRole("button", { name: /Request refund/i }));

    const amountInput = screen.getByLabelText(/Refund amount/i) as HTMLInputElement;
    expect(amountInput.value).toBe("500");

    fireEvent.change(amountInput, { target: { value: "250.50" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit refund request/i }));

    await waitFor(() => {
      const postCall = apiFetchMock.mock.calls.find(
        ([path]) => path === "/api/v1/account/orders/ord-1/items/item-1/refund-request"
      );
      expect(postCall).toBeDefined();
      const body = JSON.parse(String((postCall![1] as RequestInit).body)) as {
        amountMinor: number;
      };
      expect(body.amountMinor).toBe(25050);
    });
  });

  it("removes react-hooks/exhaustive-deps suppression from admin-orders-manager.tsx", () => {
    const adminOrdersSrc = readFileSync(
      resolve(SRC_ROOT, "features/admin/admin-orders-manager.tsx"),
      "utf8"
    );
    expect(adminOrdersSrc).not.toContain("eslint-disable-next-line");
    expect(adminOrdersSrc).not.toContain("react-hooks/exhaustive-deps");
  });

  it("preserves authenticated user state in use-cart-snapshot when cart merge fails", async () => {
    window.localStorage.setItem(
      GUEST_CART_STORAGE_KEY,
      JSON.stringify([{ productId: "p-1", quantity: 1 }])
    );

    apiFetchMock.mockImplementation((path: string) => {
      if (path === "/api/v1/auth/me") {
        return Promise.resolve({
          id: "u-auth-1",
          name: "Signed In User",
          email: "signed@example.com",
          role: "CUSTOMER",
          status: "ACTIVE",
          phone: null,
          emailVerifiedAt: null,
        });
      }
      if (path === "/api/v1/cart/merge") {
        return Promise.reject(new Error("Temporary merge error"));
      }
      if (path === "/api/v1/cart") {
        return Promise.resolve({
          items: [],
          subtotalMinor: 0,
          currency: "ETB",
          itemCount: 0,
          warnings: [],
        });
      }
      if (path === "/api/v1/account/wishlist") {
        return Promise.resolve([]);
      }
      return Promise.resolve({});
    });

    const snapshot = await refreshCartSnapshot();
    expect(snapshot.isAuthenticated).toBe(true);
    expect(snapshot.user?.id).toBe("u-auth-1");
  });

  it("renders accessible error alerts instead of throwing on SSR page fetch failures", async () => {
    publicApiFetchMock.mockRejectedValue(new Error("Backend unreachable"));
    serverApiFetchMock.mockRejectedValue(new Error("Backend unreachable"));
    getServerSessionUserMock.mockResolvedValue({ id: "u-1", role: "SELLER" });

    const pages = await Promise.all([
      LeaderboardPage({ searchParams: Promise.resolve({}) }),
      ProductDetailPage({ params: Promise.resolve({ slug: "test-craft" }) }),
      ArtisanShopPage({ params: Promise.resolve({ slug: "test-studio" }) }),
      SellerDashboardOverviewPage(),
      SellerOrdersPage(),
      SellerPayoutsPage(),
      SellerPerformancePage(),
      SellerEnquiriesPage(),
    ]);

    for (const pageEl of pages) {
      cleanup();
      render(pageEl);
      expect(screen.getByRole("alert")).toBeTruthy();
    }
  });

  it("does not cache sessions across middleware requests or fail-open on network errors", async () => {
    const middlewareSrc = readFileSync(resolve(SRC_ROOT, "middleware.ts"), "utf8");
    expect(middlewareSrc).not.toContain("verifiedSessionCache");

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    // 1) Network error must fail closed (redirect to /login) even for /account and /checkout
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));
    for (const target of ["/account", "/checkout"]) {
      const req = new NextRequest(`http://localhost:3000${target}`, {
        headers: { cookie: "enku_session=tok-123" },
      });
      const res = await middleware(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain(`/login?next=${encodeURIComponent(target)}`);
    }

    // 2) Immediately revoked session must not be served from an in-memory 10s cache
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "u1", role: "CUSTOMER" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 401 }));

    const reqOk = new NextRequest("http://localhost:3000/account", {
      headers: { cookie: "enku_session=tok-revoked" },
    });
    const resOk = await middleware(reqOk);
    expect(resOk.status).toBe(200);

    const reqRevoked = new NextRequest("http://localhost:3000/account", {
      headers: { cookie: "enku_session=tok-revoked" },
    });
    const resRevoked = await middleware(reqRevoked);
    expect(resRevoked.status).toBe(307);
    expect(resRevoked.headers.get("location")).toContain("/login?next=%2Faccount");
  });

  it("supports both Cloudinary multipart POST (fields) and local PUT in uploadSignedFile", async () => {
    document.cookie = "enku_csrf=test-csrf-123";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            secure_url: "https://res.cloudinary.com/demo/image/upload/v1/products/abc.jpg",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ fileKey: "products/local.jpg" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    // 1) Cloudinary signed upload (non-empty fields) -> multipart POST without credentials
    apiFetchMock.mockResolvedValueOnce({
      uploadUrl: "https://api.cloudinary.com/v1_1/demo/auto/upload",
      fileKey: "products/abc",
      publicUrl: "https://res.cloudinary.com/demo/image/upload/products/abc",
      fields: {
        api_key: "123",
        signature: "sig",
        timestamp: "1700000000",
        public_id: "products/abc",
      },
    });
    const fakeFile = new File(["img"], "craft.jpg", { type: "image/jpeg" });
    const cloudResult = await uploadSignedFile(fakeFile, "product_image");
    expect(cloudResult.fileKey).toBe("products/abc");
    expect(cloudResult.publicUrl).toBe(
      "https://res.cloudinary.com/demo/image/upload/v1/products/abc.jpg"
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).body).toBeInstanceOf(FormData);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).credentials).toBeUndefined();

    // 2) Local upload (empty fields) -> PUT with credentials + X-CSRF-Token
    apiFetchMock.mockResolvedValueOnce({
      uploadUrl: "/api/v1/uploads/local/tok-1",
      fileKey: "products/local.jpg",
      publicUrl: "/api/v1/uploads/public/products/local.jpg",
      fields: {},
    });
    const localResult = await uploadSignedFile(fakeFile, "product_image");
    expect(localResult.publicUrl).toBe("/api/v1/uploads/public/products/local.jpg");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: "PUT",
      credentials: "include",
    });
  });
});
