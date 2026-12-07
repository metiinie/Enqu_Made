import Link from "next/link";
import { BarChart3 } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { AdminReportsAndPayouts } from "@/features/admin/admin-reports-payouts";
import { t } from "@/lib/i18n";

export default function AdminPayoutsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.payoutsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.payoutsSubtitle")}</p>
        </div>

        <Link
          href="/admin/reports"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          <BarChart3 className="mr-1.5 h-4 w-4" aria-hidden="true" />
          <span>{t("admin.navReports")}</span>
        </Link>
      </div>

      <AdminReportsAndPayouts mode="payouts" />
    </div>
  );
}
