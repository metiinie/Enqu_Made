import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  RotateCcw,
  SlidersHorizontal,
  Store,
  Tags,
  Users,
  Wallet,
} from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  AdminAnalyticsCharts,
  AdminAnomaliesSummaryCard,
  AdminOperationalQueues,
} from "@/features/admin/admin-operations-visuals";
import type {
  AdminAnomalyReportDto,
  AdminOverview,
  AdminReportsDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AdminOverviewPage() {
  const [overview, reports, anomalies] = await Promise.all([
    serverApiFetch<AdminOverview>("/api/v1/admin/overview"),
    serverApiFetch<AdminReportsDto>("/api/v1/admin/reports").catch(() => null),
    serverApiFetch<AdminAnomalyReportDto>("/api/v1/admin/reports/anomalies").catch(() => null),
  ]);

  const kpiCards = [
    {
      label: t("admin.statUsers"),
      value: overview.totalUsers,
      sub: "Manage accounts & roles",
      href: "/admin/users",
      icon: Users,
      tone: "forest" as const,
    },
    {
      label: t("admin.statActiveCategories"),
      value: `${overview.activeCategories}`,
      suffix: `/ ${overview.totalCategories}`,
      sub: "Craft catalogue taxonomy",
      href: "/admin/categories",
      icon: Tags,
      tone: "forest" as const,
    },
    {
      label: t("admin.statUnconfirmedSettings"),
      value: overview.unconfirmedSettingsCount,
      sub: "Rules awaiting owner confirmation",
      href: "/admin/settings",
      icon: SlidersHorizontal,
      tone: overview.unconfirmedSettingsCount > 0 ? ("gold" as const) : ("forest" as const),
    },
    {
      label: "Pending Seller Verifications",
      value: overview.pendingSellersCount ?? 0,
      sub: "Artisan applications in queue",
      href: "/admin/sellers",
      icon: Store,
      tone: (overview.pendingSellersCount ?? 0) > 0 ? ("gold" as const) : ("forest" as const),
    },
    {
      label: "Open / Manual Refunds",
      value: (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0),
      sub: "Dispute & manual settlement queue",
      href: "/admin/refunds",
      icon: RotateCcw,
      tone:
        (overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0) > 0
          ? ("gold" as const)
          : ("forest" as const),
    },
    {
      label: "Stale Unaccepted Shipments",
      value: overview.staleUnacceptedShipmentsCount ?? 0,
      sub: "Paid orders exceeding acceptance SLA",
      href: "/admin/orders",
      icon: Clock,
      tone:
        (overview.staleUnacceptedShipmentsCount ?? 0) > 0 ? ("gold" as const) : ("forest" as const),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.overviewTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Live marketplace health, verification queues, financial totals, and integrity checks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/reports"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <Wallet className="mr-1.5 h-4 w-4" aria-hidden="true" />
            {t("admin.navReports")}
          </Link>
          <Link
            href="/admin/sellers"
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            <Store className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Review sellers
          </Link>
        </div>
      </div>

      {!overview.commissionConfigured && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--gold)] bg-[var(--gold)]/15 p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gold)]/30 text-[var(--charcoal)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-bold text-[var(--charcoal)]">
                {t("admin.commissionWarningTitle")}
              </p>
              <p className="mt-1 text-sm text-[var(--charcoal)]/85">
                {t("admin.commissionWarningBody")}
              </p>
            </div>
          </div>
          <Link
            href="/admin/settings"
            className={cn(buttonVariants({ variant: "primary", size: "sm" }), "shrink-0")}
          >
            {t("admin.configureSettingsCta")}
          </Link>
        </div>
      )}

      {overview.unconfirmedSettingsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sand-dark)] bg-[var(--sand)]/70 px-5 py-3.5 text-sm text-[var(--charcoal)]">
          <span>{t("admin.unconfirmedBanner", { count: overview.unconfirmedSettingsCount })}</span>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1 font-semibold text-[var(--forest)] hover:underline"
          >
            <span>Open settings</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="group surface-atelier rounded-2xl border border-[var(--sand-dark)] p-5 transition-colors hover:border-[var(--forest)]/40"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {card.label}
                </p>
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors",
                    card.tone === "gold"
                      ? "bg-[var(--gold)]/20 text-[var(--charcoal)]"
                      : "bg-[var(--forest)]/10 text-[var(--forest)]"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-[var(--forest)] tabular-nums">
                {card.value}{" "}
                {card.suffix ? (
                  <span className="font-sans text-sm font-normal text-[var(--muted)]">
                    {card.suffix}
                  </span>
                ) : null}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-[var(--muted)]">
                <span>{card.sub}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
            </Link>
          );
        })}
      </div>

      <AdminOperationalQueues overview={overview} />

      {reports && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Gross Paid Merchandise
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(reports.grossPaidMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Delivery fees: {etb(reports.deliveryFeesCollectedMinor)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Net Delivered Merchandise
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
                {etb(reports.netDeliveredMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Refunds processed: {etb(reports.processedRefundsMinor)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--sand-dark)] bg-[var(--forest-deep)] p-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
                Platform Commission Earned
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums">
                {etb(reports.platformFeesEarnedMinor)}
              </p>
              <p className="mt-1 text-xs text-white/75">
                Payouts settled: {etb(reports.payoutsPaidMinor)}
              </p>
            </div>
          </div>

          <AdminAnalyticsCharts reports={reports} />
        </div>
      )}

      {anomalies && <AdminAnomaliesSummaryCard anomalies={anomalies} />}
    </div>
  );
}
