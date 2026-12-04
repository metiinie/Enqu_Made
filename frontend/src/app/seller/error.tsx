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
      className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 space-y-3"
    >
      <h2 className="text-lg font-bold text-[var(--danger)]">Artisan Studio error</h2>
      <p className="text-sm text-[var(--charcoal)]/80">
        {error.message || "Unable to load studio data."}
      </p>
      <Button type="button" size="sm" variant="secondary" onClick={reset}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
