import { AdminRefundsManager } from "@/features/admin/admin-refunds-manager";
import { t } from "@/lib/i18n";

export default function AdminRefundsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.refundsTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.refundsSubtitle")}</p>
      </div>
      <AdminRefundsManager />
    </div>
  );
}
