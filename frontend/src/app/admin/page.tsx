import Link from "next/link";
import { AlertTriangle, ArrowRight, BarChart3, Store, Wallet } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  AdminAnalyticsCharts,
  AdminAnomaliesSummaryCard,
  AdminFinancialLedgerWindow,
  AdminManagementHub,
  AdminOperationalQueues,
} from "@/features/admin/admin-operations-visuals";
import type {
  AdminAnomalyReportDto,
  AdminOverview,
  AdminProductListDto,
  AdminReportsDto,
  AdminSellerListDto,
  RefundDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AdminOverviewPage() {
  const [overview, reports, anomalies, pendingSellers, pendingProducts, requestedRefunds, manualRefunds] =
    await Promise.all([
      serverApiFetch<AdminOverview>("/api/v1/admin/overview"),
      serverApiFetch<AdminReportsDto>("/api/v1/admin/reports").catch(() => null),
      serverApiFetch<AdminAnomalyReportDto>("/api/v1/admin/reports/anomalies").catch(() => null),
      serverApiFetch<AdminSellerListDto>("/api/v1/admin/sellers?status=PENDING&limit=4").catch(
        () => null
      ),
      serverApiFetch<AdminProductListDto>(
        "/api/v1/admin/products?status=PENDING_REVIEW&limit=4"
      ).catch(() => null),
      serverApiFetch<RefundDto[]>("/api/v1/admin/refunds?status=REQUESTED").catch(() => []),
      serverApiFetch<RefundDto[]>("/api/v1/admin/refunds?status=PENDING_MANUAL").catch(() => []),
    ]);

  const openRefunds = [...requestedRefunds, ...manualRefunds];

  return (
    <div className="space-y-8">
      {/* Executive Command Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.overviewTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Live marketplace financial ledger, order lifecycle analytics, and operational management.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/payouts"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <Wallet className="mr-1.5 h-4 w-4" aria-hidden="true" />
            {t("admin.navPayouts")}
          </Link>
          <Link
            href="/admin/reports"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <BarChart3 className="mr-1.5 h-4 w-4" aria-hidden="true" />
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

      {/* Mandatory [CONFIRM] & Commission Warnings */}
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
            <span>{t("admin.openSettingsLink")}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Actionable Queues First (what needs attention today) */}
      <AdminOperationalQueues
        overview={overview}
        pendingSellers={pendingSellers?.items ?? []}
        pendingProducts={pendingProducts?.items ?? []}
        pendingProductsTotal={pendingProducts?.total ?? 0}
        openRefunds={openRefunds}
      />

      {/* Ruled-Bento Financial Ledger Window */}
      <AdminFinancialLedgerWindow overview={overview} reports={reports} />

      {/* Orders by Lifecycle Status Chart & Category Share Chart */}
      {reports && <AdminAnalyticsCharts reports={reports} />}

      {/* StageShow Ruled-Bento Management Console (All 12 Admin UIs) */}
      <AdminManagementHub overview={overview} reports={reports} />

      {/* Integrity & Anomaly Monitor */}
      {anomalies && <AdminAnomaliesSummaryCard anomalies={anomalies} />}
    </div>
  );
}
