import { t } from "@/lib/i18n";

export default function ArtisansLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:py-12"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="space-y-2">
        <div className="h-9 w-56 animate-pulse rounded-xl bg-[var(--sand)]" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded-lg bg-[var(--sand)]" />
      </div>
      <div className="h-20 animate-pulse rounded-2xl bg-[var(--sand)]" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]" />
        ))}
      </div>
    </div>
  );
}
