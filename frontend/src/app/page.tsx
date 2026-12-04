import Link from "next/link";
import {
  Briefcase,
  Flame,
  Gem,
  Palette,
  ShieldCheck,
  Shirt,
  ShoppingBasket,
  Sparkles,
  Star,
} from "lucide-react";

import { HeroMarketplaceStage } from "@/components/stageshow/HeroMarketplaceStage";
import { buttonVariants } from "@/components/ui/button";
import { ArtisanCard } from "@/features/artisans/artisan-card";
import { ProductCard } from "@/features/catalogue/product-card";
import type { HomepageFeedDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const revalidate = 20;

const fallbackCategories = [
  { slug: "clothing-and-textiles", name: "Clothing & Textiles" },
  { slug: "baskets", name: "Baskets" },
  { slug: "pottery", name: "Pottery" },
  { slug: "jewellery", name: "Jewellery" },
  { slug: "leather-goods", name: "Leather Goods" },
  { slug: "paintings", name: "Paintings" },
];

function CategoryIcon({ slug }: { slug: string }) {
  const iconClass = "h-5 w-5 text-[var(--clay-strong)]";
  switch (slug) {
    case "clothing-and-textiles":
      return <Shirt className={iconClass} aria-hidden="true" />;
    case "baskets":
      return <ShoppingBasket className={iconClass} aria-hidden="true" />;
    case "pottery":
      return <Flame className={iconClass} aria-hidden="true" />;
    case "jewellery":
      return <Gem className={iconClass} aria-hidden="true" />;
    case "leather-goods":
      return <Briefcase className={iconClass} aria-hidden="true" />;
    case "paintings":
      return <Palette className={iconClass} aria-hidden="true" />;
    default:
      return <Sparkles className={iconClass} aria-hidden="true" />;
  }
}

export default async function HomePage() {
  let feed: HomepageFeedDto | null = null;

  try {
    feed = await publicApiFetch<HomepageFeedDto>("/api/v1/homepage", 20);
  } catch {
    feed = null;
  }

  const categoryItems =
    feed && feed.categories.length > 0
      ? feed.categories.map((c) => ({ slug: c.slug, name: c.name }))
      : fallbackCategories;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-14">
      {/* Hero */}
      <section className="rounded-2xl bg-[var(--sand)] p-5 sm:p-10 lg:p-12">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-full bg-[var(--gold)] px-3 py-1 text-xs font-semibold text-[var(--charcoal)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t("home.heroEyebrow")}
            </p>

            <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--charcoal)] sm:text-4xl lg:text-5xl">
              {t("home.heroTitle")}
            </h1>

            <p className="mt-4 max-w-xl text-base text-[var(--charcoal)]/85 sm:text-lg">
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
          </div>

          <div className="min-w-0 lg:col-span-6">
            <HeroMarketplaceStage />
          </div>
        </div>
      </section>

      {/* Admin-curated promotional banners */}
      {feed && feed.banners.length > 0 && (
        <section aria-label="Featured announcements" className="grid gap-4 md:grid-cols-2">
          {feed.banners.map((banner) => (
            <div
              key={banner.id}
              className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6"
            >
              {banner.payload.title && (
                <h2 className="text-xl font-bold text-[var(--charcoal)]">{banner.payload.title}</h2>
              )}
              {banner.payload.subtitle && (
                <p className="mt-1 text-sm text-[var(--charcoal)]/80">{banner.payload.subtitle}</p>
              )}
              {banner.payload.ctaHref && banner.payload.ctaLabel && (
                <Link
                  href={banner.payload.ctaHref}
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-4")}
                >
                  {banner.payload.ctaLabel}
                </Link>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 1-tap Category shortcuts */}
      <section aria-labelledby="categories-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="categories-heading" className="text-2xl font-bold text-[var(--charcoal)]">
              {t("home.categoriesTitle")}
            </h2>
            <p className="text-sm text-[var(--charcoal)]/75">{t("home.categoriesNote")}</p>
          </div>
          <Link href="/shop" className="text-sm font-semibold text-[var(--clay-strong)] hover:underline">
            {t("home.viewAllShop")}
          </Link>
        </div>

        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categoryItems.map((cat) => (
            <li key={cat.slug}>
              <Link
                href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                className="flex min-h-24 flex-col justify-between rounded-xl border border-[var(--sand-dark)] bg-white p-4 text-sm font-semibold text-[var(--charcoal)] transition-colors hover:border-[var(--clay-strong)] hover:bg-[var(--sand)]/50"
              >
                <CategoryIcon slug={cat.slug} />
                <span>{cat.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Featured products */}
      {feed && feed.featuredProducts.length > 0 && (
        <section aria-labelledby="featured-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="featured-heading" className="text-2xl font-bold text-[var(--charcoal)]">
              {t("home.featuredTitle")}
            </h2>
            <Link href="/shop" className="text-sm font-semibold text-[var(--clay-strong)] hover:underline">
              {t("home.viewAllShop")}
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {feed.featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* New Arrivals */}
      {feed && feed.newArrivals.length > 0 && (
        <section aria-labelledby="arrivals-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="arrivals-heading" className="text-2xl font-bold text-[var(--charcoal)]">
              {t("home.newArrivalsTitle")}
            </h2>
            <Link
              href="/shop?sort=newest"
              className="text-sm font-semibold text-[var(--clay-strong)] hover:underline"
            >
              {t("home.viewAllShop")}
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {feed.newArrivals.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Best-selling Artisans Leaderboard Spotlight (Sales Rank separate from Star Rating) */}
      {feed && feed.bestSellingArtisans && feed.bestSellingArtisans.length > 0 && (
        <section aria-labelledby="best-artisans-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="best-artisans-heading" className="text-2xl font-bold text-[var(--charcoal)]">
                {t("leaderboard.title")}
              </h2>
              <p className="text-sm text-[var(--charcoal)]/75">{t("leaderboard.subtitle")}</p>
            </div>
            <div className="flex items-center gap-4 text-sm font-semibold">
              <Link href="/how-rankings-work" className="text-[var(--charcoal)]/75 hover:underline">
                {t("footer.howRankingsWork")}
              </Link>
              <Link href="/leaderboard" className="text-[var(--clay-strong)] hover:underline">
                Full leaderboard
              </Link>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {feed.bestSellingArtisans.map((entry) => (
              <article
                key={entry.sellerId}
                className="flex flex-col justify-between rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gold)] text-xs font-bold text-[var(--charcoal)]">
                      #{entry.rank}
                    </span>
                    <span className="text-xs text-[var(--charcoal)]/70">{entry.city}</span>
                  </div>
                  <Link
                    href={`/artisans/${entry.slug}`}
                    className="block text-lg font-bold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                  >
                    {entry.shopName}
                  </Link>
                </div>

                <dl className="space-y-1.5 rounded-xl bg-[var(--offwhite)] p-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--charcoal)]/70">Net Sales:</dt>
                    <dd className="font-bold text-[var(--charcoal)]">{entry.salesBandLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-[var(--sand)] pt-1.5">
                    <dt className="text-[var(--charcoal)]/70">Buyer Rating:</dt>
                    <dd className="font-semibold text-[var(--charcoal)]">
                      {entry.ratingAvg !== null
                        ? `${entry.ratingAvg.toFixed(1)}★ (${entry.ratingCount})`
                        : t("card.notEnoughReviews")}
                    </dd>
                  </div>
                </dl>

                <Link
                  href={`/artisans/${entry.slug}`}
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "w-full")}
                >
                  {t("card.viewShop")}
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* New Artisans (unranked, welcoming showcase per BUSINESS_RULES section 8) */}
      {feed && feed.newArtisans.length > 0 && (
        <section aria-labelledby="new-artisans-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="new-artisans-heading" className="text-2xl font-bold text-[var(--charcoal)]">
                {t("home.newArtisansTitle")}
              </h2>
              <p className="text-sm text-[var(--charcoal)]/75">{t("home.newArtisansSubtitle")}</p>
            </div>
            <Link
              href="/artisans"
              className="text-sm font-semibold text-[var(--clay-strong)] hover:underline"
            >
              {t("home.viewAllArtisans")}
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {feed.newArtisans.map((artisan) => (
              <ArtisanCard key={artisan.id} artisan={artisan} variant="new-artisan" />
            ))}
          </div>
        </section>
      )}

      {/* Trust pillars */}
      <section aria-labelledby="trust-heading">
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
