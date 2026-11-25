import Link from "next/link";
import { ShieldCheck, Sparkles, Star } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const defaultCategories = [
  { slug: "clothing-and-textiles", labelKey: "category.textiles" as const },
  { slug: "baskets", labelKey: "category.baskets" as const },
  { slug: "pottery", labelKey: "category.pottery" as const },
  { slug: "jewellery", labelKey: "category.jewellery" as const },
  { slug: "leather-goods", labelKey: "category.leather" as const },
  { slug: "paintings", labelKey: "category.paintings" as const },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      {/* Hero */}
      <section className="rounded-2xl bg-[var(--sand)] p-6 sm:p-10 lg:p-14">
        <p className="inline-flex items-center gap-2 rounded-full bg-[var(--gold)] px-3 py-1 text-xs font-semibold text-[var(--charcoal)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t("home.heroEyebrow")}
        </p>

        <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-[var(--charcoal)] sm:text-4xl lg:text-5xl">
          {t("home.heroTitle")}
        </h1>

        <p className="mt-4 max-w-2xl text-base text-[var(--charcoal)]/85 sm:text-lg">
          {t("home.heroSubtitle")}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("home.exploreShop")}
          </Link>
          <Link href="/become-a-seller" className={cn(buttonVariants({ variant: "secondary" }))}>
            {t("nav.becomeSeller")}
          </Link>
          <Link href="/how-rankings-work" className={cn(buttonVariants({ variant: "ghost" }))}>
            {t("home.howRankingsWork")}
          </Link>
        </div>
      </section>

      {/* Categories */}
      <section aria-labelledby="categories-heading" className="mt-12">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="categories-heading" className="text-2xl font-bold text-[var(--charcoal)]">
              {t("home.categoriesTitle")}
            </h2>
            <p className="text-sm text-[var(--charcoal)]/75">{t("home.categoriesNote")}</p>
          </div>
        </div>

        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {defaultCategories.map((cat) => (
            <li key={cat.slug}>
              <Link
                href={`/shop?category=${cat.slug}`}
                className="flex min-h-24 items-end rounded-xl border border-[var(--sand-dark)] bg-white p-4 text-sm font-semibold text-[var(--charcoal)] transition-colors hover:border-[var(--clay)] hover:bg-[var(--sand)]/50"
              >
                {t(cat.labelKey)}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Trust pillars */}
      <section aria-labelledby="trust-heading" className="mt-14">
        <h2 id="trust-heading" className="text-2xl font-bold text-[var(--charcoal)]">
          {t("home.trustTitle")}
        </h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <article className="rounded-xl border border-[var(--sand-dark)] bg-white p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--green)] text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-semibold text-[var(--charcoal)]">
              {t("home.trustVerifiedTitle")}
            </h3>
            <p className="mt-2 text-sm text-[var(--charcoal)]/80">{t("home.trustVerifiedBody")}</p>
          </article>

          <article className="rounded-xl border border-[var(--sand-dark)] bg-white p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--gold)] text-[var(--charcoal)]">
              <Star className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-semibold text-[var(--charcoal)]">
              {t("home.trustReviewsTitle")}
            </h3>
            <p className="mt-2 text-sm text-[var(--charcoal)]/80">{t("home.trustReviewsBody")}</p>
          </article>

          <article className="rounded-xl border border-[var(--sand-dark)] bg-white p-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--clay)] text-white">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-semibold text-[var(--charcoal)]">
              {t("home.trustTransparentTitle")}
            </h3>
            <p className="mt-2 text-sm text-[var(--charcoal)]/80">
              {t("home.trustTransparentBody")}
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
