import { AdminOrdersManager } from "@/features/admin/admin-orders-manager";
import { t } from "@/lib/i18n";

export default function AdminOrdersPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--charcoal)]">{t("admin.ordersTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("admin.ordersSubtitle")}</p>
      </div>
      <AdminOrdersManager />
    </div>
  );
}
