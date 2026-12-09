// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SRC_ROOT = resolve(__dirname, "../../src");
const pushMock = vi.fn();
const refreshMock = vi.fn();
const apiFetchMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/seller/products",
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

import { ProductForm } from "@/features/seller/product-form";
import { SellerProductsList } from "@/features/seller/seller-products-list";
import { publicApiFetch } from "@/lib/server-api";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("Seller product publishing UX and uncached buyer catalogue pages", () => {
  it("uses force-dynamic and no-store SSR fetches across buyer storefront pages", async () => {
    for (const rel of [
      "app/(public)/shop/page.tsx",
      "app/(public)/discover/page.tsx",
      "app/(public)/artisans/page.tsx",
      "app/(public)/artisans/[slug]/page.tsx",
      "app/(public)/products/[slug]/page.tsx",
      "app/(public)/leaderboard/page.tsx",
    ]) {
      const src = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(src, `${rel} should be force-dynamic`).toContain('export const dynamic = "force-dynamic"');
      expect(src, `${rel} should not hardcode ISR revalidate`).not.toMatch(
        /export const revalidate\s*=/
      );
    }

    process.env.API_INTERNAL_URL = "https://enku-made-api.onrender.com";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, limit: 12, offset: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await publicApiFetch("/api/v1/products?limit=12&offset=0", 0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ cache: "no-store" });
    delete process.env.API_INTERNAL_URL;
  });

  it("warns sellers when listing review is active, requires an image on publish, and preserves PUBLISHED edits", async () => {
    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/categories") {
        return Promise.resolve([
          { id: "cat-jewellery", name: "Jewellery", slug: "jewellery", parentId: null, position: 3, isActive: true, createdAt: "2026-12-01T00:00:00Z" },
        ]);
      }
      if (path === "/api/v1/settings/public") {
        return Promise.resolve({ productsRequireReview: true });
      }
      if (path === "/api/v1/seller/products" && opts?.method === "POST") {
        return Promise.resolve({
          id: "prod-jewel-1",
          slug: "axum-silver-cross",
          status: "PENDING_REVIEW",
        });
      }
      return Promise.resolve({});
    });

    render(<ProductForm />);

    expect(
      await screen.findByText(/Listing review is enabled: clicking Submit to publish/i)
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Product title/i), {
      target: { value: "Axum Silver Cross" },
    });
    fireEvent.change(screen.getByLabelText(/Price \(ETB\)/i), {
      target: { value: "2500" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Handcrafted Ethiopian silver filigree cross pendant." },
    });

    // Attempting to submit to publish without images surfaces clear error before API call
    fireEvent.click(screen.getByRole("button", { name: /Submit to publish/i }));
    expect(
      await screen.findByText(/Add at least one product image before publishing\./i)
    ).toBeTruthy();

    // Now test editing an already-PUBLISHED listing omits "Submit to publish" so saving keeps it live
    cleanup();
    apiFetchMock.mockImplementation((path: string) => {
      if (path === "/api/v1/categories") {
        return Promise.resolve([
          { id: "cat-jewellery", name: "Jewellery", slug: "jewellery" },
        ]);
      }
      if (path === "/api/v1/settings/public") {
        return Promise.resolve({ productsRequireReview: true });
      }
      if (path === "/api/v1/seller/products/prod-live") {
        return Promise.resolve({
          id: "prod-live",
          sellerId: "sel-1",
          categoryId: "cat-jewellery",
          categoryName: "Jewellery",
          title: "Gold Cross Ring",
          slug: "gold-cross-ring",
          description: "Hand-forged brass and silver ring.",
          materials: "Silver",
          dimensions: null,
          attributes: null,
          priceMinor: 150000,
          currency: "ETB",
          stock: 4,
          leadTimeDays: null,
          status: "PUBLISHED",
          statusReason: null,
          publishedAt: "2026-12-01T00:00:00Z",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
          images: [{ id: "i-1", url: "https://res.cloudinary.com/demo/ring.jpg", alt: "Ring", position: 0 }],
        });
      }
      return Promise.resolve({});
    });

    render(<ProductForm productId="prod-live" />);
    expect(
      await screen.findByText(/This item is currently published on the buyer page/i)
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Save changes/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Submit to publish/i })).toBeNull();
    expect(screen.getByRole("link", { name: /View in shop/i }).getAttribute("href")).toBe(
      "/products/gold-cross-ring"
    );
  });

  it("shows Pending Review filter, moderation explanation banner, View in shop link, and uses /resume for paused listings", async () => {
    window.history.replaceState({}, "", "/seller/products?submitted=PENDING_REVIEW&slug=bead-cuff");

    apiFetchMock.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/v1/seller/products" && !opts?.method) {
        return Promise.resolve([
          {
            id: "p-pending",
            sellerId: "sel-1",
            categoryId: "cat-j",
            categoryName: "Jewellery",
            title: "Amber Bead Cuff",
            slug: "bead-cuff",
            description: "Handmade bead cuff bracelet.",
            materials: null,
            dimensions: null,
            attributes: null,
            priceMinor: 95000,
            currency: "ETB",
            stock: 5,
            leadTimeDays: null,
            status: "PENDING_REVIEW",
            statusReason: null,
            publishedAt: null,
            createdAt: "2026-12-01T00:00:00Z",
            updatedAt: "2026-12-01T00:00:00Z",
            images: [],
          },
          {
            id: "p-paused",
            sellerId: "sel-1",
            categoryId: "cat-j",
            categoryName: "Jewellery",
            title: "Hammered Silver Bangle",
            slug: "hammered-silver-bangle",
            description: "Hand-hammered sterling bangle.",
            materials: null,
            dimensions: null,
            attributes: null,
            priceMinor: 180000,
            currency: "ETB",
            stock: 6,
            leadTimeDays: null,
            status: "PAUSED",
            statusReason: null,
            publishedAt: "2026-12-01T00:00:00Z",
            createdAt: "2026-12-01T00:00:00Z",
            updatedAt: "2026-12-01T00:00:00Z",
            images: [{ id: "im-2", url: "https://res.cloudinary.com/demo/bangle.jpg", alt: "Bangle", position: 0 }],
          },
        ]);
      }
      if (path === "/api/v1/seller/products/p-paused/resume" && opts?.method === "POST") {
        return Promise.resolve({
          id: "p-paused",
          sellerId: "sel-1",
          categoryId: "cat-j",
          categoryName: "Jewellery",
          title: "Hammered Silver Bangle",
          slug: "hammered-silver-bangle",
          description: "Hand-hammered sterling bangle.",
          materials: null,
          dimensions: null,
          attributes: null,
          priceMinor: 180000,
          currency: "ETB",
          stock: 6,
          leadTimeDays: null,
          status: "PUBLISHED",
          statusReason: null,
          publishedAt: "2026-12-01T00:00:00Z",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
          images: [{ id: "im-2", url: "https://res.cloudinary.com/demo/bangle.jpg", alt: "Bangle", position: 0 }],
        });
      }
      return Promise.resolve({});
    });

    render(<SellerProductsList />);

    expect(
      await screen.findByText(/It is currently Pending Review and will appear on the buyer page/i)
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Pending review \(1\)/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Resume$/i }));

    await waitFor(() => {
      const resumeCall = apiFetchMock.mock.calls.find(
        ([p, o]) =>
          p === "/api/v1/seller/products/p-paused/resume" &&
          (o as RequestInit | undefined)?.method === "POST"
      );
      expect(resumeCall).toBeDefined();
    });

    const viewLinks = await screen.findAllByRole("link", { name: /View in shop/i });
    expect(viewLinks).toHaveLength(2);
    expect(
      viewLinks.every((link) => link.getAttribute("href") === "/products/hammered-silver-bangle")
    ).toBe(true);
  });
});
