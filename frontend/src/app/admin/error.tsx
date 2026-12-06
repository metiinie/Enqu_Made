"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="surface-atelier overflow-hidden rounded-2xl border border-[var(--danger)]/35 bg-white shadow-sm"
    >
      <div className="tibeb-rule h-1 w-full" aria-hidden="true" />
      <div className="space-y-4 p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--danger)]/12 text-[var(--danger)]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
              Admin workspace error
            </h2>
            <p className="mt-1 text-sm text-[var(--charcoal)]/80">
              {error.message || "Unable to load admin data."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="button" size="sm" variant="primary" onClick={reset}>
            {t("common.retry")}
          </Button>
          <Link href="/login?next=%2Fadmin" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            {t("nav.signIn")}
          </Link>
        </div>
      </div>
    </div>
  );
}
