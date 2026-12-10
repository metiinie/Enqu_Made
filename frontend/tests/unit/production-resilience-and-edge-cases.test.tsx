// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routerPushMock = vi.fn();
const routerRefreshMock = vi.fn();
const routerReplaceMock = vi.fn();
const apiFetchMock = vi.fn();
const uploadSignedFileMock = vi.fn();
const applyServerCartToSnapshotMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
    refresh: routerRefreshMock,
    replace: routerReplaceMock,
  }),
  usePathname: () => "/checkout",
  useSearchParams: () => new URLSearchParams(""),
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

vi.mock("@/lib/uploads", () => ({
  uploadSignedFile: (...args: unknown[]) => uploadSignedFileMock(...args),
}));

vi.mock("@/features/cart/use-cart-snapshot", () => ({
  applyServerCartToSnapshot: (...args: unknown[]) => applyServerCartToSnapshotMock(...args),
  refreshCartSnapshot: vi.fn(),
  useCartSnapshot: () => ({
    ready: true,
    isAuthenticated: true,
    user: null,
    quantitiesByProduct: {},
    totalUnits: 0,
    wishlistedIds: new Set<string>(),
  }),
}));

import { GET as proxyGet, POST as proxyPost, PUT as proxyPut } from "@/app/api/v1/[...path]/route";
import { CheckoutFlow } from "@/features/checkout/checkout-flow";
import { ShopProfileEditor } from "@/features/seller/shop-editor";
import { ApiError } from "@/lib/api";
import { middleware } from "@/middleware";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  process.env.INTERNAL_API_URL = "https://enku-backend.onrender.com";
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

describe("Middleware Render cold-start resilience and role access control", () => {
  it("retries transient 502 on /api/v1/auth/me and allows Seller through without deleting session", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "u-sel-1",
            name: "Selam Artisan",
            email: "selam@example.com",
            phone: null,
            role: "SELLER",
            status: "ACTIVE",
            sellerStatus: "APPROVED",
            sellerSlug: "selam-crafts",
            createdAt: "2026-12-10T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const req = new NextRequest("https://enqu-made.vercel.app/seller/products", {
      headers: { cookie: "enku_session=live-session-token" },
    });
    const res = await middleware(req);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");
  });

  it("fails closed on persistent 503 during Render wake-up while preserving enku_session cookie", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response("Service Unavailable", { status: 503 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const req = new NextRequest("https://enqu-made.vercel.app/admin/orders", {
      headers: { cookie: "enku_session=valid-admin-session" },
    });
    const res = await middleware(req);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://enqu-made.vercel.app/login?next=%2Fadmin%2Forders"
    );
    expect(res.headers.get("set-cookie") ?? "").not.toContain("enku_session=;");
    expect(res.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");
  });

  it("deletes enku_session cookie and redirects to /login?next=... when backend returns 401", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: { code: "UNAUTHORIZED" } }), { status: 401 })) as unknown as typeof fetch;

    const req = new NextRequest("https://enqu-made.vercel.app/account/orders?tab=open", {
      headers: { cookie: "enku_session=expired-token" },
    });
    const res = await middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://enqu-made.vercel.app/login?next=%2Faccount%2Forders%3Ftab%3Dopen"
    );
    expect(res.headers.get("set-cookie") ?? "").toContain("enku_session=;");
  });

  it("enforces role boundaries: CUSTOMER blocked from /seller/* and /admin/* without losing session", async () => {
    globalThis.fetch = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            id: "u-cust-1",
            name: "Yonas Buyer",
            email: "yonas@example.com",
            phone: null,
            role: "CUSTOMER",
            status: "ACTIVE",
            sellerStatus: null,
            sellerSlug: null,
            createdAt: "2026-12-10T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    ) as unknown as typeof fetch;

    const sellerAttempt = await middleware(
      new NextRequest("https://enqu-made.vercel.app/seller/products", {
        headers: { cookie: "enku_session=buyer-token" },
      })
    );
    expect(sellerAttempt.status).toBe(307);
    expect(sellerAttempt.headers.get("location")).toBe(
      "https://enqu-made.vercel.app/account?forbidden=seller"
    );
    expect(sellerAttempt.headers.get("set-cookie") ?? "").not.toContain("enku_session=;");

    const adminAttempt = await middleware(
      new NextRequest("https://enqu-made.vercel.app/admin/sellers", {
        headers: { cookie: "enku_session=buyer-token" },
      })
    );
    expect(adminAttempt.status).toBe(307);
    expect(adminAttempt.headers.get("location")).toBe(
      "https://enqu-made.vercel.app/account?forbidden=admin"
    );
  });
});

