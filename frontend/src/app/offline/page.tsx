import Link from "next/link";
import { WifiOff } from "lucide-react";

import { OfflineRetryButton } from "@/components/pwa/offline-retry-button";
import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function OfflinePage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
      <span className="surface-atelier inline-flex h-16 w-16 items-center justify-center rounded-full border border-[var(--sand-dark)] text-[var(--clay-strong)]">
        <WifiOff className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="font-display mt-5 text-3xl font-semibold text-[var(--charcoal)]">
        {t("pwa.offlineTitle")}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{t("pwa.offlineBody")}</p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <OfflineRetryButton />
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "secondary" }), "rounded-full px-5")}
        >
          {t("pwa.offlineBrowseCached")}
        </Link>
      </div>
    </div>
  );
}
