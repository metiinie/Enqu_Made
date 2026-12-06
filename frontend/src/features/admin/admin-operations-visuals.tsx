import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  ShieldAlert,
} from "lucide-react";

import type {
  AdminAnomalyReportDto,
  AdminOverview,
  AdminReportsDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function statusToneClass(status: string): string {
  switch (status.toUpperCase()) {
    case "COMPLETED":
    case "DELIVERED":
      return "bg-[var(--green)]";
    case "PAID":
    case "PROCESSING":
      return "bg-[var(--forest)]";
    case "PENDING_PAYMENT":
    case "AWAITING_CONFIRMATION":
      return "bg-[var(--gold)]";
    case "CANCELLED":
    case "FAILED":
    case "REFUNDED":
      return "bg-[var(--danger)]";
    default:
      return "bg-[var(--charcoal)]/60";
  }
}

export function AdminOperationalQueues({ overview }: { overview: AdminOverview }) {
  const queues = [
    {
      label: "Pending Seller Verifications",
      count: overview.pendingSellersCount ?? 0,
      href: "/admin/sellers",
      clearText: "Queue clear",
    },
    {
      label: "Open / Manual Refunds",
      count: (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0),
      href: "/admin/refunds",
      clearText: "No open refunds",
    },
    {
      label: "Stale Unaccepted Shipments",
      count: overview.staleUnacceptedShipmentsCount ?? 0,
      href: "/admin/orders",
      clearText: "All shipments current",
    },
    {
      label: "Unconfirmed Settings",
      count: overview.unconfirmedSettingsCount,
      href: "/admin/settings",
      clearText: "Settings confirmed",
    },
  ];

  return (
    <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Activity className="h-5 w-5 text-[var(--forest)]" aria-hidden="true" />
        <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
          {t("admin.opsQueuesHeading")}
        </h2>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {queues.map((q) => {
          const needsAttention = q.count > 0;
          return (
            <Link
              key={q.href}
              href={q.href}
              className={cn(
                "flex min-h-24 flex-col justify-between rounded-xl border p-4 transition-colors",
                needsAttention
                  ? "border-[var(--clay)]/40 bg-[var(--sand)]/40 hover:border-[var(--forest)]"
                  : "border-[var(--sand-dark)] bg-white hover:bg-[var(--sand)]/30"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--charcoal)]">{q.label}</p>
                {needsAttention ? (
                  <AlertCircle
                    className="h-4 w-4 shrink-0 text-[var(--clay-strong)]"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[var(--green-strong)]"
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <p className="text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                    {q.count}
                  </p>
                  <p
                    className={cn(
                      "text-xs font-medium",
                      needsAttention ? "text-[var(--clay-strong)]" : "text-[var(--green-strong)]"
                    )}
                  >
                    {needsAttention ? "Needs review" : q.clearText}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function AdminAnalyticsCharts({ reports }: { reports: AdminReportsDto }) {
  const statusEntries = Object.entries(reports.ordersByStatus).sort(
    ([, a], [, b]) => b - a
  );
  const totalOrders = Math.max(
    1,
    statusEntries.reduce((sum, [, count]) => sum + count, 0)
  );
  const maxCategoryMinor = Math.max(
    1,
    ...reports.topCategories.map((c) => c.netSalesMinor)
  );

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList
              className="h-5 w-5 text-[var(--forest)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
              {t("admin.orderStatusChartTitle")}
            </h2>
          </div>
          <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)] tabular-nums">
            {statusEntries.reduce((acc, [, n]) => acc + n, 0)} orders
          </span>
        </div>

        {statusEntries.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No order records yet.</p>
        ) : (
          <div className="space-y-3">
            {statusEntries.map(([st, cnt]) => {
              const pct = Math.round((cnt / totalOrders) * 100);
              const barPct = cnt > 0 ? Math.max(4, pct) : 0;
              return (
                <div key={st} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--charcoal)]">{st}</span>
                    <span className="font-bold text-[var(--charcoal)] tabular-nums">
                      {cnt} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--sand)]">
                    <div
                      className={cn("h-full rounded-full", statusToneClass(st))}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-5 w-5 text-[var(--forest)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
              {t("admin.categoryChartTitle")}
            </h2>
          </div>
          <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
            {reports.publishedProductsCount} listings
          </span>
        </div>

        {reports.topCategories.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No delivered sales yet.</p>
        ) : (
          <div className="space-y-3">
            {reports.topCategories.map((cat) => {
              const widthPct =
                cat.netSalesMinor > 0
                  ? Math.max(5, Math.round((cat.netSalesMinor / maxCategoryMinor) * 100))
                  : 0;
              return (
                <div key={cat.categoryId} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--charcoal)]">
                      {cat.categoryName}{" "}
                      <span className="font-normal text-[var(--muted)]">
                        ({cat.deliveredUnits} units)
                      </span>
                    </span>
                    <span className="font-bold text-[var(--charcoal)] tabular-nums">
                      {etb(cat.netSalesMinor)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--sand)]">
                    <div
                      className="h-full rounded-full bg-[var(--forest)]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminAnomaliesSummaryCard({
  anomalies,
}: {
  anomalies: AdminAnomalyReportDto;
}) {
  return (
    <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert
            className="h-5 w-5 text-[var(--forest)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
            {t("admin.anomaliesHeading")}
          </h2>
        </div>
        <Link
          href="/admin/reports"
          className="text-xs font-semibold text-[var(--forest)] hover:underline"
        >
          {t("admin.reportsTitle")} →
        </Link>
      </div>

      {anomalies.items.length === 0 ? (
        <p className="text-sm text-[var(--green-strong)]">{t("admin.anomaliesEmpty")}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {anomalies.items.slice(0, 4).map((item, idx) => (
            <li
              key={`${item.sellerId}-${item.kind}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--gold)]/50 bg-[var(--gold)]/10 px-3 py-2"
            >
              <span className="font-semibold text-[var(--charcoal)]">
                {item.shopName} · <span className="text-xs">{item.kind}</span>
              </span>
              <span className="text-xs text-[var(--charcoal)]/80">{item.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
