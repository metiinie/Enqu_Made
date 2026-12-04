import { t } from "@/lib/i18n";

export default function LeaderboardLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:py-12"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="h-40 animate-pulse rounded-2xl bg-[var(--sand)]" />
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-11 w-28 animate-pulse rounded-lg bg-[var(--sand)]" />
        ))}
      </div>
      <div className="space-y-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-24 animate-pulse rounded-2xl bg-[var(--sand)]" />
        ))}
      </div>
    </div>
  );
}
