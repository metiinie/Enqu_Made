import { t } from "@/lib/i18n";

export default function AccountLoading() {
  return (
    <div
      className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:py-12"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="h-9 w-48 animate-pulse rounded-xl bg-[var(--sand)]" />
      <div className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]" />
    </div>
  );
}
