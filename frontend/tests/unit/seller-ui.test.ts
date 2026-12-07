import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { isSellerNavActive, SELLER_NAV_GROUPS, SELLER_NAV_ITEMS } from "@/features/seller/seller-nav";
import { t } from "@/lib/i18n";
import { contrastRatio } from "./contrast.test";

const SRC_ROOT = resolve(__dirname, "../../src");

describe("Seller Studio UI redesign & palette compliance", () => {
  it("defines the simplified 7 grouped Seller Studio navigation routes", () => {
    expect(
      SELLER_NAV_ITEMS.map((item) => ({
        href: item.href,
        label: t(item.labelKey),
      }))
    ).toEqual([
      { href: "/seller", label: "Overview" },
      { href: "/seller/orders", label: "Orders" },
      { href: "/seller/products", label: "Products" },
      { href: "/seller/enquiries", label: "Enquiries" },
      { href: "/seller/payouts", label: "Payouts" },
      { href: "/seller/performance", label: "Performance & Reviews" },
      { href: "/seller/shop", label: "Shop Profile" },
    ]);

    expect(SELLER_NAV_GROUPS).toHaveLength(2);
    expect(SELLER_NAV_GROUPS.map((g) => t(g.labelKey))).toEqual([
      "Daily Operations",
      "Finance & Studio",
    ]);
  });

  it("activates Seller Studio sections cleanly and keeps operational pages animation-free", () => {
    expect(isSellerNavActive("/seller", "/seller")).toBe(true);
    expect(isSellerNavActive("/seller", "/seller/products")).toBe(false);

    expect(isSellerNavActive("/seller/products", "/seller/products")).toBe(true);
    expect(isSellerNavActive("/seller/products", "/seller/products/prod-123")).toBe(true);
    expect(isSellerNavActive("/seller/products", "/seller/products/new")).toBe(true);
    expect(isSellerNavActive("/seller/orders", "/seller/orders/ord-99")).toBe(true);

    const sellerShell = readFileSync(resolve(SRC_ROOT, "features/seller/seller-shell.tsx"), "utf8");
    expect(sellerShell).toContain('aria-label="Seller Studio mobile bar"');
    expect(sellerShell).not.toContain('variant="pills"');

    for (const opRel of [
      "app/seller/page.tsx",
      "features/seller/seller-orders-workspace.tsx",
      "app/seller/payouts/page.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, opRel), "utf8");
      expect(source).not.toContain("SellerStudioOverviewStage");
      expect(source).not.toContain("SellerOrdersPipelineStage");
      expect(source).not.toContain("SellerPayoutsWalletStage");
      expect(source).not.toContain("window__dots");
    }
  });

  it("defines the requested Seller Studio color palette tokens in globals.css and satisfies AA contrast", () => {
    const css = readFileSync(resolve(SRC_ROOT, "app/globals.css"), "utf8").toLowerCase();
    expect(css).toContain("--seller-bg: #f4f4f6;");
    expect(css).toContain("--seller-surface: #ffffff;");
    expect(css).toContain("--seller-ink: #111111;");
    expect(css).toContain("--seller-muted: #8e8e93;");
    expect(css).toContain("--seller-border: #e5e5ea;");
    expect(css).toContain("--seller-accent: #facc15;");
    expect(css).toContain("--seller-info: #60a5fa;");

    expect(contrastRatio("#111111", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#111111", "#F4F4F6")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#111111")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#111111", "#FACC15")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#111111", "#60A5FA")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#5C5C60", "#F4F4F6")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps Seller Studio StageShow & UI files free of raw hex literals and preserves storefront exclusion", () => {
    for (const stageRel of [
      "components/stageshow/SellerStudioOverviewStage.tsx",
      "components/stageshow/SellerOrdersPipelineStage.tsx",
      "components/stageshow/SellerPayoutsWalletStage.tsx",
    ]) {
      const stageSource = readFileSync(resolve(SRC_ROOT, stageRel), "utf8");
      expect(stageSource, `Raw hex found in ${stageRel}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(stageSource, `Heading tag found in ${stageRel}`).not.toMatch(/<h[1-6]\b/);
      expect(stageSource).toContain("overflow-hidden");
      expect(stageSource).toContain("compact={{ below: 420");
    }

    const sellerFiles = [
      "app/seller/layout.tsx",
      "app/seller/page.tsx",
      "app/seller/loading.tsx",
      "app/seller/error.tsx",
      "app/seller/orders/page.tsx",
      "app/seller/orders/[id]/page.tsx",
      "app/seller/performance/page.tsx",
      "app/seller/payouts/page.tsx",
      "app/seller/enquiries/page.tsx",
      "features/seller/seller-shell.tsx",
      "features/seller/seller-nav.tsx",
      "features/seller/seller-orders-workspace.tsx",
      "features/seller/seller-performance-studio.tsx",
      "features/seller/seller-payouts-history.tsx",
      "features/seller/seller-overview-charts.tsx",
      "features/seller/seller-products-list.tsx",
      "features/seller/product-form.tsx",
      "features/seller/shop-editor.tsx",
      "features/seller/seller-shipment-controls.tsx",
      "features/seller/seller-order-item-controls.tsx",
      "features/seller/seller-reviews-panel.tsx",
      "features/seller/seller-payout-method-form.tsx",
      "features/seller/seller-enquiries-manager.tsx",
    ];
    for (const rel of sellerFiles) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source, `Raw hex found in ${rel}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }

    for (const storefrontRel of [
      "components/layout/site-header.tsx",
      "components/layout/site-footer.tsx",
      "components/layout/mobile-bottom-nav.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, storefrontRel), "utf8");
      expect(source).toContain('pathname.startsWith("/seller/")');
    }
  });
});
