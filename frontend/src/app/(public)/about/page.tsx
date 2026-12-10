import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import type { ContentPageDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: `About — ${t("brand.name")}`,
};

export default async function AboutPage() {
  let remote: ContentPageDto | null = null;
  try {
    remote = await publicApiFetch<ContentPageDto>("/api/v1/content/about", 60);
  } catch {
    remote = null;
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14 space-y-6">
      {remote?.isDraft && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-[var(--gold)] bg-[var(--gold)]/25 p-4 text-sm font-semibold text-[var(--charcoal)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t("policy.draftBanner")}</span>
        </div>
      )}

      <header className="surface-atelier rounded-3xl border border-[var(--sand-dark)]/80 p-6 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("brand.name")}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {remote?.title ?? "About ENQU MADE"}
        </h1>
      </header>

      <div className="rounded-3xl border border-[var(--sand-dark)]/85 bg-white p-6 sm:p-8 space-y-4">
        {remote ? (
          <div className="whitespace-pre-line text-base leading-relaxed text-[var(--charcoal)]/90">
            {remote.bodyMarkdown}
          </div>
        ) : (
          <>
            <p className="text-base leading-relaxed text-[var(--charcoal)]/90">
              ENQU MADE connects Ethiopian handmade artisans directly with customers who value
              authentic craftsmanship. Every shop is reviewed before publishing, every order is
              priced transparently in Ethiopian Birr (ETB), and customer reviews come strictly from
              verified delivered orders.
            </p>
            <p className="text-base leading-relaxed text-[var(--charcoal)]/90">
              Our Best-selling Artisans leaderboard celebrates real, delivered net sales while
              keeping sales volume and customer star ratings clearly separate so buyers and makers
              can trust what they see.
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
          {t("home.exploreShop")}
        </Link>
        <Link href="/become-a-seller" className={cn(buttonVariants({ variant: "secondary" }))}>
          {t("nav.becomeSeller")}
        </Link>
      </div>
    </div>
  );
}
