// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("@/features/cart/use-cart-snapshot", () => ({
  useCartSnapshot: () => ({
    ready: true,
    isAuthenticated: false,
    user: null,
    quantitiesByProduct: {},
    totalUnits: 0,
    wishlistedIds: new Set<string>(),
  }),
}));

import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { publicApiFetch } from "@/lib/server-api";

const SRC_ROOT = resolve(__dirname, "../../src");

describe("Navigation speed, metadata caching, and Suspense streaming", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    delete process.env.API_INTERNAL_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    cleanup();
  });

  it("remembers the working loopback API origin so subsequent SSR fetches skip dead candidates", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      calls.push(url);
      if (url.startsWith("http://127.0.0.1:8000")) {
        throw new Error("ECONNREFUSED");
      }
      return new Response(JSON.stringify([{ id: "c-1", name: "Textiles", slug: "textiles" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    // First call probes 127.0.0.1:8000, fails, then succeeds on localhost:8000
    const first = await publicApiFetch<Array<{ id: string }>>("/api/v1/categories", 0);
    expect(first).toHaveLength(1);
    expect(calls).toEqual([
      "http://127.0.0.1:8000/api/v1/categories",
      "http://localhost:8000/api/v1/categories",
    ]);

    calls.length = 0;

    // Second call goes directly to localhost:8000 without retrying the dead 127.0.0.1 candidate
    const second = await publicApiFetch<Array<{ id: string }>>("/api/v1/catalogue/locations", 0);
    expect(second).toHaveLength(1);
    expect(calls).toEqual(["http://localhost:8000/api/v1/catalogue/locations"]);
  });

  it("caches dropdown metadata and static CMS pages while keeping live catalogue fetches no-store", () => {
    const shopSrc = readFileSync(resolve(SRC_ROOT, "app/(public)/shop/page.tsx"), "utf8");
    const leaderboardSrc = readFileSync(
      resolve(SRC_ROOT, "app/(public)/leaderboard/page.tsx"),
      "utf8"
    );
    const artisansSrc = readFileSync(resolve(SRC_ROOT, "app/(public)/artisans/page.tsx"), "utf8");
    const productDetailSrc = readFileSync(
      resolve(SRC_ROOT, "app/(public)/products/[slug]/page.tsx"),
      "utf8"
    );
    const artisanDetailSrc = readFileSync(
      resolve(SRC_ROOT, "app/(public)/artisans/[slug]/page.tsx"),
      "utf8"
    );

    expect(shopSrc).toContain('"/api/v1/categories", 30');
    expect(shopSrc).toContain('"/api/v1/catalogue/locations", 30');
    expect(shopSrc).toContain("<Suspense");
    expect(leaderboardSrc).toContain('"/api/v1/categories", 30');
    expect(leaderboardSrc).toContain('"/api/v1/catalogue/locations", 30');
    expect(leaderboardSrc).toContain("<Suspense");
    expect(leaderboardSrc).toContain("<Form");
    expect(leaderboardSrc).not.toMatch(/<form\b/i);
    expect(artisansSrc).toContain('"/api/v1/categories", 30');
    expect(artisansSrc).toContain('"/api/v1/catalogue/locations", 30');
    expect(artisansSrc).toContain("<Suspense");
    expect(artisansSrc).toContain("<Form");
    expect(artisansSrc).not.toMatch(/<form\b/i);
    expect(productDetailSrc).toContain("<Suspense");
    expect(artisanDetailSrc).toContain("<Suspense");

    const siteHeaderSrc = readFileSync(
      resolve(SRC_ROOT, "components/layout/site-header.tsx"),
      "utf8"
    );
    const shopFiltersSrc = readFileSync(
      resolve(SRC_ROOT, "features/catalogue/shop-filters.tsx"),
      "utf8"
    );
    const nextConfigSrc = readFileSync(resolve(SRC_ROOT, "../next.config.ts"), "utf8");
    expect(siteHeaderSrc).toContain("<Form");
    expect(siteHeaderSrc).not.toMatch(/<form\b/i);
    expect(shopFiltersSrc).toContain("<Form");
    expect(shopFiltersSrc).not.toMatch(/<form\b/i);
    expect(nextConfigSrc).toContain("staleTimes");
    expect(nextConfigSrc).toContain("dynamic:");

    for (const rel of [
      "app/(public)/about/page.tsx",
      "app/(public)/help/page.tsx",
      "app/(public)/policies/[slug]/page.tsx",
    ]) {
      const cmsSrc = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(cmsSrc).toContain("publicApiFetch");
      expect(cmsSrc).not.toContain("serverApiFetch");
    }
  });

  it("highlights MobileBottomNav target immediately on tap before route transition completes", () => {
    render(<MobileBottomNav />);
    const leaderboardLink = screen.getByRole("link", { name: /Rankings/i });
    expect(leaderboardLink.getAttribute("aria-current")).toBeNull();

    fireEvent.click(leaderboardLink);
    expect(leaderboardLink.getAttribute("aria-current")).toBe("page");
  });
});
