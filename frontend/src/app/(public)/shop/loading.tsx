import { t } from "@/lib/i18n";

export default function ShopLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:py-10"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="space-y-2">
        <div className="h-9 w-64 animate-pulse rounded-xl bg-[var(--sand)]" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-[var(--sand)]" />
      </div>
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-11 w-28 animate-pulse rounded-full bg-[var(--sand)]" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="h-80 animate-pulse rounded-2xl bg-[var(--sand)]" />
        ))}
      </div>
    </div>
  );
}
