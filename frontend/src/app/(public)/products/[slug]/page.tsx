import { Suspense, cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, ShieldCheck, Sparkles, Star, Truck } from "lucide-react";

import { ServerLoadError } from "@/components/ui/server-load-error";
import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { ProductImageGallery } from "@/features/catalogue/product-image-gallery";
import { WishlistButton } from "@/features/catalogue/wishlist-button";
import { ReviewList } from "@/features/reviews/review-list";
import { ApiError } from "@/lib/api";
import type { PublicProductDetailDto, PublicReviewListDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatMinorForInput } from "@/lib/money";
import { publicApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ProductDetailPageProps {
  params: Promise<{ slug: string }>;
}

const fetchProduct = cache(async (slug: string): Promise<PublicProductDetailDto | null> => {
  try {
    return await publicApiFetch<PublicProductDetailDto>(
      `/api/v1/products/${encodeURIComponent(slug)}`,
      0
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
});

export async function generateMetadata({ params }: ProductDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const product = await fetchProduct(slug);
    if (!product) {
      return { title: `Not Found — ${t("brand.name")}` };
    }
    return {
      title: `${product.title} by ${product.sellerShopName} — ${t("brand.name")}`,
      description: product.description.slice(0, 160),
      openGraph: {
        title: product.title,
        description: product.description.slice(0, 160),
        images: product.primaryImageUrl ? [{ url: product.primaryImageUrl }] : undefined,
      },
    };
  } catch {
    return { title: t("brand.name") };
  }
}

async function ProductReviewsSection({ slug }: { slug: string }) {
  try {
    const reviewList = await publicApiFetch<PublicReviewListDto>(
      `/api/v1/products/${encodeURIComponent(slug)}/reviews`,
      0
    );
    return <ReviewList reviewList={reviewList} />;
  } catch {
    return <p className="text-sm text-[var(--muted)]">{t("reviews.empty")}</p>;
  }
}

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const { slug } = await params;
  let product: PublicProductDetailDto | null;
  try {
    product = await fetchProduct(slug);
  } catch (err) {
    return (
      <ServerLoadError
        message={err instanceof Error ? err.message : t("product.loadError")}
        actionHref="/shop"
        actionLabel={t("home.exploreShop")}
      />
    );
  }
  if (!product) {
    notFound();
  }

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description,
    image: product.images.map((img) => img.url),
    brand: {
      "@type": "Brand",
      name: product.sellerShopName,
    },
    offers: {
      "@type": "Offer",
      priceCurrency: "ETB",
      price: formatMinorForInput(product.priceMinor),
      availability:
        product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(product.ratingAvg !== null
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: product.ratingAvg,
            reviewCount: product.ratingCount,
          },
        }
      : {}),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-28 sm:py-12 md:pb-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />

      <nav aria-label="Breadcrumb" className="mb-6 text-xs text-[var(--muted)]">
        <Link href="/shop" className="hover:text-[var(--clay-strong)] hover:underline">
          {t("nav.shop")}
        </Link>{" "}
        /{" "}
        <Link
          href={`/shop?category=${encodeURIComponent(product.categorySlug)}`}
          className="hover:text-[var(--clay-strong)] hover:underline"
        >
          {product.categoryName}
        </Link>{" "}
        / <span className="font-medium text-[var(--charcoal)]">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Gallery */}
        <div className="min-w-0 lg:col-span-7">
          <ProductImageGallery
            images={product.images}
            title={product.title}
            emptyLabel={product.title}
          />
        </div>

        {/* Atelier Purchase & Provenance Column */}
        <div className="min-w-0 space-y-6 lg:col-span-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
              {product.categoryName} · {product.sellerCity}
            </p>
            <h1 className="font-display mt-1.5 text-3xl font-semibold leading-tight text-[var(--forest)] sm:text-4xl">
              {product.title}
            </h1>

            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-3">
              <p className="text-2xl font-bold tabular-nums text-[var(--charcoal)] sm:text-3xl">
                {etb(product.priceMinor)}
              </p>

              {product.ratingAvg !== null ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--charcoal)]">
                  <Star
                    className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
                    aria-hidden="true"
                  />
                  {product.ratingAvg.toFixed(1)} ({product.ratingCount})
                </span>
              ) : (
                <span className="text-xs text-[var(--muted)]">{t("card.notEnoughReviews")}</span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={
                  product.stock > 0
                    ? "rounded-full bg-[var(--green)] px-3 py-0.5 text-xs font-semibold text-white"
                    : "rounded-full bg-[var(--danger)] px-3 py-0.5 text-xs font-semibold text-white"
                }
              >
                {product.stock > 0
                  ? t("card.inStockCount", { count: product.stock })
                  : t("card.outOfStock")}
              </span>

              {product.leadTimeDays ? (
                <span className="rounded-full bg-[var(--sand)] px-3 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                  {t("product.leadTimeBadge", { days: product.leadTimeDays })}
                </span>
              ) : null}
            </div>
          </div>

          {/* Primary Desktop Purchase Panel (promoted above long specs for effortless checkout) */}
          <div className="hidden rounded-2xl border border-[var(--sand-dark)]/85 bg-white p-5 space-y-4 md:block">
            <div className="flex flex-wrap items-start gap-3">
              <AddToCartButton
                productId={product.id}
                availableStock={product.stock}
                sellerSlug={product.sellerSlug}
                className="flex-1"
              />
              <WishlistButton productId={product.id} productTitle={product.title} />
            </div>

            <div className="grid gap-2 border-t border-[var(--sand)] pt-3.5 text-xs text-[var(--muted)]">
              <p className="inline-flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green-strong)]"
                  aria-hidden="true"
                />
                <span>{t("product.trustEscrow")}</span>
              </p>
              <p className="inline-flex items-start gap-2">
                <Sparkles
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay-strong)]"
                  aria-hidden="true"
                />
                <span>{t("product.trustVerified")}</span>
              </p>
            </div>
          </div>

          {/* Narrative Craft Description */}
          <p className="whitespace-pre-line text-base leading-relaxed text-[var(--charcoal)]/90">
            {product.description}
          </p>

          {/* Single Ruled Atelier Provenance Ledger (replaces 4 separate stacked boxes) */}
          <section
            aria-label={t("product.provenanceHeading")}
            className="overflow-hidden rounded-2xl border border-[var(--sand-dark)]/85 bg-white"
          >
            <div className="border-b border-[var(--sand)] bg-[var(--sand)]/45 px-4 py-2.5">
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">
                {t("product.provenanceHeading")}
              </p>
            </div>

            <dl className="divide-y divide-[var(--sand)] px-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {t("product.makerHeading")}
                </dt>
                <dd className="text-right">
                  <Link
                    href={`/artisans/${product.sellerSlug}`}
                    className="font-display font-semibold text-[var(--charcoal)] hover:text-[var(--clay-strong)] hover:underline"
                  >
                    {product.sellerShopName}
                  </Link>
                  <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-[var(--muted)]">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    {product.sellerCity}
                  </span>
                </dd>
              </div>

              {product.materials && (
                <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {t("product.materialsHeading")}
                  </dt>
                  <dd className="text-right text-[var(--charcoal)]">{product.materials}</dd>
                </div>
              )}

              {product.dimensions && (
                <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {t("product.dimensionsHeading")}
                  </dt>
                  <dd className="text-right text-[var(--charcoal)]">{product.dimensions}</dd>
                </div>
              )}

              <div className="py-3.5 space-y-1.5">
                <dt className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  <Truck className="h-3.5 w-3.5 text-[var(--clay-strong)]" aria-hidden="true" />
                  {t("product.deliveryHeading")}
                </dt>
                <dd className="text-xs leading-relaxed text-[var(--charcoal)]/85">
                  {product.deliveryMode === "SELLER"
                    ? t("product.deliverySellerNote")
                    : t("product.deliveryAdminNote")}
                  {product.serviceCities.length > 0 && (
                    <span className="mt-1 block text-[var(--muted)]">
                      <strong>{t("product.serviceAreasLabel")}</strong>{" "}
                      {product.serviceCities.join(", ")}
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {/* Mobile trust reassurance footer inside the ledger */}
            <div className="border-t border-[var(--sand)] bg-[var(--offwhite)] px-4 py-3 text-xs text-[var(--muted)] md:hidden">
              <p className="inline-flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green-strong)]"
                  aria-hidden="true"
                />
                <span>{t("product.trustEscrow")}</span>
              </p>
            </div>
          </section>

          {/* Verified reviews summary & list */}
          <section
            aria-labelledby="reviews-heading"
            className="border-t border-[var(--sand-dark)] pt-6 space-y-3"
          >
            <h2
              id="reviews-heading"
              className="font-display text-xl font-semibold text-[var(--charcoal)]"
            >
              {t("product.reviewsHeading")}
            </h2>
            <Suspense
              fallback={
                <div className="h-24 animate-pulse rounded-xl bg-[var(--sand)]" aria-hidden="true" />
              }
            >
              <ProductReviewsSection slug={slug} />
            </Suspense>
          </section>
        </div>
      </div>

      {/* Mobile sticky bottom action bar (docs/DESIGN.md) */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="min-w-0">
          <p className="text-sm font-bold tabular-nums text-[var(--charcoal)]">
            {etb(product.priceMinor)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <WishlistButton productId={product.id} productTitle={product.title} compact />
          <AddToCartButton
            productId={product.id}
            availableStock={product.stock}
            sellerSlug={product.sellerSlug}
            size="sm"
          />
        </div>
      </div>
    </div>
  );
}
