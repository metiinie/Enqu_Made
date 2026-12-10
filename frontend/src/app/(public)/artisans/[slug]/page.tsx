import { Suspense, cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Award, MapPin, ShieldCheck, Star } from "lucide-react";

import { ServerLoadError } from "@/components/ui/server-load-error";
import { ArtisanEnquiryForm } from "@/features/artisans/enquiry-form";
import { ProductCard } from "@/features/catalogue/product-card";
import { ReviewList } from "@/features/reviews/review-list";
import { ApiError } from "@/lib/api";
import type { PublicArtisanDetailDto, PublicReviewListDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { getServerSessionUser, publicApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ArtisanShopPageProps {
  params: Promise<{ slug: string }>;
}

const fetchArtisan = cache(async (slug: string): Promise<PublicArtisanDetailDto | null> => {
  try {
    return await publicApiFetch<PublicArtisanDetailDto>(
      `/api/v1/artisans/${encodeURIComponent(slug)}`,
      0
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
});

export async function generateMetadata({ params }: ArtisanShopPageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const artisan = await fetchArtisan(slug);
    if (!artisan) return { title: `Not Found — ${t("brand.name")}` };
    return {
      title: `${artisan.shopName} (${artisan.city}) — ${t("brand.name")}`,
      description: artisan.bio?.slice(0, 160) ?? `${artisan.shopName} on ENQU MADE.`,
    };
  } catch {
    return { title: t("brand.name") };
  }
}

async function ArtisanReviewsSection({ slug }: { slug: string }) {
  try {
    const reviewList = await publicApiFetch<PublicReviewListDto>(
      `/api/v1/artisans/${encodeURIComponent(slug)}/reviews`,
      0
    );
    return <ReviewList reviewList={reviewList} showProductLink />;
  } catch {
    return null;
  }
}

async function ArtisanEnquirySection({ artisanSlug }: { artisanSlug: string }) {
  const user = await getServerSessionUser().catch(() => null);
  return (
    <ArtisanEnquiryForm
      artisanSlug={artisanSlug}
      defaultName={user?.name ?? ""}
      defaultEmail={user?.email ?? ""}
    />
  );
}

export default async function ArtisanShopPage({ params }: ArtisanShopPageProps) {
  const { slug } = await params;
  let artisan: PublicArtisanDetailDto | null;
  try {
    artisan = await fetchArtisan(slug);
  } catch (err) {
    return (
      <ServerLoadError
        message={err instanceof Error ? err.message : t("artisan.loadError")}
        actionHref="/artisans"
        actionLabel={t("home.viewAllArtisans")}
      />
    );
  }
  if (!artisan) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-10">
      {/* Header banner */}
      <section className="overflow-hidden rounded-3xl border border-[var(--sand-dark)]/85 bg-white">
        {artisan.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={artisan.coverImageUrl}
            alt={`${artisan.shopName} studio`}
            className="h-44 w-full object-cover sm:h-56"
          />
        ) : (
          <div className="surface-atelier relative h-28 w-full">
            <div className="tibeb-rule absolute inset-x-0 bottom-0" aria-hidden="true" />
          </div>
        )}

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {artisan.profileImageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={artisan.profileImageUrl}
                  alt={`${artisan.shopName} maker portrait`}
                  className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-[var(--sand-dark)] sm:h-20 sm:w-20"
                />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {artisan.verifiedAt && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--green)] px-3 py-0.5 text-xs font-semibold text-white">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("card.verifiedArtisan")}
                    </span>
                  )}
                  {artisan.isNewArtisan && (
                    <span className="rounded-full bg-[var(--gold)] px-3 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                      {t("card.newArtisanBadge")}
                    </span>
                  )}
                  {(artisan.badges ?? []).map((b) => (
                    <span
                      key={b}
                      title={t(`badgeTooltip.${b}`)}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-0.5 text-xs font-semibold text-[var(--charcoal)]"
                    >
                      <Award className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(`badge.${b}`)}
                    </span>
                  ))}
                </div>

                <h1 className="font-display mt-2 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
                  {artisan.shopName}
                </h1>

                <p className="mt-1 inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--charcoal)]/75">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {artisan.city}
                    {artisan.region ? `, ${artisan.region}` : ""}
                  </span>
                  {artisan.yearsExperience !== null &&
                    artisan.yearsExperience !== undefined && (
                      <span className="text-xs font-medium text-[var(--muted)]">
                        · {artisan.yearsExperience} yr(s) craft experience
                      </span>
                    )}
                </p>
              </div>
            </div>

            {/* Strictly separate Sales summary vs Customer star rating */}
            <dl className="flex flex-wrap gap-4 rounded-xl bg-[var(--offwhite)] p-4">
              <div>
                <dt className="text-xs text-[var(--charcoal)]/70">
                  {t("artisan.salesSummaryLabel")}
                </dt>
                <dd className="mt-0.5 text-base font-bold text-[var(--charcoal)]">
                  {artisan.completedSalesCount}
                </dd>
              </div>
              <div className="border-l border-[var(--sand-dark)] pl-4">
                <dt className="text-xs text-[var(--charcoal)]/70">
                  {t("artisan.customerRatingLabel")}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold text-[var(--charcoal)]">
                  {artisan.ratingAvg !== null ? (
                    <span className="inline-flex items-center gap-1">
                      <Star
                        className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                        aria-hidden="true"
                      />
                      {artisan.ratingAvg.toFixed(1)} ({artisan.ratingCount})
                    </span>
                  ) : (
                    t("card.notEnoughReviews")
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {artisan.bio && (
            <div className="mt-6 border-t border-[var(--sand)] pt-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--charcoal)]/70">
                {t("artisan.storyHeading")}
              </h2>
              <p className="mt-2 max-w-3xl whitespace-pre-line text-base text-[var(--charcoal)]/90">
                {artisan.bio}
              </p>
            </div>
          )}

          {artisan.categories.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {artisan.categories.map((cat) => (
                <span
                  key={cat.id}
                  className="rounded-md bg-[var(--sand)] px-3 py-1 text-xs font-medium text-[var(--charcoal)]"
                >
                  {cat.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Published products */}
      <section aria-labelledby="shop-products-heading" className="space-y-4">
        <h2
          id="shop-products-heading"
          className="font-display text-2xl font-semibold text-[var(--charcoal)] sm:text-3xl"
        >
          {t("artisan.productsHeading")}
        </h2>

        {artisan.products.length === 0 ? (
          <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center text-sm text-[var(--muted)]">
            {t("shop.empty")}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {artisan.products.map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}
      </section>

      {/* Verified buyer reviews across shop */}
      <section aria-labelledby="shop-reviews-heading" className="space-y-4">
        <h2 id="shop-reviews-heading" className="text-2xl font-bold text-[var(--charcoal)]">
          {t("product.reviewsHeading")}
        </h2>
        <Suspense
          fallback={
            <div className="h-24 animate-pulse rounded-xl bg-[var(--sand)]" aria-hidden="true" />
          }
        >
          <ArtisanReviewsSection slug={slug} />
        </Suspense>
      </section>

      {/* Customer enquiry form */}
      <section className="max-w-2xl">
        <Suspense
          fallback={
            <div className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" aria-hidden="true" />
          }
        >
          <ArtisanEnquirySection artisanSlug={artisan.slug} />
        </Suspense>
      </section>
    </div>
  );
}
