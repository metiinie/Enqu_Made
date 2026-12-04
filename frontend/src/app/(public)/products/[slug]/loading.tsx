import { t } from "@/lib/i18n";

export default function ProductDetailLoading() {
  return (
    <div
      className="mx-auto max-w-6xl px-4 py-8 sm:py-12"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="aspect-[4/5] w-full animate-pulse rounded-2xl bg-[var(--sand)]" />
        <div className="space-y-4">
          <div className="h-4 w-28 animate-pulse rounded bg-[var(--sand)]" />
          <div className="h-9 w-3/4 animate-pulse rounded-xl bg-[var(--sand)]" />
          <div className="h-8 w-36 animate-pulse rounded-xl bg-[var(--sand)]" />
          <div className="h-28 w-full animate-pulse rounded-xl bg-[var(--sand)]" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--sand)]" />
        </div>
      </div>
    </div>
  );
}