describe("/api/v1/[...path] proxy gateway resilience and binary upload fidelity", () => {
  it("retries safe GET requests once on upstream 502 and does NOT double-submit POST mutations", async () => {
    const getFetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    globalThis.fetch = getFetchSpy as unknown as typeof fetch;

    const getRes = await proxyGet(new NextRequest("https://enqu-made.vercel.app/api/v1/categories"), {
      params: Promise.resolve({ path: ["categories"] }),
    });
    expect(getFetchSpy).toHaveBeenCalledTimes(2);
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual({ ok: true });

    const postFetchSpy = vi.fn().mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    globalThis.fetch = postFetchSpy as unknown as typeof fetch;

    const postRes = await proxyPost(
      new NextRequest("https://enqu-made.vercel.app/api/v1/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addressId: "addr-1", idempotencyKey: "k-1" }),
      }),
      { params: Promise.resolve({ path: ["checkout"] }) }
    );
    expect(postFetchSpy).toHaveBeenCalledTimes(1);
    expect(postRes.status).toBe(502);
  });

  it("forwards binary PUT upload bytes intact and returns structured 503 when backend is unreachable", async () => {
    let capturedBytes: Uint8Array | null = null;
    let capturedContentType: string | null = null;

    globalThis.fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const buf = init?.body as ArrayBuffer;
      capturedBytes = new Uint8Array(buf);
      capturedContentType = (init?.headers as Headers).get("content-type");
      return new Response(JSON.stringify({ fileKey: "verification/doc.pdf" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const pdfMagic = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0xff]);
    const putRes = await proxyPut(
      new NextRequest("https://enqu-made.vercel.app/api/v1/uploads/local/tok123", {
        method: "PUT",
        headers: { "Content-Type": "application/pdf" },
        body: pdfMagic,
      }),
      { params: Promise.resolve({ path: ["uploads", "local", "tok123"] }) }
    );

    expect(putRes.status).toBe(201);
    expect(capturedContentType).toBe("application/pdf");
    expect(Array.from(capturedBytes ?? [])).toEqual(Array.from(pdfMagic));

    // Unreachable backend -> structured 503 BACKEND_UNREACHABLE envelope
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("connect ECONNREFUSED")) as unknown as typeof fetch;
    const downRes = await proxyGet(new NextRequest("https://enqu-made.vercel.app/api/v1/health"), {
      params: Promise.resolve({ path: ["health"] }),
    });
    expect(downRes.status).toBe(503);
    const downJson = await downRes.json();
    expect(downJson.error.code).toBe("BACKEND_UNREACHABLE");
  });
});

