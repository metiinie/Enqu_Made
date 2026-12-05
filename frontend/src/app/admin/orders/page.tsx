import { AdminOrdersManager } from "@/features/admin/admin-orders-manager";
import { t } from "@/lib/i18n";

export default function AdminOrdersPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.ordersTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.ordersSubtitle")}</p>
      </div>
      <AdminOrdersManager />
    </div>
  );
}
