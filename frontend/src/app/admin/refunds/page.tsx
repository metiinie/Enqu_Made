import { AdminRefundsManager } from "@/features/admin/admin-refunds-manager";
import { t } from "@/lib/i18n";

export default function AdminRefundsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--charcoal)]">{t("admin.refundsTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("admin.refundsSubtitle")}</p>
      </div>
      <AdminRefundsManager />
    </div>
  );
}
