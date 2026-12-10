import Link from "next/link";
import { Award, MapPin, ShieldCheck, Star } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import type { PublicArtisanSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ArtisanCard({
  artisan,
  variant = "directory",
}: {
  artisan: PublicArtisanSummaryDto;
  variant?: "directory" | "new-artisan";
}) {
  const initials = artisan.shopName
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-[var(--sand-dark)]/85 bg-white p-5 transition-shadow hover:shadow-md">
      <div>
        <div className="flex items-start gap-3.5">
          {artisan.profileImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artisan.profileImageUrl}
              alt={artisan.shopName}
              loading="lazy"
              className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-[var(--sand)]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="surface-atelier flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-display text-base font-semibold text-[var(--charcoal)]"
            >
              {initials}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {variant === "directory" && artisan.rank !== null && artisan.rank !== undefined ? (
                <span
                  title="Ranked by verified, paid, delivered net sales"
                  className="rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--charcoal)]"
                >
                  Rank #{artisan.rank}
                </span>
              ) : artisan.isNewArtisan ? (
                <span className="rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                  {t("card.newArtisanBadge")}
                </span>
              ) : null}

              {artisan.verifiedAt && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--green)] px-2.5 py-0.5 text-xs font-semibold text-white">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {t("card.verifiedArtisan")}
                </span>
              )}
            </div>

            <h3 className="font-display mt-1.5 truncate text-lg font-semibold text-[var(--charcoal)]">
              <Link href={`/artisans/${artisan.slug}`} className="hover:text-[var(--clay-strong)]">
                {artisan.shopName}
              </Link>
            </h3>

            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--muted)]">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {artisan.city}
                {artisan.yearsExperience !== null && artisan.yearsExperience !== undefined
                  ? ` · ${artisan.yearsExperience}y exp`
                  : ""}
              </span>
            </p>
          </div>
        </div>

        {artisan.bio && (
          <p className="mt-3 line-clamp-2 text-sm text-[var(--charcoal)]/80">{artisan.bio}</p>
        )}

        {variant === "directory" && artisan.badges && artisan.badges.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {artisan.badges.map((b) => (
              <span
                key={b}
                title={t(`badgeTooltip.${b}`)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)]/35 px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]"
              >
                <Award className="h-3 w-3" aria-hidden="true" />
                {t(`badge.${b}`)}
              </span>
            ))}
          </div>
        )}

        {artisan.categories.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {artisan.categories.slice(0, 3).map((cat) => (
              <span
                key={cat.id}
                className="rounded-md bg-[var(--offwhite)] px-2 py-0.5 text-xs text-[var(--charcoal)]"
              >
                {cat.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--sand)] pt-3">
        {/* Per BUSINESS_RULES section 8: New Artisans area omits rank and low-rating labels */}
        {variant === "new-artisan" ? (
          <span className="text-xs text-[var(--charcoal)]/70">{artisan.city}</span>
        ) : artisan.ratingAvg !== null ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--charcoal)]">
            <Star
              className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
              aria-hidden="true"
            />
            {artisan.ratingAvg.toFixed(1)} ({artisan.ratingCount})
          </span>
        ) : (
          <span className="text-xs text-[var(--charcoal)]/65">{t("card.notEnoughReviews")}</span>
        )}

        <Link
          href={`/artisans/${artisan.slug}`}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
        >
          {t("card.viewShop")}
        </Link>
      </div>
    </article>
  );
}
