"use client";

import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

export default function SellerError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--seller-surface)] p-6"
    >
      <h2 className="text-lg font-bold text-[var(--danger)]">Artisan Studio error</h2>
      <p className="text-sm text-[var(--seller-muted-text)]">
        {error.message || "Unable to load studio data."}
      </p>
      <Button
        type="button"
        size="sm"
        variant="primary"
        onClick={reset}
        className="bg-[var(--seller-ink)] text-white hover:opacity-90"
      >
        {t("common.retry")}
      </Button>
    </div>
  );
}
