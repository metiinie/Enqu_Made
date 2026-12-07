import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface ServerLoadErrorProps {
  title?: string;
  message: string;
  actionHref?: string;
  actionLabel?: string;
  surface?: "public" | "seller";
}

export function ServerLoadError({
  title,
  message,
  actionHref,
  actionLabel,
  surface = "public",
}: ServerLoadErrorProps) {
  const isSeller = surface === "seller";
  return (
    <div
      className={cn(
        isSeller ? "" : "mx-auto max-w-4xl px-4 py-10 sm:py-16"
      )}
    >
      <div
        role="alert"
        className={cn(
          "space-y-3 rounded-2xl border border-[var(--danger)]/30 p-6",
          isSeller ? "bg-[var(--seller-surface)]" : "bg-[var(--danger)]/10"
        )}
      >
        <h1
          className={cn(
            "text-lg font-bold text-[var(--danger)]",
            !isSeller && "font-display text-xl"
          )}
        >
          {title ?? (isSeller ? t("seller.errorTitle") : t("common.errorPrefix"))}
        </h1>
        <p
          className={cn(
            "text-sm",
            isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--charcoal)]"
          )}
        >
          {message}
        </p>
        {actionHref && actionLabel && (
          <Link
            href={actionHref}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            {actionLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
