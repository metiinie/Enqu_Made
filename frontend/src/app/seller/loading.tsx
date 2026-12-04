import { t } from "@/lib/i18n";

export default function SellerLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={t("common.loading")}>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-[var(--sand)]" />
      <div className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
      <div className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
    </div>
  );
}
