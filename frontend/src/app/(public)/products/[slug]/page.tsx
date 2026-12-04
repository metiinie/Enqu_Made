import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Star, Truck } from "lucide-react";

import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { WishlistButton } from "@/features/catalogue/wishlist-button";
import { ReviewList } from "@/features/reviews/review-list";
import { ApiError } from "@/lib/api";
import type { PublicProductDetailDto, PublicReviewListDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatMinorForInput } from "@/lib/money";
import { publicApiFetch } from "@/lib/server-api";

interface ProductDetailPageProps {
  params: Promise<{ slug: string }>;
}

const fetchProduct = cache(async (slug: string): Promise<PublicProductDetailDto | null> => {
  try {
    return await publicApiFetch<PublicProductDetailDto>(
      `/api/v1/products/${encodeURIComponent(slug)}`,
      15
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

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const { slug } = await params;
  const [product, reviewList] = await Promise.all([
    fetchProduct(slug),
    publicApiFetch<PublicReviewListDto>(`/api/v1/products/${encodeURIComponent(slug)}/reviews`, 15),
  ]);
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <nav aria-label="Breadcrumb" className="mb-6 text-xs text-[var(--charcoal)]/70">
        <Link href="/shop" className="hover:underline">
          {t("nav.shop")}
        </Link>{" "}
        /{" "}
        <Link
          href={`/shop?category=${encodeURIComponent(product.categorySlug)}`}
          className="hover:underline"
        >
          {product.categoryName}
        </Link>{" "}
        / <span className="text-[var(--charcoal)]">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Gallery */}
        <div className="space-y-3">
          <div className="aspect-[4/5] overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-[var(--sand)]">
            {product.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.images[0].url}
                alt={product.images[0].alt ?? product.title}
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>

          {product.images.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {product.images.slice(1).map((img) => (
                <div
                  key={img.id}
                  className="aspect-square overflow-hidden rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.alt ?? product.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Product details */}
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--clay-strong)]">
              {product.categoryName}
            </p>
            <h1 className="mt-1 text-3xl font-bold text-[var(--charcoal)]">{product.title}</h1>
            <p className="mt-3 text-2xl font-bold text-[var(--charcoal)]">
              {etb(product.priceMinor)}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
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

              {product.ratingAvg !== null ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-[var(--charcoal)]">
                  <Star
                    className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                    aria-hidden="true"
                  />
                  {product.ratingAvg.toFixed(1)} ({product.ratingCount})
                </span>
              ) : (
                <span className="text-xs text-[var(--charcoal)]/70">
                  {t("card.notEnoughReviews")}
                </span>
              )}
            </div>
          </div>

          <p className="whitespace-pre-line text-base text-[var(--charcoal)]/90">
            {product.description}
          </p>

          {(product.materials || product.dimensions) && (
            <dl className="grid gap-4 rounded-xl border border-[var(--sand-dark)] bg-white p-4 sm:grid-cols-2">
              {product.materials && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
                    {t("product.materialsHeading")}
                  </dt>
                  <dd className="mt-1 text-sm text-[var(--charcoal)]">{product.materials}</dd>
                </div>
              )}
              {product.dimensions && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
                    {t("product.dimensionsHeading")}
                  </dt>
                  <dd className="mt-1 text-sm text-[var(--charcoal)]">{product.dimensions}</dd>
                </div>
              )}
            </dl>
          )}

          {/* Desktop actions */}
          <div className="hidden flex-wrap items-start gap-3 md:flex">
            <AddToCartButton
              productId={product.id}
              availableStock={product.stock}
              sellerSlug={product.sellerSlug}
              className="flex-1"
            />
            <WishlistButton productId={product.id} productTitle={product.title} />
          </div>

          {/* Maker card */}
          <div className="rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)]/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/65">
              {t("product.makerHeading")}
            </p>
            <Link
              href={`/artisans/${product.sellerSlug}`}
              className="mt-1 block text-lg font-bold text-[var(--charcoal)] hover:text-[var(--clay)]"
            >
              {product.sellerShopName}
            </Link>
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--charcoal)]/75">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {product.sellerCity}
            </p>
          </div>

          {/* Delivery transparency card */}
          <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-4 space-y-1.5">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--charcoal)]">
              <Truck className="h-4 w-4 text-[var(--clay)]" aria-hidden="true" />
              {t("product.deliveryHeading")}
            </p>
            <p className="text-xs text-[var(--charcoal)]/80">
              {product.deliveryMode === "SELLER"
                ? t("product.deliverySellerNote")
                : t("product.deliveryAdminNote")}
            </p>
            {product.serviceCities.length > 0 && (
              <p className="text-xs text-[var(--charcoal)]/70">
                <strong>{t("product.serviceAreasLabel")}</strong> {product.serviceCities.join(", ")}
              </p>
            )}
          </div>

          {/* Verified reviews summary & list */}
          <section
            aria-labelledby="reviews-heading"
            className="border-t border-[var(--sand-dark)] pt-5 space-y-3"
          >
            <h2 id="reviews-heading" className="text-lg font-bold text-[var(--charcoal)]">
              {t("product.reviewsHeading")}
            </h2>
            <ReviewList reviewList={reviewList} />
          </section>
        </div>
      </div>

      {/* Mobile sticky bottom action bar (docs/DESIGN.md) */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/95 px-4 py-3 backdrop-blur md:hidden">
        <div>
          <p className="text-sm font-bold text-[var(--charcoal)]">{etb(product.priceMinor)}</p>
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
