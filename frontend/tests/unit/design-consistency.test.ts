import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = resolve(__dirname, "../../src");

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("Phase 3: Design consistency, contrast & standardized timelines", () => {
  it("uses canonical DESIGN.md --clay primary CTA and --focus rings on core UI primitives", () => {
    const buttonSource = readFileSync(resolve(SRC_DIR, "components/ui/button.tsx"), "utf8");
    const inputSource = readFileSync(resolve(SRC_DIR, "components/ui/input.tsx"), "utf8");

    expect(buttonSource).toContain("bg-[var(--clay)] text-white hover:bg-[var(--clay-strong)]");
    expect(buttonSource).toContain("focus-visible:outline-[var(--focus)]");
    expect(inputSource).toContain("focus-visible:outline-[var(--focus)]");
    expect(inputSource).not.toContain("focus-visible:outline-[var(--forest)]");
  });

  it("has zero remaining --forest focus outlines or low-contrast --green/--seller-muted text violations in src/", () => {
    const files = collectSourceFiles(SRC_DIR);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content, `${file} still uses focus-visible:outline-[var(--forest)]`).not.toContain(
        "focus-visible:outline-[var(--forest)]"
      );
      expect(content, `${file} still uses low-contrast text-[var(--green)]`).not.toContain(
        "text-[var(--green)]"
      );
    }

    const shipmentControls = readFileSync(
      resolve(SRC_DIR, "features/seller/seller-shipment-controls.tsx"),
      "utf8"
    );
    const workspace = readFileSync(
      resolve(SRC_DIR, "features/seller/seller-orders-workspace.tsx"),
      "utf8"
    );
    const reviewsPanel = readFileSync(
      resolve(SRC_DIR, "features/seller/seller-reviews-panel.tsx"),
      "utf8"
    );

    expect(shipmentControls).not.toContain(': "text-[var(--seller-muted)]"');
    expect(workspace).not.toContain("placeholder:text-[var(--seller-muted)]");
    expect(reviewsPanel).not.toContain("placeholder:text-[var(--seller-muted)]");
  });

  it("keeps the Seller Studio monochrome + yellow/blue palette intact", () => {
    const globals = readFileSync(resolve(SRC_DIR, "app/globals.css"), "utf8");
    const sellerShell = readFileSync(resolve(SRC_DIR, "features/seller/seller-shell.tsx"), "utf8");
    const sellerNav = readFileSync(resolve(SRC_DIR, "features/seller/seller-nav.tsx"), "utf8");

    expect(globals.toLowerCase()).toContain("--seller-bg: #f4f4f6");
    expect(globals.toLowerCase()).toContain("--seller-accent: #facc15");
    expect(globals.toLowerCase()).toContain("--seller-info: #60a5fa");
    expect(sellerShell).toContain("bg-[var(--seller-bg)]");
    expect(sellerNav).toContain("bg-[var(--seller-ink)]");
  });

  it("isolates Admin order-item controls from --seller-* tokens", () => {
    const itemControls = readFileSync(
      resolve(SRC_DIR, "features/seller/seller-order-item-controls.tsx"),
      "utf8"
    );
    const adminOrders = readFileSync(
      resolve(SRC_DIR, "features/admin/admin-orders-manager.tsx"),
      "utf8"
    );

    expect(itemControls).toContain("isAdmin");
    expect(itemControls).toContain("focus-visible:outline-[var(--focus)]");
    expect(adminOrders).toContain("isAdmin");
  });

  it("standardizes order timelines across Customer, Seller, and Admin via OrderTimeline", () => {
    const timelineSource = readFileSync(
      resolve(SRC_DIR, "features/orders/order-timeline.tsx"),
      "utf8"
    );
    const customerOrder = readFileSync(
      resolve(SRC_DIR, "app/account/orders/[id]/page.tsx"),
      "utf8"
    );
    const sellerOrder = readFileSync(
      resolve(SRC_DIR, "app/seller/orders/[id]/page.tsx"),
      "utf8"
    );
    const sellerWorkspace = readFileSync(
      resolve(SRC_DIR, "features/seller/seller-orders-workspace.tsx"),
      "utf8"
    );
    const adminOrders = readFileSync(
      resolve(SRC_DIR, "features/admin/admin-orders-manager.tsx"),
      "utf8"
    );

    expect(timelineSource).toContain("formatEatDateTime");
    expect(timelineSource).toContain("order.timelineActorPrefix");
    expect(customerOrder).toContain("<OrderTimeline");
    expect(sellerOrder).toContain("<OrderTimeline");
    expect(sellerWorkspace).toContain("<OrderTimeline");
    expect(adminOrders).toContain("<OrderTimeline");
  });

  it("uses 4:5 portrait framing and sufficient-reviews guard copy on ProductCard", () => {
    const productCard = readFileSync(
      resolve(SRC_DIR, "features/catalogue/product-card.tsx"),
      "utf8"
    );

    expect(productCard).toContain("aspect-[4/5]");
    expect(productCard).toContain('t("card.notEnoughReviews")');
  });
});
