import { AdminReportsAndPayouts } from "@/features/admin/admin-reports-payouts";
import { t } from "@/lib/i18n";

export default function AdminReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--charcoal)]">{t("admin.reportsTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("admin.reportsSubtitle")}</p>
      </div>
      <AdminReportsAndPayouts />
    </div>
  );
}