describe("CheckoutFlow same-origin redirect and idempotency rotation", () => {
  it("keeps /checkout/result redirect on active browser origin even if backend FRONTEND_URL differs, and rotates idempotencyKey on note edits", async () => {
    const checkoutPayloads: Array<{ addressId: string; idempotencyKey: string; customerNote: string | null }> = [];

    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path === "/api/v1/cart") {
        return {
          items: [
            {
              productId: "p-1",
              slug: "silver-cross",
              title: "Gondar Silver Cross",
              priceMinor: 120_000,
              quantity: 1,
              lineTotalMinor: 120_000,
              stock: 4,
              primaryImageUrl: null,
              sellerShopName: "Tigist Studio",
              sellerSlug: "tigist-studio",
            },
          ],
          subtotalMinor: 120_000,
          itemCount: 1,
          warnings: [],
        };
      }
      if (path === "/api/v1/account/addresses") {
        return [
          {
            id: "addr-1",
            label: "Home",
            fullName: "Hanna Buyer",
            phone: "+251922300001",
            city: "Addis Ababa",
            subCity: "Bole",
            line1: "Bole Atlas 19",
            isDefault: true,
          },
        ];
      }
      if (path === "/api/v1/checkout/quote") {
        return {
          subtotalMinor: 120_000,
          deliveryFeeMinor: 10_000,
          discountMinor: 0,
          totalMinor: 130_000,
          currency: "ETB",
          zoneName: "Addis Ababa Metro",
          deliveryMode: "ADMIN",
          shipmentCount: 1,
          shipments: [{ sellerId: "s-1", shopName: "Tigist Studio", feeMinor: 10_000, estimate: "1-2 days" }],
          warnings: [],
        };
      }
      if (path === "/api/v1/checkout") {
        const parsed = JSON.parse(String(opts?.body ?? "{}"));
        checkoutPayloads.push(parsed);
        if (checkoutPayloads.length === 1) {
          throw new ApiError(503, "SERVICE_UNAVAILABLE", "Temporary gateway timeout");
        }
        return {
          orderId: "ord-99",
          orderNumber: "EM-261210-SAFE99",
          txRef: "tx_mock_99",
          paymentProvider: "mock",
          // Simulate backend configured with an alias domain different from window.location.origin!
          checkoutUrl: "https://enku-alias-domain.vercel.app/checkout/result?txRef=tx_mock_99&provider=mock",
          totalMinor: 130_000,
        };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(<CheckoutFlow />);

    const confirmBtn = await screen.findByRole("button", { name: /ETB 1,300/i }, { timeout: 3000 });
    await waitFor(() => expect(confirmBtn.hasAttribute("disabled")).toBe(false));

    // Attempt 1 fails transiently
    fireEvent.click(confirmBtn);
    await screen.findByText(/Temporary gateway timeout/i);
    expect(checkoutPayloads).toHaveLength(1);
    const firstKey = checkoutPayloads[0]!.idempotencyKey;

    // Buyer updates customer note -> idempotencyKey MUST rotate so payload change won't hit 409 IDEMPOTENCY_CONFLICT
    const noteBox = screen.getByPlaceholderText(/Optional gift note/i);
    fireEvent.change(noteBox, { target: { value: "Please call on arrival" } });

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(routerPushMock).toHaveBeenCalledWith("/checkout/result?txRef=tx_mock_99&provider=mock");
    });
    expect(checkoutPayloads).toHaveLength(2);
    expect(checkoutPayloads[1]!.idempotencyKey).not.toBe(firstKey);
    expect(checkoutPayloads[1]!.customerNote).toBe("Please call on arrival");
  });
});

describe("ShopProfileEditor upload guard and cache refresh", () => {
  it("guards against missing publicUrl on image upload and calls router.refresh() after saving shop profile", async () => {
    apiFetchMock.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path === "/api/v1/seller/shop" && (!opts?.method || opts.method === "GET")) {
        return {
          id: "s-1",
          userId: "u-1",
          shopName: "Tigist Filigree",
          slug: "tigist-filigree",
          bio: "Handcrafted silver filigree jewelry from Addis Ababa.",
          city: "Addis Ababa",
          region: "Addis Ababa",
          contactPreference: "Phone",
          profileImageUrl: "https://cdn.example.com/existing-avatar.png",
          coverImageUrl: null,
          status: "APPROVED",
          categories: [{ id: "cat-1", name: "Jewelry", slug: "jewelry" }],
        };
      }
      if (path === "/api/v1/categories") {
        return [{ id: "cat-1", name: "Jewelry", slug: "jewelry" }];
      }
      if (path === "/api/v1/seller/shop" && opts?.method === "PATCH") {
        return { id: "s-1" };
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    // Return null publicUrl to verify existing avatar is preserved and an alert is shown
    uploadSignedFileMock.mockResolvedValueOnce({
      fileKey: "shops/broken.png",
      publicUrl: null,
    });

    const { container } = render(<ShopProfileEditor />);
    await screen.findByDisplayValue("Tigist Filigree");

    const fileInputs = container.querySelectorAll('input[type="file"]');
    expect(fileInputs.length).toBe(2);
    const profileFileInput = fileInputs[1] as HTMLInputElement;

    const fakeFile = new File([new Uint8Array([137, 80, 78, 71])], "avatar.png", {
      type: "image/png",
    });
    fireEvent.change(profileFileInput, { target: { files: [fakeFile] } });

    await screen.findByText(/without a public image URL/i);
    // Existing profile image must NOT have been wiped out
    const avatarImg = screen.getByAltText("Tigist Filigree") as HTMLImageElement;
    expect(avatarImg.src).toBe("https://cdn.example.com/existing-avatar.png");

    // Save shop profile -> router.refresh() called
    const saveBtn = screen.getByRole("button", { name: /Save Shop Profile/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(routerRefreshMock).toHaveBeenCalled();
    });
  });
});
