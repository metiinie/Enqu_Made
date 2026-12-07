import Link from "next/link";
import { Wallet } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { AdminReportsAndPayouts } from "@/features/admin/admin-reports-payouts";
import { t } from "@/lib/i18n";

export default function AdminReportsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.reportsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.reportsSubtitle")}</p>
        </div>

        <Link
          href="/admin/payouts"
          className={buttonVariants({ variant: "primary", size: "sm" })}
        >
          <Wallet className="mr-1.5 h-4 w-4" aria-hidden="true" />
          <span>{t("admin.navPayouts")}</span>
        </Link>
      </div>
      <AdminReportsAndPayouts mode="reports" />
    </div>
  );
}
