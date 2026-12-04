import { AdminReviewsManager } from "@/features/admin/admin-reviews-manager";
import { t } from "@/lib/i18n";

export default function AdminReviewsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--charcoal)]">{t("admin.reviewsTitle")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("admin.reviewsSubtitle")}</p>
      </div>
      <AdminReviewsManager />
    </div>
  );
}
