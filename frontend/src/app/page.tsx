import Link from "next/link";
import {
  ArrowUpRight,
  Briefcase,
  Flame,
  Gem,
  MapPin,
  Palette,
  Shirt,
  ShoppingBasket,
  Star,
} from "lucide-react";

import { CraftTrustBento } from "@/components/stageshow/CraftTrustBento";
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
  const iconClass = "h-4 w-4 text-[var(--forest)]";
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
    default:
      return <Palette className={iconClass} aria-hidden="true" />;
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

  const featuredProducts = feed?.featuredProducts ?? [];
  const featuredIds = new Set(featuredProducts.map((item) => item.id));
  const distinctNewArrivals = (feed?.newArrivals ?? []).filter(
    (item) => !featuredIds.has(item.id)
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:py-8 space-y-12 sm:space-y-16">
      {/* Editorial Craft Photography Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--sand-dark)]/85 bg-[var(--sand)]">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="relative z-10 flex flex-col justify-center p-6 sm:p-10 lg:col-span-6 lg:py-14 lg:pr-6 lg:pl-12">
            <p className="inline-flex w-fit items-center gap-2 rounded-full bg-white/85 px-3.5 py-1 text-xs font-bold tracking-wide text-[var(--forest)] ring-1 ring-[var(--sand-dark)]">
              {t("home.heroEyebrow")}
            </p>

            <h1 className="font-display mt-4 text-3xl font-semibold leading-[1.1] text-[var(--forest)] sm:text-4xl lg:text-[3rem]">
              {t("home.heroTitle")}
            </h1>

            <p className="mt-4 max-w-lg text-sm leading-relaxed text-[var(--charcoal)]/85 sm:text-base">
              {t("home.heroSubtitle")}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className={cn(
                  buttonVariants({ variant: "forest" }),
                  "rounded-full px-7 shadow-xs"
                )}
              >
                {t("home.heroShopCta")}
              </Link>
              <Link
                href="/become-a-seller"
                className={cn(
                  buttonVariants({ variant: "secondary" }),
                  "rounded-full bg-white/85 px-5"
                )}
              >
                {t("nav.becomeSeller")}
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--charcoal)]/10 pt-4 text-xs font-semibold text-[var(--muted)]">
              <Link
                href="/how-rankings-work"
                className="inline-flex min-h-11 items-center gap-1 text-[var(--clay-strong)] hover:underline"
              >
                <span>{t("home.howRankingsWork")}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/artisans"
                className="inline-flex min-h-11 items-center gap-1 hover:text-[var(--forest)] hover:underline"
              >
                <span>{t("home.viewAllArtisans")}</span>
              </Link>
            </div>
          </div>

          <div className="relative min-h-60 sm:min-h-80 lg:col-span-6 lg:min-h-[420px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-crafts.jpg"
              alt={t("home.heroPhotoAlt")}
              className="h-full w-full object-cover object-center lg:object-right"
            />
            {/* Soft blend along desktop left edge so editorial column flows seamlessly */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 hidden w-24 bg-gradient-to-r from-[var(--sand)] to-transparent lg:block"
            />
            <span className="absolute right-3 bottom-3 rounded-full bg-[var(--offwhite)]/92 px-3 py-1 text-[11px] font-semibold text-[var(--charcoal)] shadow-xs backdrop-blur-sm">
              {t("home.heroPhotoCaption")}
            </span>
          </div>
        </div>
      </section>

      {/* Compact Browse by Category Strip */}
      <section aria-labelledby="categories-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="categories-heading"
            className="font-display text-xl font-semibold text-[var(--charcoal)] sm:text-2xl"
          >
            {t("home.browseCategories")}
          </h2>
          <Link
            href="/shop"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--clay-strong)] hover:underline"
          >
            <span>{t("home.viewAllShop")}</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <ul className="no-scrollbar -mx-4 mt-3 flex flex-nowrap gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
          {categoryItems.map((cat) => (
            <li key={cat.slug} className="shrink-0">
              <Link
                href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                className="group inline-flex min-h-12 w-full items-center gap-2.5 rounded-full border border-[var(--sand-dark)]/85 bg-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--charcoal)] transition-all hover:border-[var(--forest)] hover:bg-[var(--sand)]/50 sm:justify-start sm:rounded-2xl sm:px-4 sm:py-2.5 sm:text-sm"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--sand)] transition-colors group-hover:bg-white">
                  <CategoryIcon slug={cat.slug} />
                </span>
                <span className="truncate">{cat.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Admin-curated promotional announcements */}
      {feed && feed.banners.length > 0 && (
        <section aria-label="Featured announcements" className="grid gap-4 md:grid-cols-2">
          {feed.banners.map((banner) => (
            <div
              key={banner.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--sand-dark)] bg-white p-6"
            >
              <div>
                {banner.payload.title && (
                  <h2 className="font-display text-xl font-semibold text-[var(--charcoal)]">
                    {banner.payload.title}
                  </h2>
                )}
                {banner.payload.subtitle && (
                  <p className="mt-1.5 text-sm text-[var(--muted)]">{banner.payload.subtitle}</p>
                )}
              </div>
              {banner.payload.ctaHref && banner.payload.ctaLabel && (
                <div className="mt-4">
                  <Link
                    href={banner.payload.ctaHref}
                    className={cn(
                      buttonVariants({ variant: "secondary", size: "sm" }),
                      "rounded-full"
                    )}
                  >
                    {banner.payload.ctaLabel}
                  </Link>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Featured Handmade Pieces (2 columns on 360px mobile per docs/DESIGN.md §3) */}
      {featuredProducts.length > 0 && (
        <section aria-labelledby="featured-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
                {t("home.curatedEyebrow")}
              </p>
              <h2
                id="featured-heading"
                className="font-display mt-1 text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
              >
                {t("home.featuredTitle")}
              </h2>
            </div>
            <Link
              href="/shop"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--clay-strong)] hover:underline"
            >
              <span>{t("home.viewAllShop")}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {featuredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Distinct New Arrivals */}
      {distinctNewArrivals.length > 0 && (
        <section aria-labelledby="arrivals-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2
              id="arrivals-heading"
              className="font-display text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
            >
              {t("home.newArrivalsTitle")}
            </h2>
            <Link
              href="/shop?sort=newest"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--clay-strong)] hover:underline"
            >
              <span>{t("home.viewAllShop")}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {distinctNewArrivals.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Best-selling Artisans Leaderboard Ledger */}
      {feed && feed.bestSellingArtisans && feed.bestSellingArtisans.length > 0 && (
        <section
          aria-labelledby="best-artisans-heading"
          className="rounded-3xl border border-[var(--sand-dark)]/85 bg-[var(--sand)]/55 p-5 sm:p-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
                {t("home.leaderboardEyebrow")}
              </p>
              <h2
                id="best-artisans-heading"
                className="font-display mt-1 text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
              >
                {t("leaderboard.title")}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
                {t("leaderboard.subtitle")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              <Link
                href="/how-rankings-work"
                className="inline-flex min-h-11 items-center text-[var(--muted)] hover:text-[var(--charcoal)] hover:underline"
              >
                {t("footer.howRankingsWork")}
              </Link>
              <Link
                href="/leaderboard"
                className="inline-flex min-h-11 items-center gap-1 text-[var(--clay-strong)] hover:underline"
              >
                <span>{t("home.fullLeaderboard")}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {feed.bestSellingArtisans.map((entry) => (
              <article
                key={entry.sellerId}
                className="flex flex-col justify-between rounded-2xl border border-[var(--sand-dark)]/85 bg-white p-5 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-[var(--gold)] px-2 text-xs font-bold tabular-nums text-[var(--charcoal)]">
                      #{entry.rank}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {entry.city}
                    </span>
                  </div>
                  <Link
                    href={`/artisans/${entry.slug}`}
                    className="font-display block text-lg font-semibold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                  >
                    {entry.shopName}
                  </Link>
                </div>

                <dl className="divide-y divide-[var(--sand)] rounded-xl bg-[var(--offwhite)] px-3.5 py-2.5 text-xs">
                  <div className="flex justify-between gap-2 pb-2">
                    <dt className="text-[var(--muted)]">{t("leaderboard.salesHeader")}</dt>
                    <dd className="font-bold tabular-nums text-[var(--charcoal)]">
                      {entry.salesBandLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 pt-2">
                    <dt className="text-[var(--muted)]">{t("artisan.customerRatingLabel")}</dt>
                    <dd className="font-semibold tabular-nums text-[var(--charcoal)]">
                      {entry.ratingAvg !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <Star
                            className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
                            aria-hidden="true"
                          />
                          {entry.ratingAvg.toFixed(1)} ({entry.ratingCount})
                        </span>
                      ) : (
                        <span className="font-normal text-[var(--muted)]">
                          {t("card.notEnoughReviews")}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                <Link
                  href={`/artisans/${entry.slug}`}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "w-full rounded-lg"
                  )}
                >
                  {t("card.viewShop")}
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* New Artisans (unranked welcoming showcase) */}
      {feed && feed.newArtisans.length > 0 && (
        <section aria-labelledby="new-artisans-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
                {t("home.makersEyebrow")}
              </p>
              <h2
                id="new-artisans-heading"
                className="font-display mt-1 text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
              >
                {t("home.newArtisansTitle")}
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">{t("home.newArtisansSubtitle")}</p>
            </div>
            <Link
              href="/artisans"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--clay-strong)] hover:underline"
            >
              <span>{t("home.viewAllArtisans")}</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {feed.newArtisans.map((artisan) => (
              <ArtisanCard key={artisan.id} artisan={artisan} variant="new-artisan" />
            ))}
          </div>
        </section>
      )}

      {/* Interactive Buyer Experience (StageShow) + Architectural Ruled Bento */}
      <section aria-labelledby="trust-heading" className="space-y-6">
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
              {t("home.interactiveJourneyEyebrow")}
            </p>
            <h2
              id="trust-heading"
              className="font-display mt-1 text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
            >
              {t("home.interactiveJourneyTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              {t("home.trustSubtitle")}
            </p>
            <div className="mt-4">
              <Link
                href="/how-rankings-work"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "sm" }),
                  "rounded-full"
                )}
              >
                {t("home.howRankingsWork")}
              </Link>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <HeroMarketplaceStage />
          </div>
        </div>

        <CraftTrustBento />
      </section>

      {/* Maker Atelier Invitation */}
      <section className="surface-atelier overflow-hidden rounded-3xl border border-[var(--sand-dark)]/80 p-6 sm:p-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
              {t("home.sellCtaEyebrow")}
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl">
              {t("home.sellCtaTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
              {t("home.sellCtaBody")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link
              href="/become-a-seller"
              className={cn(buttonVariants({ variant: "forest" }), "rounded-full px-6")}
            >
              {t("nav.becomeSeller")}
            </Link>
            <Link
              href="/how-rankings-work"
              className={cn(
                buttonVariants({ variant: "secondary" }),
                "rounded-full bg-white/85 px-5"
              )}
            >
              {t("home.howRankingsWork")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
