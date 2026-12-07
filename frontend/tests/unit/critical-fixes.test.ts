import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_NAV_GROUPS } from "@/features/admin/admin-nav";
import { computeOrderProgress } from "@/features/orders/order-progress";
import { t, type MessageKey } from "@/lib/i18n";

const SRC_ROOT = resolve(__dirname, "../../src");

describe("Critical design & architecture fixes", () => {
  it("removes all unconfirmed Chapa and escrow promises from i18n copy and storefront headers", () => {
    const i18nSource = readFileSync(resolve(SRC_ROOT, "lib/i18n.ts"), "utf8");
    // Extract all quoted string values in i18n.ts (ignoring key identifiers like bentoEscrowTitle)
    const keyRegex = /^\s*"([^"]+)":/gm;
    const keys: MessageKey[] = [];
    let match: RegExpExecArray | null;
    while ((match = keyRegex.exec(i18nSource)) !== null) {
      keys.push(match[1] as MessageKey);
    }
    expect(keys.length).toBeGreaterThan(100);

    for (const key of keys) {
      const rendered = t(key);
      expect(rendered, `i18n key "${key}" mentions Chapa`).not.toMatch(/\bchapa\b/i);
      expect(rendered, `i18n key "${key}" promises escrow`).not.toMatch(/\bescrow\b/i);
    }

    for (const rel of [
      "components/layout/site-header.tsx",
      "components/stageshow/HeroMarketplaceStage.tsx",
      "components/stageshow/CraftTrustBento.tsx",
      "app/(public)/products/[slug]/page.tsx",
    ]) {
      const source = readFileSync(resolve(SRC_ROOT, rel), "utf8");
      expect(source, `${rel} mentions Chapa`).not.toMatch(/\bchapa\b/i);
    }
  });

  it("computes multi-seller order progress using minimum active shipment stage instead of max", () => {
    // Multi-seller: Seller 1 DELIVERED (5), Seller 2 still PENDING (1)
    const splitOrder = computeOrderProgress({
      status: "PAID",
      paymentStatus: "SUCCESS",
      items: [
        {
          id: "i1",
          sellerId: "s1",
          sellerShopName: "Tigist Pottery Studio",
          sellerSlug: "tigist-pottery",
          status: "DELIVERED",
        },
        {
          id: "i2",
          sellerId: "s2",
          sellerShopName: "Axum Loom Workshop",
          sellerSlug: "axum-loom",
          status: "PENDING",
        },
      ],
      shipments: [
        { id: "sh1", sellerId: "s1", status: "DELIVERED", trackingRef: "ETH-101" },
        { id: "sh2", sellerId: "s2", status: "PENDING", trackingRef: null },
      ],
    });

    expect(splitOrder.isMultiSeller).toBe(true);
    expect(splitOrder.activeStepIdx).toBe(1); // Payment Verified (NOT 5 / Delivered!)
    expect(splitOrder.allActiveDelivered).toBe(false);
    expect(splitOrder.allActiveAcceptedOrBeyond).toBe(false);
    expect(splitOrder.anyActiveAcceptedOrBeyond).toBe(true);
    expect(splitOrder.hasSplitProgress).toBe(true);
    expect(splitOrder.deliveredShipmentsCount).toBe(1);
    expect(splitOrder.activeShipmentsCount).toBe(2);

    // Multi-seller: Seller 1 DISPATCHED (4), Seller 2 ACCEPTED (2) -> overall Accepted (2)
    const bothAccepted = computeOrderProgress({
      status: "PAID",
      paymentStatus: "SUCCESS",
      items: [
        { id: "i1", sellerId: "s1", sellerShopName: "Shop 1", status: "DISPATCHED" },
        { id: "i2", sellerId: "s2", sellerShopName: "Shop 2", status: "ACCEPTED" },
      ],
      shipments: [
        { id: "sh1", sellerId: "s1", status: "DISPATCHED" },
        { id: "sh2", sellerId: "s2", status: "ACCEPTED" },
      ],
    });
    expect(bothAccepted.activeStepIdx).toBe(2);
    expect(bothAccepted.allActiveAcceptedOrBeyond).toBe(true);
    expect(bothAccepted.allActiveDelivered).toBe(false);

    // Multi-seller partial cancellation: Seller 1 CANCELLED, Seller 2 PREPARING (3) -> Preparing (3)
    const partialCancelled = computeOrderProgress({
      status: "PAID",
      paymentStatus: "SUCCESS",
      items: [
        { id: "i1", sellerId: "s1", sellerShopName: "Shop 1", status: "CANCELLED" },
        { id: "i2", sellerId: "s2", sellerShopName: "Shop 2", status: "PREPARING" },
      ],
      shipments: [
        { id: "sh1", sellerId: "s1", status: "CANCELLED" },
        { id: "sh2", sellerId: "s2", status: "PREPARING" },
      ],
    });
    expect(partialCancelled.activeShipmentsCount).toBe(1);
    expect(partialCancelled.activeStepIdx).toBe(3);

    // Unpaid order stays at step 0 ("Order Placed")
    const unpaid = computeOrderProgress({
      status: "PENDING_PAYMENT",
      paymentStatus: "INITIATED",
      items: [{ id: "i1", sellerId: "s1", sellerShopName: "Shop 1", status: "PENDING" }],
      shipments: [{ id: "sh1", sellerId: "s1", status: "PENDING" }],
    });
    expect(unpaid.activeStepIdx).toBe(0);

    // Completed order reaches step 5 ("Delivered")
    const completed = computeOrderProgress({
      status: "COMPLETED",
      paymentStatus: "SUCCESS",
      items: [{ id: "i1", sellerId: "s1", sellerShopName: "Shop 1", status: "DELIVERED" }],
      shipments: [{ id: "sh1", sellerId: "s1", status: "DELIVERED" }],
    });
    expect(completed.activeStepIdx).toBe(5);
    expect(completed.allActiveDelivered).toBe(true);
  });

  it("preserves bidirectional seller access to customer /account on mobile and desktop", () => {
    const mobileNav = readFileSync(
      resolve(SRC_ROOT, "components/layout/mobile-bottom-nav.tsx"),
      "utf8"
    );
    expect(mobileNav).not.toContain('? "/seller"');
    expect(mobileNav).toContain('"/account"');

    const sellerShell = readFileSync(
      resolve(SRC_ROOT, "features/seller/seller-shell.tsx"),
      "utf8"
    );
    expect(sellerShell).toContain('href="/account"');

    const accountNav = readFileSync(
      resolve(SRC_ROOT, "features/auth/account-nav.tsx"),
      "utf8"
    );
    expect(accountNav).toContain('href="/seller"');
    expect(accountNav).not.toContain('href="/admin"');
    expect(accountNav).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("registers /admin/payouts, /admin/enquiries, and /admin/delivery-zones in AdminNav with real pages", () => {
    const adminHrefs = ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((item) => item.href));
    expect(adminHrefs).toContain("/admin/payouts");
    expect(adminHrefs).toContain("/admin/enquiries");
    expect(adminHrefs).toContain("/admin/delivery-zones");
    expect(adminHrefs).toContain("/admin/reports");

    for (const pageRel of [
      "app/admin/payouts/page.tsx",
      "app/admin/enquiries/page.tsx",
      "app/admin/delivery-zones/page.tsx",
    ]) {
      expect(existsSync(resolve(SRC_ROOT, pageRel)), `Missing ${pageRel}`).toBe(true);
    }
  });

  it("escapes '<' as '\\u003c' in product JSON-LD script injection to prevent XSS", () => {
    const productPageSource = readFileSync(
      resolve(SRC_ROOT, "app/(public)/products/[slug]/page.tsx"),
      "utf8"
    );
    expect(productPageSource).toContain("application/ld+json");
    expect(productPageSource).not.toMatch(/__html:\s*JSON\.stringify\(structuredData\)\s*[,}]/);
    expect(productPageSource).toMatch(
      /JSON\.stringify\(structuredData\)\.replace\(\s*\/<\/g\s*,\s*["']\\\\u003c["']\s*\)/
    );
  });
});
