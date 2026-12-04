import Link from "next/link";
import { ArrowUpRight, BarChart3, Clock, PackageCheck, Wallet } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import type {
  SellerDashboardDto,
  SellerOrderSummaryDto,
  SellerPerformanceDto,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function percentOf(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / whole) * 100)));
}

export function SellerPeriodComparisonCard({
  performance,
}: {
  performance: SellerPerformanceDto;
}) {
  const maxSalesMinor = Math.max(
    1,
    ...performance.periods.map((p) => p.netSalesMinor)
  );

  return (
    <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3
            className="h-5 w-5 text-[var(--clay-strong)]"
            aria-hidden="true"
          />
          <h2 className="text-lg font-bold text-[var(--charcoal)]">
            {t("seller.periodComparisonTitle")}
          </h2>
        </div>
        <span className="text-xs text-[var(--muted)]">{performance.timezone}</span>
      </div>

      {performance.periods.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">{t("seller.financeChartEmpty")}</p>
      ) : (
        <div className="space-y-4">
          {performance.periods.map((period) => {
            const widthPct =
              period.netSalesMinor > 0
                ? Math.max(4, Math.round((period.netSalesMinor / maxSalesMinor) * 100))
                : 0;
            return (
              <div key={period.period} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--charcoal)]">
                      {period.period}
                    </span>
                    <span className="rounded-full bg-[var(--sand)] px-2 py-0.5 font-semibold text-[var(--charcoal)]">
                      {period.rank !== null ? `#${period.rank}` : "Unranked"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 tabular-nums">
                    <span className="text-[var(--muted)]">
                      {period.completedOrders} orders · {period.fulfilmentRatePct}% fulfilled
                    </span>
                    <span className="font-bold text-[var(--charcoal)]">
                      {etb(period.netSalesMinor)}
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--sand)]">
                  <div
                    className="h-full rounded-full bg-[var(--clay)]"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SellerOverviewCharts({
  dash,
  performance,
  recentOrders,
}: {
  dash: SellerDashboardDto;
  performance: SellerPerformanceDto | null;
  recentOrders: SellerOrderSummaryDto[];
}) {
  const gross = dash.grossDeliveredSalesMinor;
  const netEarnings = Math.max(0, dash.estimatedNetEarningsMinor);
  const fees = Math.max(0, dash.platformFeesMinor);
  const refunds = Math.max(0, dash.refundedDeliveredMinor);
  const allocationTotal = Math.max(1, netEarnings + fees + refunds);

  const netPct = percentOf(netEarnings, allocationTotal);
  const feePct = percentOf(fees, allocationTotal);
  const refundPct = percentOf(refunds, allocationTotal);

  const payoutPoolTotal = Math.max(
    1,
    dash.paidPayoutsMinor + dash.pendingPayoutsMinor + Math.max(0, dash.availableBalanceMinor)
  );
  const paidPct = percentOf(dash.paidPayoutsMinor, payoutPoolTotal);
  const pendingPct = percentOf(dash.pendingPayoutsMinor, payoutPoolTotal);

  const topOrders = recentOrders.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Financial Allocation Breakdown */}
        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet
                className="h-5 w-5 text-[var(--clay-strong)]"
                aria-hidden="true"
              />
              <h2 className="text-lg font-bold text-[var(--charcoal)]">
                {t("seller.financeChartTitle")}
              </h2>
            </div>
            <Link
              href="/seller/payouts"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--clay-strong)] hover:underline"
            >
              <span>{t("seller.navPayouts")}</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {gross <= 0 ? (
            <p className="rounded-xl bg-[var(--sand)]/50 p-4 text-sm text-[var(--muted)]">
              {t("seller.financeChartEmpty")}
            </p>
          ) : (
            <>
              <div className="space-y-2">
                <div
                  role="img"
                  aria-label={`${t("seller.financeChartTitle")}: ${netPct}% net earnings, ${feePct}% platform fees, ${refundPct}% refunds`}
                  className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--sand)]"
                >
                  {netPct > 0 && (
                    <div
                      className="h-full bg-[var(--green)]"
                      style={{ width: `${netPct}%` }}
                    />
                  )}
                  {feePct > 0 && (
                    <div
                      className="h-full bg-[var(--clay)]"
                      style={{ width: `${feePct}%` }}
                    />
                  )}
                  {refundPct > 0 && (
                    <div
                      className="h-full bg-[var(--danger)]"
                      style={{ width: `${refundPct}%` }}
                    />
                  )}
                </div>

                <dl className="grid grid-cols-1 gap-2 pt-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-[var(--sand-dark)] p-2.5">
                    <dt className="flex items-center gap-1.5 text-[var(--muted)]">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--green)]" />
                      Net Earnings ({netPct}%)
                    </dt>
                    <dd className="mt-1 font-bold text-[var(--charcoal)] tabular-nums">
                      {etb(netEarnings)}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-[var(--sand-dark)] p-2.5">
                    <dt className="flex items-center gap-1.5 text-[var(--muted)]">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--clay)]" />
                      Commission ({feePct}%)
                    </dt>
                    <dd className="mt-1 font-bold text-[var(--charcoal)] tabular-nums">
                      {etb(fees)}
                    </dd>
                  </div>

                  <div className="rounded-lg border border-[var(--sand-dark)] p-2.5">
                    <dt className="flex items-center gap-1.5 text-[var(--muted)]">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--danger)]" />
                      Refunds ({refundPct}%)
                    </dt>
                    <dd className="mt-1 font-bold text-[var(--charcoal)] tabular-nums">
                      {etb(refunds)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="border-t border-[var(--sand)] pt-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--charcoal)]">
                    {t("seller.payoutProgressLabel")}
                  </span>
                  <span className="font-semibold text-[var(--muted)] tabular-nums">
                    Paid {etb(dash.paidPayoutsMinor)} · Available{" "}
                    {etb(dash.availableBalanceMinor)}
                  </span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--sand)]">
                  {paidPct > 0 && (
                    <div
                      className="h-full bg-[var(--green)]"
                      style={{ width: `${paidPct}%` }}
                    />
                  )}
                  {pendingPct > 0 && (
                    <div
                      className="h-full bg-[var(--gold)]"
                      style={{ width: `${pendingPct}%` }}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Sales Activity by EAT Ranking Period */}
        {performance ? (
          <SellerPeriodComparisonCard performance={performance} />
        ) : (
          <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
            <h2 className="text-lg font-bold text-[var(--charcoal)]">
              {t("seller.periodComparisonTitle")}
            </h2>
            <p className="text-sm text-[var(--muted)]">{t("seller.financeChartEmpty")}</p>
          </section>
        )}
      </div>

      {/* Recent Orders & Fulfilment Activity */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PackageCheck
              className="h-5 w-5 text-[var(--clay-strong)]"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-[var(--charcoal)]">
              {t("seller.recentOrdersHeading")}
            </h2>
          </div>
          <Link
            href="/seller/orders"
            className="text-xs font-semibold text-[var(--clay-strong)] hover:underline"
          >
            View all ({recentOrders.length})
          </Link>
        </div>

        {topOrders.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">{t("seller.ordersEmpty")}</p>
        ) : (
          <ul className="divide-y divide-[var(--sand)]">
            {topOrders.map((ord) => (
              <li
                key={ord.orderId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--clay-strong)]">
                      {ord.orderNumber}
                    </span>
                    <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                      {ord.shipmentStatus ?? ord.orderStatus}
                    </span>
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {formatEatDateTime(new Date(ord.placedAt))} EAT · {ord.sellerItemCount}{" "}
                      unit(s)
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-sm font-bold text-[var(--charcoal)] tabular-nums">
                      {etb(ord.sellerNetMinor)}
                    </p>
                    <p className="text-xs text-[var(--muted)] tabular-nums">
                      Gross {etb(ord.sellerGrossMinor)}
                    </p>
                  </div>
                  <Link
                    href={`/seller/orders/${ord.orderId}`}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                  >
                    Manage
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
