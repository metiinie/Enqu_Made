import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { SellerOverviewCharts } from "@/features/seller/seller-overview-charts";
import type {
  SellerDashboardDto,
  SellerOrderSummaryDto,
  SellerPerformanceDto,
  SellerProfileDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function SellerDashboardOverviewPage() {
  const [shop, dash, performance, orders] = await Promise.all([
    serverApiFetch<SellerProfileDto>("/api/v1/seller/shop"),
    serverApiFetch<SellerDashboardDto>("/api/v1/seller/dashboard"),
    serverApiFetch<SellerPerformanceDto>("/api/v1/seller/performance").catch(() => null),
    serverApiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders").catch(() => []),
  ]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
              {shop.shopName}
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">{t("seller.subtitle")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-semibold text-[var(--charcoal)]">
              {t("seller.shopStatusLabel")}: {shop.status}
            </span>
            <span className="text-xs text-[var(--charcoal)]/70">{shop.city}</span>
          </div>
        </div>

        {shop.statusReason && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]"
          >
            {shop.statusReason}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/seller/orders" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("seller.navOrders")} ({dash.pendingItemsCount} active)
          </Link>
          <Link
            href="/seller/products/new"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            {t("seller.navNewProduct")}
          </Link>
          <Link href="/seller/enquiries" className={cn(buttonVariants({ variant: "ghost" }))}>
            {t("seller.navEnquiries")} ({dash.openEnquiriesCount} open)
          </Link>
        </div>
      </div>

      {/* Earnings & Fulfilment KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            Net Delivered Sales
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
            {etb(dash.netDeliveredSalesMinor)}
          </p>
          <p className="mt-1 text-xs text-[var(--charcoal)]/65">
            Gross {etb(dash.grossDeliveredSalesMinor)} − Refunds {etb(dash.refundedDeliveredMinor)}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            Estimated Net Earnings
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--green-strong)]">
            {etb(dash.estimatedNetEarningsMinor)}
          </p>
          <p className="mt-1 text-xs text-[var(--charcoal)]/65">
            Platform fees: {etb(dash.platformFeesMinor)}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            Available Balance
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
            {etb(dash.availableBalanceMinor)}
          </p>
          <p className="mt-1 text-xs text-[var(--charcoal)]/65">
            Paid out: {etb(dash.paidPayoutsMinor)}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            Completed Orders
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
            {dash.completedOrdersCount}
          </p>
          <p className="mt-1 text-xs text-[var(--charcoal)]/65">
            {dash.pendingItemsCount} item(s) awaiting fulfilment
          </p>
        </div>
      </div>

      {/* Financial Breakdown, Period Sales & Recent Orders */}
      <SellerOverviewCharts
        dash={dash}
        performance={performance}
        recentOrders={orders}
      />

      {/* Low Stock Alerts */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">{t("seller.lowStockHeading")}</h2>
        {dash.lowStockProducts.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--charcoal)]/70">{t("seller.lowStockEmpty")}</p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--sand)]">
            {dash.lowStockProducts.map((item) => {
              const barPct = item.stock <= 0 ? 0 : Math.min(100, item.stock * 20);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold text-[var(--charcoal)]">{item.title}</p>
                    <p
                      className={cn(
                        "text-xs font-medium",
                        item.stock === 0 ? "text-[var(--danger)]" : "text-[var(--clay-strong)]"
                      )}
                    >
                      {item.stock === 0 ? t("card.outOfStock") : `${item.stock} remaining`} ·{" "}
                      {item.status}
                    </p>
                    <div
                      className={cn(
                        "h-1.5 w-40 max-w-full overflow-hidden rounded-full",
                        item.stock === 0 ? "bg-[var(--danger)]/20" : "bg-[var(--sand)]"
                      )}
                    >
                      <div
                        className="h-full rounded-full bg-[var(--gold)]"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                  <Link
                    href={`/seller/products/${item.id}`}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                  >
                    Restock / Edit
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
