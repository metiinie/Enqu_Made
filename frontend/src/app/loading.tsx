import { t } from "@/lib/i18n";

export default function GlobalLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-6 px-4 py-10"
      aria-busy="true"
      aria-label={t("common.loading")}
    >
      <div className="h-10 w-64 animate-pulse rounded-xl bg-[var(--sand)]" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" />
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" />
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" />
      </div>
    </div>
  );
}
