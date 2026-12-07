import Link from "next/link";
import { ArrowUpRight, BarChart3, Clock, PackageCheck, Wallet } from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import type {
  SellerDashboardDto,
  SellerOrderSummaryDto,
  SellerPerformanceDto,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";

function percentOf(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / whole) * 100)));
}

export function SellerPeriodComparisonCard({
  performance,
}: {
  performance: SellerPerformanceDto;
}) {
  const maxSalesMinor = Math.max(1, ...performance.periods.map((p) => p.netSalesMinor));

  return (
    <section className="enku-seller-window enku-stage enku-seller-stage">
      <div className="enku-seller-window__chrome">
        <div className="flex items-center gap-2.5">
          <span className="enku-seller-window__dots" aria-hidden="true">
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
          </span>
          <BarChart3 className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[var(--seller-ink)]">
            {t("seller.periodComparisonTitle")}
          </h2>
        </div>
        <Badge tone="accent">{performance.timezone}</Badge>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {performance.periods.length === 0 ? (
          <p className="rounded-2xl bg-[var(--seller-bg)] p-4 text-sm text-[var(--seller-muted-text)]">
            {t("seller.financeChartEmpty")}
          </p>
        ) : (
          <div className="space-y-4">
            {performance.periods.map((period) => {
              const ratio = period.netSalesMinor > 0 ? period.netSalesMinor / maxSalesMinor : 0;
              return (
                <div
                  key={period.period}
                  className="space-y-2 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--seller-ink)]">{period.period}</span>
                      <span className="inline-flex items-center rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
                        {period.rank !== null ? `#${period.rank}` : "Unranked"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 tabular-nums">
                      <span className="text-[var(--seller-muted-text)]">
                        {period.completedOrders} orders · {period.fulfilmentRatePct}% fulfilled
                      </span>
                      <span className="rounded-full bg-[var(--seller-info)]/18 px-2.5 py-0.5 font-bold text-[var(--seller-ink)]">
                        {etb(period.netSalesMinor)}
                      </span>
                    </div>
                  </div>
                  <Meter value={ratio} tone="accent" className="h-2 w-full" />
                </div>
              );
            })}
          </div>
        )}
      </div>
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
  const paidRatio = Math.min(1, Math.max(0, dash.paidPayoutsMinor / payoutPoolTotal));

  const topOrders = recentOrders.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Financial Allocation Breakdown */}
        <section className="enku-seller-window enku-stage enku-seller-stage">
          <div className="enku-seller-window__chrome">
            <div className="flex items-center gap-2.5">
              <span className="enku-seller-window__dots" aria-hidden="true">
                <span className="enku-seller-window__dot" />
                <span className="enku-seller-window__dot" />
                <span className="enku-seller-window__dot" />
              </span>
              <Wallet className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--seller-ink)]">
                {t("seller.financeChartTitle")}
              </h2>
            </div>
            <Link
              href="/seller/payouts"
              className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[var(--seller-bg)] px-3 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-border)]/60"
            >
              <span>{t("seller.navPayouts")}</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
            </Link>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            {gross <= 0 ? (
              <p className="rounded-2xl bg-[var(--seller-bg)] p-4 text-sm text-[var(--seller-muted-text)]">
                {t("seller.financeChartEmpty")}
              </p>
            ) : (
              <>
                <div className="space-y-3">
                  <div
                    role="img"
                    aria-label={`${t("seller.financeChartTitle")}: ${netPct}% net earnings, ${feePct}% platform fees, ${refundPct}% refunds`}
                    className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--seller-bg)]"
                  >
                    {netPct > 0 && (
                      <div
                        className="h-full bg-[var(--seller-ink)]"
                        style={{ width: `${netPct}%` }}
                      />
                    )}
                    {feePct > 0 && (
                      <div
                        className="h-full bg-[var(--seller-info)]"
                        style={{ width: `${feePct}%` }}
                      />
                    )}
                    {refundPct > 0 && (
                      <div
                        className="h-full bg-[var(--seller-accent)]"
                        style={{ width: `${refundPct}%` }}
                      />
                    )}
                  </div>

                  <dl className="grid grid-cols-1 gap-2.5 pt-1 text-xs sm:grid-cols-3">
                    <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                      <dt className="flex items-center gap-1.5 text-[var(--seller-muted-text)]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[var(--seller-ink)]" />
                        Net Earnings ({netPct}%)
                      </dt>
                      <dd className="mt-1.5 text-sm font-bold text-[var(--seller-ink)] tabular-nums">
                        {etb(netEarnings)}
                      </dd>
                    </div>

                    <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                      <dt className="flex items-center gap-1.5 text-[var(--seller-muted-text)]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[var(--seller-info)]" />
                        Commission ({feePct}%)
                      </dt>
                      <dd className="mt-1.5 text-sm font-bold text-[var(--seller-ink)] tabular-nums">
                        {etb(fees)}
                      </dd>
                    </div>

                    <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                      <dt className="flex items-center gap-1.5 text-[var(--seller-muted-text)]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[var(--seller-accent)]" />
                        Refunds ({refundPct}%)
                      </dt>
                      <dd className="mt-1.5 text-sm font-bold text-[var(--seller-ink)] tabular-nums">
                        {etb(refunds)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-2 border-t border-[var(--seller-border)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--seller-ink)]">
                      {t("seller.payoutProgressLabel")}
                    </span>
                    <span className="rounded-full bg-[var(--seller-info)]/18 px-2.5 py-0.5 font-semibold text-[var(--seller-ink)] tabular-nums">
                      Paid {etb(dash.paidPayoutsMinor)} · Available{" "}
                      {etb(dash.availableBalanceMinor)}
                    </span>
                  </div>
                  <Meter value={paidRatio} tone="accent" className="h-2 w-full" />
                </div>
              </>
            )}
          </div>
        </section>

        {/* Sales Activity by EAT Ranking Period */}
        {performance ? (
          <SellerPeriodComparisonCard performance={performance} />
        ) : (
          <section className="enku-seller-window p-6 space-y-3">
            <h2 className="text-base font-bold text-[var(--seller-ink)]">
              {t("seller.periodComparisonTitle")}
            </h2>
            <p className="text-sm text-[var(--seller-muted-text)]">
              {t("seller.financeChartEmpty")}
            </p>
          </section>
        )}
      </div>

      {/* Recent Orders & Fulfilment Activity */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-seller-window__dots" aria-hidden="true">
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
            </span>
            <PackageCheck className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--seller-ink)]">
              {t("seller.recentOrdersHeading")}
            </h2>
          </div>
          <Link
            href="/seller/orders"
            className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[var(--seller-bg)] px-3 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-border)]/60"
          >
            <span>View all ({recentOrders.length})</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
          </Link>
        </div>

        <div className="p-5 sm:p-6">
          {topOrders.length === 0 ? (
            <p className="rounded-2xl bg-[var(--seller-bg)] p-4 text-sm text-[var(--seller-muted-text)]">
              {t("seller.ordersEmpty")}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--seller-border)]">
              {topOrders.map((ord) => (
                <li
                  key={ord.orderId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--seller-info)]/18 px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--seller-ink)]">
                        {ord.orderNumber}
                      </span>
                      <Badge tone="warning">{ord.shipmentStatus ?? ord.orderStatus}</Badge>
                    </div>
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[var(--seller-muted-text)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                      <span>
                        {formatEatDateTime(new Date(ord.placedAt))} EAT · {ord.sellerItemCount}{" "}
                        unit(s)
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-bold text-[var(--seller-ink)] tabular-nums">
                        {etb(ord.sellerNetMinor)}
                      </p>
                      <p className="text-xs text-[var(--seller-muted-text)] tabular-nums">
                        Gross {etb(ord.sellerGrossMinor)}
                      </p>
                    </div>
                    <Link
                      href={`/seller/orders/${ord.orderId}`}
                      className="inline-flex min-h-10 items-center rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-ink)] hover:text-white"
                    >
                      Manage
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
