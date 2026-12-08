import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { ApiError, fallbackHttpErrorMessage, getFieldErrorMessage } from "@/lib/api";
import manifest from "@/app/manifest";
import type { ProductSortOption } from "@/lib/auth-types";
import { t, type MessageKey } from "@/lib/i18n";

const SRC_ROOT = resolve(__dirname, "../../src");
const PUBLIC_ROOT = resolve(__dirname, "../../public");

describe("UI improvements and StageShow integration", () => {
  it("handles both string and string[] backend field errors safely", () => {
    const err = new ApiError(
      422,
      "VALIDATION_ERROR",
      "Validation failed",
      undefined,
      {
        idempotencyKey: ["Idempotency key is required", "Must be a UUID"],
        email: "Enter a valid email address",
      },
      "req-123"
    );

    expect(getFieldErrorMessage(err.fields, "idempotencyKey")).toBe(
      "Idempotency key is required"
    );
    expect(getFieldErrorMessage(err.fields, "email")).toBe(
      "Enter a valid email address"
    );
    expect(getFieldErrorMessage(err.fields, "missing")).toBeUndefined();
  });

  it("exposes backend-aligned sort options and StageShow/gallery i18n copy", () => {
    const supportedSorts: ProductSortOption[] = [
      "newest",
      "best_selling",
      "top_rated",
      "price_asc",
      "price_desc",
      "title_asc",
    ];
    expect(supportedSorts).toHaveLength(6);

    const keys: MessageKey[] = [
      "shop.sortTopRated",
      "shop.sortBestSelling",
      "stageshow.heroAria",
      "stageshow.heroTagVerified",
      "stageshow.rankingsAria",
      "stageshow.rankingsTitlePaid",
      "stageshow.rankingsTitleDelivered",
      "stageshow.rankingsTitleBoard",
      "stageshow.rankingsRatingTitle",
      "stageshow.sellerAria",
      "stageshow.sellerWindowTitle",
      "stageshow.bentoEscrowTitle",
      "stageshow.bentoStatLead",
      "stageshow.bentoRegionsTitle",
      "stageshow.bentoFairTitle",
    ];
    for (const key of keys) {
      expect(t(key).trim().length).toBeGreaterThan(0);
    }

    expect(
      t("product.gallerySelectPhoto", { index: 2, total: 4 })
    ).toBe("View product photo 2 of 4");
  });

  it("keeps custom Enku StageShow styles free of raw hex literals and heading tags", () => {
    const css = readFileSync(
      resolve(SRC_ROOT, "components/stageshow/enku-look.css"),
      "utf8"
    );
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const stageFiles = [
      "components/stageshow/HeroMarketplaceStage.tsx",
      "components/stageshow/RankingsFlowStage.tsx",
      "components/stageshow/SellerOnboardingStage.tsx",
    ];
    for (const rel of stageFiles) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source).not.toMatch(/<h[1-6]\b/);
      expect(source).toContain("overflow-hidden");
      expect(source).toContain("compact={{ below: 420");
    }

    const bentoSource = readFileSync(
      resolve(SRC_ROOT, "components/stageshow/CraftTrustBento.tsx"),
      "utf8"
    );
    expect(bentoSource).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(bentoSource).not.toMatch(/<h[1-6]\b/);
    expect(bentoSource).toContain("overflow-hidden");
  });

  it("enforces AA clay-strong text contrast and streamlined product cards across public components", () => {
    const files = [
      "app/(public)/discover/page.tsx",
      "app/(public)/shop/page.tsx",
      "components/layout/site-footer.tsx",
      "features/artisans/artisan-card.tsx",
      "features/catalogue/product-card.tsx",
      "app/(public)/products/[slug]/page.tsx",
      "app/(public)/leaderboard/page.tsx",
    ];
    for (const rel of files) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source).not.toMatch(/hover:text-\[var\(--clay\)\]/);
      expect(source).not.toMatch(/(?<![-\w])text-\[var\(--clay\)\]/);
      expect(source).toContain("var(--clay-strong)");
    }

    const cardSource = readFileSync(
      resolve(SRC_ROOT, "features/catalogue/product-card.tsx"),
      "utf8"
    );
    expect(cardSource).not.toContain('t("card.viewProduct")');
  });

  it("provides a valid PWA manifest, PNG icons, security-hardened service worker, and token-only mobile PWA components", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    expect(m.icons?.some((i) => i.sizes === "192x192")).toBe(true);
    expect(m.icons?.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);

    for (const iconFile of [
      "icons/icon-192.png",
      "icons/icon-512.png",
      "icons/icon-maskable-512.png",
      "icons/apple-touch-icon.png",
    ]) {
      const buf = readFileSync(resolve(PUBLIC_ROOT, iconFile));
      // Verify real PNG magic header 89 50 4E 47
      expect(buf.subarray(0, 4).toString("hex")).toBe("89504e47");
    }

    const sw = readFileSync(resolve(PUBLIC_ROOT, "sw.js"), "utf8");
    for (const bypass of ["/api/", "/admin", "/seller", "/account", "/checkout", "/cart"]) {
      expect(sw).toContain(`"${bypass}"`);
    }

    for (const rel of [
      "app/offline/page.tsx",
      "components/pwa/pwa-provider.tsx",
      "components/pwa/offline-retry-button.tsx",
      "components/layout/mobile-bottom-nav.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    const heroPhoto = readFileSync(resolve(PUBLIC_ROOT, "images/hero-crafts.jpg"));
    expect(heroPhoto.subarray(0, 2).toString("hex")).toBe("ffd8");

    const filtersSource = readFileSync(
      resolve(SRC_ROOT, "features/catalogue/shop-filters.tsx"),
      "utf8"
    );
    expect(filtersSource).toContain("shop.priceUnder1500");
    expect(filtersSource).toContain("shop.price1500to3000");
    expect(filtersSource).toContain("shop.priceOver3000");
  });

  it("surfaces actionable messages on 5xx upstream proxy errors and avoids raw hex in admin pages", () => {
    expect(fallbackHttpErrorMessage(500)).toContain("backend server is running");
    expect(fallbackHttpErrorMessage(503)).toContain("HTTP 503");
    expect(fallbackHttpErrorMessage(404)).toBe("Request failed with status 404");

    for (const rel of [
      "app/admin/layout.tsx",
      "app/admin/page.tsx",
      "app/admin/error.tsx",
      "features/admin/admin-nav.tsx",
      "features/admin/admin-shell.tsx",
      "features/admin/admin-operations-visuals.tsx",
      "features/admin/sellers-review-queue.tsx",
      "features/admin/products-moderation-queue.tsx",
      "features/admin/admin-orders-manager.tsx",
      "features/admin/admin-refunds-manager.tsx",
      "features/admin/admin-reports-payouts.tsx",
      "features/admin/admin-reviews-manager.tsx",
      "features/admin/admin-enquiries-manager.tsx",
      "app/admin/enquiries/page.tsx",
      "app/admin/payouts/page.tsx",
      "app/admin/delivery-zones/page.tsx",
      "features/admin/users-manager.tsx",
      "features/admin/categories-manager.tsx",
      "features/admin/content-pages-manager.tsx",
      "features/admin/homepage-manager.tsx",
      "features/admin/settings-manager.tsx",
      "features/admin/delivery-zones-manager.tsx",
      "features/admin/audit-log-viewer.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    // Customer pages and navigation must not expose /admin links
    for (const customerRel of [
      "components/layout/site-header.tsx",
      "components/layout/mobile-bottom-nav.tsx",
      "app/account/page.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, customerRel), "utf8");
      expect(source).not.toContain('href="/admin"');
      expect(source).not.toContain("nav.adminDashboard");
    }

    // Storefront header/footer/mobile-nav exclude /admin routes so AdminShell renders standalone
    for (const storefrontRel of [
      "components/layout/site-header.tsx",
      "components/layout/site-footer.tsx",
      "components/layout/mobile-bottom-nav.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, storefrontRel), "utf8");
      expect(source).toContain('pathname.startsWith("/admin/")');
    }

    // Actionable operational queues are restored on the admin overview and operational pages omit Count tickers
    const adminPageSource = readFileSync(resolve(SRC_ROOT, "app/admin/page.tsx"), "utf8");
    const adminVisualsSource = readFileSync(
      resolve(SRC_ROOT, "features/admin/admin-operations-visuals.tsx"),
      "utf8"
    );
    const adminShellSource = readFileSync(resolve(SRC_ROOT, "features/admin/admin-shell.tsx"), "utf8");
    expect(adminPageSource).toContain("AdminOperationalQueues");
    expect(adminVisualsSource).toContain("AdminOperationalQueues");
    expect(adminVisualsSource).not.toContain("<Count ");
    expect(adminVisualsSource).toContain('data-testid="orders-lifecycle-chart"');
    expect(adminShellSource).toContain('aria-label="Admin mobile bar"');
  });
});
