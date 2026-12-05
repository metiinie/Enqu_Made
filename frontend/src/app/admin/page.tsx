import Link from "next/link";
import { AlertTriangle } from "lucide-react";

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

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
        {t("admin.overviewTitle")}
      </h1>

      {!overview.commissionConfigured && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--gold)] bg-[var(--gold)]/20 p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--charcoal)]"
              aria-hidden="true"
            />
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
        <div className="rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)] px-4 py-3 text-sm text-[var(--charcoal)]">
          {t("admin.unconfirmedBanner", { count: overview.unconfirmedSettingsCount })}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            {t("admin.statUsers")}
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">{overview.totalUsers}</p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
            {t("admin.statActiveCategories")}
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">
            {overview.activeCategories}{" "}
            <span className="text-sm font-normal text-[var(--charcoal)]/65">
              / {overview.totalCategories}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {t("admin.statUnconfirmedSettings")}
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">
            {overview.unconfirmedSettingsCount}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Pending Seller Verifications
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">
            {overview.pendingSellersCount ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Open / Manual Refunds
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">
            {(overview.pendingRefundsCount ?? 0) + (overview.pendingManualRefundsCount ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Stale Unaccepted Shipments
          </p>
          <p className="mt-2 text-3xl font-bold text-[var(--charcoal)]">
            {overview.staleUnacceptedShipmentsCount ?? 0}
          </p>
        </div>
      </div>

      <AdminOperationalQueues overview={overview} />

      {reports && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Gross Paid Merchandise
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(reports.grossPaidMerchandiseMinor)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Net Delivered Merchandise
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--green-strong)] tabular-nums">
                {etb(reports.netDeliveredMerchandiseMinor)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Platform Commission Earned
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(reports.platformFeesEarnedMinor)}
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
