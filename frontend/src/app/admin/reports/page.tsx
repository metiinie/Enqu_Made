import { AdminReportsAndPayouts } from "@/features/admin/admin-reports-payouts";
import { t } from "@/lib/i18n";

export default function AdminReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.reportsTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.reportsSubtitle")}</p>
      </div>
      <AdminReportsAndPayouts />
    </div>
  );
}
