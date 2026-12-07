import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:py-24">
      <div className="rounded-3xl border border-[var(--sand-dark)] bg-white p-8 text-center shadow-sm sm:p-12 space-y-5">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("notFound.eyebrow")}
        </p>
        <h1 className="font-display text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {t("notFound.title")}
        </h1>
        <p className="mx-auto max-w-md text-sm text-[var(--muted)] sm:text-base">
          {t("notFound.body")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link href="/" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("notFound.homeCta")}
          </Link>
          <Link href="/shop" className={cn(buttonVariants({ variant: "secondary" }))}>
            {t("notFound.shopCta")}
          </Link>
        </div>
      </div>
    </div>
  );
}
