import Link from "next/link";
import { CheckCircle2, Star } from "lucide-react";

import type { PublicReviewListDto } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";

interface ReviewListProps {
  reviewList: PublicReviewListDto;
  showProductLink?: boolean;
}

export function ReviewList({ reviewList, showProductLink = false }: ReviewListProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--sand)]/50 px-4 py-3">
        <div className="text-sm text-[var(--charcoal)]">
          {reviewList.ratingAvg !== null ? (
            <span className="inline-flex items-center gap-1.5 font-bold">
              <Star className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]" aria-hidden="true" />
              {reviewList.ratingAvg.toFixed(1)} / 5 ({reviewList.ratingCount} verified buyer
              reviews)
            </span>
          ) : (
            <span className="font-medium text-[var(--charcoal)]/80">
              {t("card.notEnoughReviews")} ({reviewList.ratingCount}/
              {reviewList.minCountToShowRating} verified reviews)
            </span>
          )}
        </div>
        <Link
          href="/policies/review-rules"
          className="text-xs font-semibold text-[var(--clay-strong)] hover:underline"
        >
          {t("footer.reviewRules")}
        </Link>
      </div>

      {reviewList.items.length === 0 ? (
        <p className="text-sm text-[var(--charcoal)]/70">{t("reviews.empty")}</p>
      ) : (
        <ul className="space-y-3">
          {reviewList.items.map((rev) => (
            <li
              key={rev.id}
              className="rounded-2xl border border-[var(--sand-dark)] bg-white p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-0.5 text-sm font-bold text-[var(--charcoal)]">
                    <Star
                      className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                      aria-hidden="true"
                    />
                    {rev.productStars}/5
                  </span>
                  <span className="text-sm font-semibold text-[var(--charcoal)]">
                    {rev.authorName}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--green)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--green-strong)]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {t("reviews.verifiedBadge")}
                  </span>
                </div>
                <span className="text-xs text-[var(--muted)]">
                  {formatEatDate(new Date(rev.createdAt))}
                </span>
              </div>

              {showProductLink && (
                <p className="text-xs text-[var(--muted)]">
                  Item:{" "}
                  <Link
                    href={`/products/${rev.productSlug}`}
                    className="font-semibold text-[var(--clay-strong)] hover:underline"
                  >
                    {rev.productTitle}
                  </Link>
                </p>
              )}

              {rev.sellerStars !== null && (
                <p className="text-xs text-[var(--charcoal)]/75">
                  Artisan communication & packaging: <strong>{rev.sellerStars}/5</strong>
                </p>
              )}

              {rev.body && (
                <p className="whitespace-pre-line text-sm text-[var(--charcoal)]/90">{rev.body}</p>
              )}

              {rev.sellerResponse && (
                <div className="mt-2 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-3 text-xs space-y-1">
                  <p className="font-bold text-[var(--charcoal)]">
                    {t("reviews.sellerReplyHeading")} ({rev.sellerShopName}):
                  </p>
                  <p className="whitespace-pre-line text-[var(--charcoal)]/85">
                    {rev.sellerResponse}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
