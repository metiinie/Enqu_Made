import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const ARTIFACT_SCREENSHOTS =
  process.env.CAPTURE_SCREENSHOT_DIR ||
  "C:/Users/hp/.gemini/antigravity/brain/71d37866-5d2e-41ad-a039-4bb1f2e4eb9e/scratch/screenshots";

async function captureScreen(page: Page, name: string) {
  if (process.env.CAPTURE_E2E_SCREENSHOTS !== "1") return;
  mkdirSync(ARTIFACT_SCREENSHOTS, { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: resolve(ARTIFACT_SCREENSHOTS, `${name}.png`),
    fullPage:
      name.includes("seller") ||
      name.includes("admin") ||
      name.includes("checkout") ||
      name.includes("full"),
  });
}

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

async function setRoleSession(
  context: BrowserContext,
  baseUrl: string,
  roleToken: "seller-e2e" | "admin-e2e" | "buyer-e2e"
) {
  const host = new URL(baseUrl).hostname;
  const cookieDomains = host === "127.0.0.1" ? ["127.0.0.1", "localhost"] : [host];
  await context.addCookies(
    cookieDomains.flatMap((domain) => [
      {
        name: "enku_session",
        value: roleToken,
        domain,
        path: "/",
      },
      {
        name: "enku_csrf",
        value: "e2e-csrf-token",
        domain,
        path: "/",
      },
    ])
  );

  const apiPort = Number(process.env.E2E_API_PORT || 18080);
  await context.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const targetUrl = `http://127.0.0.1:${apiPort}${url.pathname}${url.search}`;
    const res = await fetch(targetUrl, {
      method: req.method(),
      headers: {
        "Content-Type": req.headers()["content-type"] || "application/json",
        Cookie: `enku_session=${roleToken}; enku_csrf=e2e-csrf-token`,
      },
      body:
        req.method() !== "GET" && req.method() !== "HEAD"
          ? req.postData() ?? undefined
          : undefined,
    });
    const text = await res.text();
    await route.fulfill({
      status: res.status,
      contentType: res.headers.get("content-type") || "application/json",
      body: text,
    });
  });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

