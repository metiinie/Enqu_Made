"use client";

import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18sn";
import { t } from "@/lib/i18n";
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4" role="alert">
      <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
        We couldn&apos;t load this page right now
      </h1>
      <p className="text-sm text-[var(--charcoal)]/75">
        {error.message || "Please check your connection and try again."}
      </p>
      <div>
        <Button type="button" onClick={reset}>
          {t("common.retry")}
        </Button>
      </div>
    </div>
  );
}
