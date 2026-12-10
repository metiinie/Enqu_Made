import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  MessageSquare,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import { ServerLoadError } from "@/components/ui/server-load-error";
import "@/components/stageshow/enku-look.css";
import { SellerOverviewCharts } from "@/features/seller/seller-overview-charts";
import type {
  SellerDashboardDto,
  SellerOrderSummaryDto,
  SellerPerformanceDto,
  SellerProductDto,
  SellerProfileDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function SellerDashboardOverviewPage() {
  let shop: SellerProfileDto;
  let dash: SellerDashboardDto;
  let performance: SellerPerformanceDto | null;
  let orders: SellerOrderSummaryDto[];
  let products: SellerProductDto[];
  try {
    [shop, dash, performance, orders, products] = await Promise.all([
      serverApiFetch<SellerProfileDto>("/api/v1/seller/shop"),
      serverApiFetch<SellerDashboardDto>("/api/v1/seller/dashboard"),
      serverApiFetch<SellerPerformanceDto>("/api/v1/seller/performance").catch(() => null),
      serverApiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders").catch(() => []),
      serverApiFetch<SellerProductDto[]>("/api/v1/seller/products").catch(() => []),
    ]);
  } catch (err) {
    return (
      <ServerLoadError
        surface="seller"
        message={err instanceof Error ? err.message : t("seller.errorFallback")}
      />
    );
  }

  const weekPeriod = performance?.periods.find((p) => p.period === "WEEK") ?? performance?.periods[0];
  const publishedCount = products.filter((p) => p.status === "PUBLISHED").length;
  const pendingReviewCount = products.filter((p) => p.status === "PENDING_REVIEW").length;
  const pinboardProducts = products.slice(0, 7);

  return (
    <div className="space-y-6">
      {/* Studio Hero + Static Telemetry Snapshot */}
      <section className="enku-seller-window">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <span className="text-xs font-bold text-[var(--seller-ink)]">
              {t("seller.title")} · {shop.city}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seller-accent)] px-3 py-1 text-[11px] font-bold text-[var(--seller-ink)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--seller-ink)]" aria-hidden="true" />
              {t("seller.shopStatusLabel")}: {shop.status}
            </span>
            <Link
              href="/seller/shop"
              className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-[11px] font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
            >
              <span>{t("seller.navShop")}</span>
              <ArrowUpRight className="h-3 w-3 text-[var(--seller-muted)]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
                {shop.shopName}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[var(--seller-muted-text)]">
                {t("seller.subtitle")}
              </p>
            </div>

            {shop.statusReason && (
              <p
                role="alert"
                className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3.5 text-sm font-medium text-[var(--danger)]"
              >
                {shop.statusReason}
              </p>
            )}

            {/* Quick Pinterest-style Action Pills */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/seller/products/new"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--seller-ink)] px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                <Plus className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
                <span>{t("seller.navNewProduct")}</span>
              </Link>

              <Link
                href="/seller/orders"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-sm font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
              >
                <ShoppingBag className="h-4 w-4 text-[var(--seller-muted)]" aria-hidden="true" />
                <span>{t("seller.navOrders")}</span>
                <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--seller-info)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)] tabular-nums">
                  {dash.pendingItemsCount}
                </span>
              </Link>

              <Link
                href="/seller/enquiries"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-sm font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
              >
                <MessageSquare className="h-4 w-4 text-[var(--seller-muted)]" aria-hidden="true" />
                <span>{t("seller.navEnquiries")}</span>
                {dash.openEnquiriesCount > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--seller-accent)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)] tabular-nums">
                    {dash.openEnquiriesCount}
                  </span>
                )}
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--seller-muted-text)]">
                Studio Snapshot
              </p>
              <span className="rounded-full bg-[var(--seller-info)]/22 px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
                EAT · ETB
              </span>
            </div>

            <div className="rounded-2xl bg-[var(--seller-ink)] p-4 text-white">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                Available Balance
              </p>
              <p className="mt-1 text-2xl font-bold text-white tabular-nums">
                {etb(dash.availableBalanceMinor)}
              </p>
              <p className="mt-1 text-xs text-white/75 tabular-nums">
                Delivered net: {etb(dash.netDeliveredSalesMinor)}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                <p className="text-[11px] text-[var(--seller-muted-text)]">{t("seller.liveListingsLabel")}</p>
                <p className="mt-0.5 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {publishedCount}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                <p className="text-[11px] text-[var(--seller-muted-text)]">{t("seller.weeklyRankLabel")}</p>
                <p className="mt-0.5 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {weekPeriod?.rank ? `#${weekPeriod.rank}` : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                <p className="text-[11px] text-[var(--seller-muted-text)]">{t("seller.ratingLabel")}</p>
                <p className="mt-0.5 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {weekPeriod?.ratingAvg !== null && weekPeriod?.ratingAvg !== undefined
                    ? weekPeriod.ratingAvg.toFixed(1)
                    : "New"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Net Delivered Sales
            </p>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--seller-bg)] text-[var(--seller-ink)]">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[var(--seller-ink)] tabular-nums">
            {etb(dash.netDeliveredSalesMinor)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--seller-muted-text)] tabular-nums">
            Gross {etb(dash.grossDeliveredSalesMinor)} − Refunds {etb(dash.refundedDeliveredMinor)}
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Estimated Net Earnings
            </p>
            <span className="inline-flex rounded-full bg-[var(--seller-info)]/22 px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
              Net
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[var(--seller-ink)] tabular-nums">
            {etb(dash.estimatedNetEarningsMinor)}
          </p>
          <p className="mt-1.5 text-xs text-[var(--seller-muted-text)] tabular-nums">
            Platform fees: {etb(dash.platformFeesMinor)}
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Available Balance
            </p>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--seller-info)]/22 text-[var(--seller-ink)]">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[var(--seller-ink)] tabular-nums">
            {etb(dash.availableBalanceMinor)}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--seller-muted-text)] tabular-nums">
              Paid out: {etb(dash.paidPayoutsMinor)}
            </span>
            <Link
              href="/seller/payouts"
              className="font-semibold text-[var(--seller-info-text)] hover:underline"
            >
              Payouts →
            </Link>
          </div>
        </article>

        <article className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Completed Orders
            </p>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
              <Star className="h-3 w-3 fill-[var(--seller-ink)]" aria-hidden="true" />
              {weekPeriod?.ratingAvg !== null && weekPeriod?.ratingAvg !== undefined
                ? weekPeriod.ratingAvg.toFixed(1)
                : "New"}
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-[var(--seller-ink)] tabular-nums">
            {dash.completedOrdersCount}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-[var(--seller-muted-text)]">
              {dash.pendingItemsCount} item(s) awaiting fulfilment
            </span>
            <Link
              href="/seller/performance"
              className="inline-flex items-center gap-0.5 font-semibold text-[var(--seller-ink)] hover:underline"
            >
              <Award className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
              <span>Rank</span>
            </Link>
          </div>
        </article>
      </div>

      {/* Visual Catalogue Pinboard */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-[var(--seller-ink)]">
                {t("seller.pinboardTitle")}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge tone="neutral">{products.length} total</Badge>
            <Link
              href="/seller/products"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[var(--seller-bg)] px-3 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-border)]/60"
            >
              <span>{t("seller.manageAllLink")}</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {pendingReviewCount > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] px-4 py-3 text-xs font-medium text-[var(--seller-ink)]">
              <span>{t("seller.pendingReviewOverviewNotice", { count: pendingReviewCount })}</span>
              <Link
                href="/seller/products"
                className="font-semibold text-[var(--seller-info-text)] hover:underline"
              >
                {t("seller.manageAllLink")} →
              </Link>
            </div>
          )}
          <p className="mb-4 text-xs text-[var(--seller-muted-text)]">
            {t("seller.pinboardSubtitle")}
          </p>

          <div className="enku-seller-pin-grid">
            {/* Quick-Pin Create Card */}
            <Link
              href="/seller/products/new"
              className="enku-seller-pin group flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-6 text-center transition-colors hover:border-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--seller-ink)] text-[var(--seller-accent)]">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-[var(--seller-ink)]">
                  {t("seller.navNewProduct")}
                </p>
                <p className="mt-0.5 text-xs text-[var(--seller-muted-text)]">
                  {pinboardProducts.length === 0
                    ? t("seller.pinboardEmpty")
                    : "Publish a handmade craft pin"}
                </p>
              </div>
            </Link>

            {pinboardProducts.map((product, idx) => {
              const thumb = product.images[0]?.url;
              const tallAspect = idx % 2 === 0 ? "aspect-[4/5]" : "aspect-square";
              return (
                <article
                  key={product.id}
                  className="enku-seller-pin group overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] transition-shadow hover:shadow-md"
                >
                  <Link href={`/seller/products/${product.id}`} className="block">
                    <div className={cn("relative w-full overflow-hidden bg-[var(--seller-bg)]", tallAspect)}>
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumb}
                          alt={product.images[0]?.alt ?? product.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[var(--seller-muted)]">
                          <Package className="h-8 w-8" aria-hidden="true" />
                        </div>
                      )}

                      <span className="absolute top-2.5 left-2.5 rounded-full bg-[var(--seller-ink)]/90 px-2.5 py-1 text-[11px] font-bold text-white tabular-nums backdrop-blur-xs">
                        {etb(product.listingPriceMinor ?? product.priceMinor)}
                      </span>

                      <span
                        className={cn(
                          "absolute top-2.5 right-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                          product.status === "PUBLISHED"
                            ? "bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                            : "bg-[var(--seller-surface)]/95 text-[var(--seller-ink)]"
                        )}
                      >
                        {product.status}
                      </span>
                    </div>

                    <div className="space-y-1.5 p-3.5">
                      <p className="line-clamp-2 text-sm font-bold text-[var(--seller-ink)]">
                        {product.title}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-[var(--seller-muted-text)]">
                          {product.categoryName}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                            product.stock <= 2
                              ? "bg-[var(--seller-accent)]/35 text-[var(--seller-ink)]"
                              : "bg-[var(--seller-info)]/18 text-[var(--seller-ink)]"
                          )}
                        >
                          {product.stock === 0 ? "Out" : `${product.stock} left`}
                        </span>
                      </div>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Financial Breakdown, Period Sales & Recent Orders */}
      <SellerOverviewCharts dash={dash} performance={performance} recentOrders={orders} />

      {/* Low Stock Alerts */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--seller-ink)]">
              {t("seller.lowStockHeading")}
            </h2>
          </div>
          <Badge tone={dash.lowStockProducts.length > 0 ? "warning" : "success"}>
            {dash.lowStockProducts.length > 0
              ? `${dash.lowStockProducts.length} attention`
              : "Healthy"}
          </Badge>
        </div>

        <div className="p-5 sm:p-6">
          {dash.lowStockProducts.length === 0 ? (
            <p className="rounded-2xl bg-[var(--seller-bg)] p-4 text-sm text-[var(--seller-muted-text)]">
              {t("seller.lowStockEmpty")}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--seller-border)]">
              {dash.lowStockProducts.map((item) => {
                const ratio = item.stock <= 0 ? 0 : Math.min(1, item.stock / 5);
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-bold text-[var(--seller-ink)]">{item.title}</p>
                      <p
                        className={cn(
                          "text-xs font-semibold",
                          item.stock === 0 ? "text-[var(--danger)]" : "text-[var(--seller-muted-text)]"
                        )}
                      >
                        {item.stock === 0 ? t("card.outOfStock") : `${item.stock} remaining`} ·{" "}
                        {item.status}
                      </p>
                      <div className="max-w-44">
                        <Meter
                          value={ratio}
                          tone={item.stock === 0 ? "danger" : "warning"}
                          className="h-1.5 w-full"
                        />
                      </div>
                    </div>
                    <Link
                      href={`/seller/products/${item.id}`}
                      className="inline-flex min-h-10 items-center rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                    >
                      Restock / Edit
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