test.describe("Enku Made Responsive, StageShow & API State UI Audit", () => {
  test("responsive viewports 360px, 390px, 768px tablet & 1280px desktop render cleanly", async ({
    page,
    baseURL,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    const viewports = [
      { name: "mobile-360", width: 360, height: 800, expectedStageLayout: "compact" },
      { name: "mobile-390", width: 390, height: 844, expectedStageLayout: "compact" },
      { name: "tablet-768", width: 768, height: 1024, expectedStageLayout: "wide" },
      { name: "desktop-1280", width: 1280, height: 800, expectedStageLayout: "wide" },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/shop/);
      await expect(page.locator("h1").first()).toBeVisible();
      await assertNoHorizontalOverflow(page, `/ (${vp.name})`);

      await page.goto("/discover", { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1").first()).toBeVisible();
      const stage = page.locator(".enku-stage .ss-stage").first();
      await expect(stage).toBeVisible();
      await expect(stage).toHaveAttribute("data-layout", vp.expectedStageLayout);
      await expect(page.getByText("Server-verified ETB checkout.")).toBeVisible();
      await expect(page.getByText("Human-reviewed studios")).toBeVisible();
      await assertNoHorizontalOverflow(page, `/discover (${vp.name})`);
      if (vp.name === "mobile-360" || vp.name === "desktop-1280") {
        await captureScreen(page, `home-${vp.name}`);
        await stage.scrollIntoViewIfNeeded();
        await expect(stage).toContainText("Paid · Server verified", { timeout: 6000 });
        await captureScreen(page, `home-full-${vp.name}`);
      }

      if (vp.name === "mobile-360") {
        // Verify on-demand mobile search toggle >= 44px and zero overflow when open
        const searchToggle = page.getByRole("button", { name: "Toggle search" });
        const toggleBox = await searchToggle.boundingBox();
        expect(toggleBox?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
        await searchToggle.click();
        await expect(page.locator("#header-search-mobile")).toBeVisible();
        await assertNoHorizontalOverflow(page, `/ mobile search open (${vp.name})`);
        await searchToggle.click();

        // Verify 2-column 360px product card + optimistic quantity stepper stays overflow-free
        const firstAddBtn = page.getByRole("button", { name: "Add to cart" }).first();
        await firstAddBtn.click();
        await expect(page.getByRole("button", { name: "Increase cart quantity" }).first()).toBeVisible();
        await assertNoHorizontalOverflow(page, `/ 360px 2-col card stepper`);
        await page.getByRole("button", { name: "Decrease cart quantity" }).first().click();
      }

      for (const route of ["/shop", "/how-rankings-work", "/become-a-seller"]) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("h1").first()).toBeVisible();
        await assertNoHorizontalOverflow(page, `${route} (${vp.name})`);
        if (route === "/shop" && (vp.name === "mobile-360" || vp.name === "desktop-1280")) {
          await captureScreen(page, `shop-${vp.name}`);
        }
        if (route === "/shop" && vp.name === "mobile-360" && isMobile) {
          await page.getByRole("button", { name: "Filters" }).click();
          const filterDialog = page.getByRole("dialog", { name: "Filters" });
          await expect(filterDialog).toBeVisible();
          await filterDialog.getByRole("link", { name: "Under 1,500" }).click();
          await expect(page).toHaveURL(/maxEtb=1500/);
        }
        if (route === "/shop" && vp.name === "desktop-1280" && !isMobile) {
          await page.waitForLoadState("load");
          await page.waitForTimeout(350);
          const under1500 = page.locator("aside").getByRole("link", { name: "Under 1,500" });
          await expect(under1500).toBeVisible();
          await under1500.click();
          await expect(page).toHaveURL(/maxEtb=1500/, { timeout: 15_000 });
          await page.getByRole("link", { name: "List view" }).click();
          await expect(page).toHaveURL(/view=list/, { timeout: 15_000 });
          await assertNoHorizontalOverflow(page, "/shop list view (desktop-1280)");
        }
      }

      await page.goto("/products/addis-terracotta-jebena", { waitUntil: "domcontentloaded" });
      await expect(page.locator("h1")).toContainText("Addis Terracotta Jebena");
      await assertNoHorizontalOverflow(page, `product (${vp.name})`);
      if (vp.name === "mobile-390" || vp.name === "tablet-768") {
        await captureScreen(page, `product-${vp.name}`);
      }
    }

    expect(baseURL).toBeTruthy();
  });

  test("reduced-motion settles StageShow immediately to its poster frame", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/discover");

    const stage = page.locator(".enku-stage .ss-stage").first();
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute("data-still", "true");
    await expect(stage).toContainText("In bag");
    await expect(stage).toContainText("Paid · Server verified");
    await captureScreen(page, "home-reduced-motion");
  });

  test("StageShow animates on desktop, adapts across resize, and navigates cleanly to /shop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/discover");

    const stage = page.locator(".enku-stage .ss-stage").first();
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toHaveAttribute("data-layout", "wide");
    await expect(stage).toContainText("Paid · Server verified", { timeout: 6000 });

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveAttribute("data-layout", "compact");
    await assertNoHorizontalOverflow(page, "/ resized 390px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(stage).toHaveAttribute("data-layout", "wide");

    await page.locator('a[href="/shop?category=pottery"]').first().click();
    await expect(page).toHaveURL(/\/shop\?category=pottery/);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByText("Addis Terracotta Jebena").first()).toBeVisible();
  });

  test("product gallery supports thumbnail switching, prev/next buttons, keyboard, zoom modal & mobile target sizes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/products/addis-terracotta-jebena");

    await expect(page.getByText("1 / 3")).toBeVisible();

    const nextBtn = page.getByRole("button", { name: "Next product photo" });
    const nextBox = await nextBtn.boundingBox();
    expect(nextBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(nextBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await nextBtn.click();
    await expect(page.getByText("2 / 3")).toBeVisible();

    await page.getByRole("button", { name: "View product photo 3 of 3" }).click();
    await expect(page.getByText("3 / 3")).toBeVisible();

    await page.getByRole("region", { name: "Addis Terracotta Jebena" }).press("ArrowLeft");
    await expect(page.getByText("2 / 3")).toBeVisible();

    await page.getByRole("button", { name: "Zoom product photo" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("seller dashboard charts, inventory filters & loading/error/empty/success API states work cleanly", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await setRoleSession(context, baseURL!, "seller-e2e");
    const page = await context.newPage();

    await page.goto("/seller");
    await expect(page.getByText("Revenue & Fee Allocation")).toBeVisible();
    await expect(page.getByText("Net Sales by Ranking Period (EAT)")).toBeVisible();
    await expect(page.getByText("EM-2026-1042")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/seller desktop");
    await captureScreen(page, "seller-1280");

    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByRole("navigation", { name: "Seller Studio mobile bar" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/seller mobile 360px");
    await captureScreen(page, "seller-360");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/seller/orders/ord-1");
    await expect(page.getByText("Order Activity Timeline")).toBeVisible();
    await expect(page.getByText("Payment verified server-side")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/seller/orders/ord-1 desktop");

    await page.goto("/seller/performance");
    await expect(page.getByText("Earned Artisan Badges")).toBeVisible();
    await expect(page.getByText("Net Sales by Ranking Period (EAT)")).toBeVisible();

    // Test /seller/products client states: Error + Retry -> Empty -> Populated + Filter Tabs
    let productCallCount = 0;
    const firstProductGate = createGate();
    await page.route("**/api/v1/seller/products", async (route) => {
      productCallCount += 1;
      if (productCallCount === 1) {
        await firstProductGate.promise;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "SERVER_ERROR", message: "Inventory timeout" } }),
        });
        return;
      }
      if (productCallCount === 2) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "[]",
        });
        return;
      }
      await route.fallback();
    });

    await page.goto("/seller/products", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
    firstProductGate.release();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toContainText(
      "Inventory timeout"
    );

    // Retry -> hits empty state
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("You have not created any product listings yet.")).toBeVisible();

    // Reload -> hits populated state & filter tabs
    await page.reload();
    await expect(page.getByRole("button", { name: /Low \/ out of stock/ })).toBeVisible();
    await page.getByRole("button", { name: /Low \/ out of stock/ }).click();
    await expect(page.getByText("Lalibela Coiled Mesob Basket")).toBeVisible();
    await expect(page.getByText("Handwoven Dorze Netela")).toBeHidden();

    // Verify seller can switch seamlessly between Seller Studio and Customer Account (desktop & 360px mobile)
    await page.locator('header a[href="/account"]').first().click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("navigation", { name: "Customer account sections" })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    const sellerMobileBar = page.getByRole("navigation", { name: "Mobile app bar" });
    await expect(sellerMobileBar).toBeVisible();
    await expect(sellerMobileBar.getByRole("link", { name: "Account" })).toHaveAttribute(
      "href",
      "/account"
    );
    await assertNoHorizontalOverflow(page, "/account seller 360px");
    await page
      .getByRole("navigation", { name: "Customer account sections" })
      .getByRole("link", { name: "Seller Studio" })
      .click();
    await expect(page).toHaveURL(/\/seller$/);

    await context.close();
  });

  test("admin dashboard operational queues, analytics & /admin/reports loading/error/empty/success states", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await setRoleSession(context, baseURL!, "admin-e2e");
    const page = await context.newPage();

    await page.goto("/admin");
    await expect(page.getByText("Operational Queues Requiring Action")).toBeVisible();
    await expect(page.getByText("Lalibela Basketry Collective")).toBeVisible();
    await expect(page.getByText("Orders by Lifecycle Status")).toBeVisible();
    await expect(page.getByTestId("orders-lifecycle-chart")).toBeVisible();
    await expect(page.getByText("Best-Selling Categories Share")).toBeVisible();
    await expect(page.getByText("Marketplace Management")).toBeVisible();
    await expect(page.getByText("Axum Loom Workshop")).toBeVisible();
    // Admin shell is completely detached from customer header/footer
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
    await expect(page.getByText("Policies & Help")).toBeHidden();
    await assertNoHorizontalOverflow(page, "/admin desktop");
    await captureScreen(page, "admin-1280");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("navigation", { name: "Admin mobile bar" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin mobile 390px");
    await captureScreen(page, "admin-390");

    await page.setViewportSize({ width: 1280, height: 800 });
    let reportAttempt = 0;
    const firstReportsGate = createGate();
    await page.route("**/api/v1/admin/reports", async (route) => {
      reportAttempt += 1;
      if (reportAttempt === 1) {
        await firstReportsGate.promise;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "BACKEND_DOWN", message: "Reports unavailable" } }),
        });
        return;
      }
      if (reportAttempt === 2) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            grossPaidMerchandiseMinor: 0,
            deliveryFeesCollectedMinor: 0,
            processedRefundsMinor: 0,
            netDeliveredMerchandiseMinor: 0,
            platformFeesEarnedMinor: 0,
            payoutsPaidMinor: 0,
            ordersByStatus: {},
            approvedSellersCount: 0,
            publishedProductsCount: 0,
            topCategories: [],
          }),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto("/admin/reports", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
    firstReportsGate.release();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toContainText(
      "Reports unavailable"
    );

    // Retry -> empty analytics view
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("No order records yet.")).toBeVisible();
    await expect(page.getByText("No delivered sales yet.")).toBeVisible();

    // Reload -> full populated reports
    await page.reload();
    await expect(page.getByText("Orders by Lifecycle Status")).toBeVisible();
    await expect(page.getByText("64 (69%)")).toBeVisible();
    await captureScreen(page, "admin-reports-1280");

    // Check /admin/sellers Pinterest-inspired desktop table + inspector & 360px mobile layout
    await page.goto("/admin/sellers");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Artisan Verification & Studio Directory")).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Selected seller dossier" })).toBeVisible();
    await expect(page.getByText("@tigist-pottery")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/sellers desktop");
    await captureScreen(page, "admin-sellers-1280");

    // Switch to Cards layout and verify on desktop
    await page.getByRole("button", { name: "Cards" }).click();
    await expect(page.getByRole("button", { name: "Review studio" }).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/sellers desktop cards");

    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/sellers mobile 360px");

    // Check /admin/products customer-shop multi-column listing grid
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/products");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const productsGrid = page.getByTestId("admin-products-grid");
    await expect(productsGrid).toBeVisible();
    await expect(productsGrid).toHaveClass(/lg:grid-cols-3/);
    await expect(page.getByText("Addis Terracotta Jebena")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/products desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/products mobile 360px");

    // Check /admin/orders master-detail ledger, lifecycle pipeline & timeline
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/orders");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Selected order inspector" })).toBeVisible();
    await expect(page.getByText("Order Lifecycle Progress")).toBeVisible();
    await expect(page.getByText("Order Activity Timeline")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/orders desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/orders mobile 360px");

    // Check /admin/refunds master-detail desk & /admin/reviews 2-column grid
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/refunds");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Selected refund inspector" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/refunds desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/refunds mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/reviews");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("admin-reviews-grid")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/reviews desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/reviews mobile 360px");

    // Check Finance & Directory (/admin/categories, /admin/users)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/categories");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Craft Department Showcase")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/categories desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/categories mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Tigist Pottery Studio")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/users desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/users mobile 360px");

    // Check Storefront & Governance (/admin/homepage, /admin/content, /admin/settings, /admin/audit-log)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/homepage");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Meskel Artisans Showcase")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/homepage desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/homepage mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/content");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Live Buyer Page Preview")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/content desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/content mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Marketplace Commission (bps)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Addis Ababa Metro" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/settings desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/settings mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/audit-log");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("SETTING_UPDATED")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/audit-log desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/audit-log mobile 360px");

    // Check newly added missing admin routes: /admin/payouts, /admin/enquiries, /admin/delivery-zones
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/payouts");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Artisan Payouts");
    await expect(page.getByText("Issue Payout Voucher")).toBeVisible();
    await expect(page.getByText("CBE-TX-44210")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/payouts desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/payouts mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/enquiries");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Customer Enquiries");
    await expect(page.getByTestId("admin-enquiries-grid")).toBeVisible();
    await expect(page.getByText("Do you weave custom wedding mesob sizes?")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/enquiries desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/enquiries mobile 360px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/admin/delivery-zones");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Delivery Zones");
    await expect(page.getByRole("heading", { name: "Addis Ababa Metro" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/admin/delivery-zones desktop");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalOverflow(page, "/admin/delivery-zones mobile 360px");

    await context.close();
  });

  test("checkout progress bar, trustworthy fee quote error/success & payment result states", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await setRoleSession(context, baseURL!, "buyer-e2e");
    const page = await context.newPage();

    // Test Checkout quote error + recovery
    let quoteCall = 0;
    await page.route("**/api/v1/checkout/quote", async (route) => {
      quoteCall += 1;
      if (quoteCall === 1) {
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "DELIVERY_NOT_AVAILABLE",
              message: "Selected city requires a supported zone.",
            },
          }),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto("/checkout");
    await expect(page.getByText("Step 2 of 4")).toBeVisible();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toContainText(
      "Selected city requires a supported zone."
    );

    await page.unroute("**/api/v1/checkout/quote");
    await page.reload();
    await expect(page.getByText("Addis Ababa Metro")).toBeVisible();
    await expect(
      page.getByText(/Amounts are computed server-side in ETB/)
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "/checkout mobile 390px");
    await captureScreen(page, "checkout-390");

    // Test Checkout Result: loading -> error -> retry -> PAID receipt
    let verifyCall = 0;
    const firstVerifyGate = createGate();
    await page.route("**/api/v1/checkout/verify", async (route) => {
      verifyCall += 1;
      if (verifyCall === 1) {
        await firstVerifyGate.promise;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "GATEWAY_TIMEOUT", message: "Payment check timed out" },
          }),
        });
        return;
      }
      await route.fallback();
    });

    await page.goto("/checkout/result?txRef=tx-e2e-paid-001", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
    firstVerifyGate.release();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toContainText(
      "Payment check timed out"
    );

    await page.getByRole("button", { name: "Re-check payment status" }).click();
    await expect(page.getByText("Order Receipt Summary")).toBeVisible();
    await expect(page.getByText("EM-2026-1099", { exact: true })).toBeVisible();
    await expect(page.getByText("Step 4 of 4")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/checkout/result mobile 390px");
    await captureScreen(page, "checkout-result-390");

    // Verify multi-seller order progress reflects minimum stage + per-artisan breakdown
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/account/orders/ord-multi-1");
    await expect(page.getByText("1 of 2 seller shipments delivered")).toBeVisible();
    await expect(page.getByText("Awaiting acceptance")).toBeVisible();
    await assertNoHorizontalOverflow(page, "/account/orders/ord-multi-1 mobile 360px");

    // Verify customer pages expose no admin links and role-based guard blocks /admin
    await page.goto("/account");
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/account\?forbidden=admin/);

    await context.close();
  });

  test("PWA manifest, service worker, offline shell & mobile app navigation bar work cleanly", async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string }>;
    };
    expect(manifestJson.display).toBe("standalone");
    expect(manifestJson.start_url).toBe("/");
    expect(manifestJson.icons.some((i) => i.src === "/icons/icon-192.png")).toBe(true);

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()["service-worker-allowed"]).toBe("/");

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const mobileBar = page.getByRole("navigation", { name: "Mobile app bar" });
    await expect(mobileBar).toBeVisible();

    const shopTab = mobileBar.getByRole("link", { name: "Shop" });
    const shopBox = await shopTab.boundingBox();
    expect(shopBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Service worker registers cleanly
    const swReady = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active || reg.installing || reg.waiting);
    });
    expect(swReady).toBe(true);

    // Mobile bar hides on product detail (owns sticky Add to Cart bar) and desktop 1280px
    await page.goto("/products/addis-terracotta-jebena", { waitUntil: "domcontentloaded" });
    await expect(mobileBar).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(mobileBar).toBeHidden();

    // Offline fallback route renders cleanly at 360px
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/offline", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toContainText("You are currently offline");
    await assertNoHorizontalOverflow(page, "/offline mobile 360px");
  });
});
