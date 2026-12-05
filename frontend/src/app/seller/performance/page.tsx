import Link from "next/link";
import { Award } from "lucide-react";

import { SellerPeriodComparisonCard } from "@/features/seller/seller-overview-charts";
import { SellerReviewsPanel } from "@/features/seller/seller-reviews-panel";
import type { PublicReviewItemDto, SellerPerformanceDto } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerPerformancePage() {
  const [perf, reviews] = await Promise.all([
    serverApiFetch<SellerPerformanceDto>("/api/v1/seller/performance"),
    serverApiFetch<PublicReviewItemDto[]>("/api/v1/seller/reviews"),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("seller.performanceTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {t("seller.performanceSubtitle")} (Time zone: {perf.timezone})
          </p>
        </div>
        <Link
          href="/how-rankings-work"
          className="text-sm font-semibold text-[var(--clay-strong)] hover:underline"
        >
          {t("footer.howRankingsWork")}
        </Link>
      </div>

      {/* Earned Badges */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">Earned Artisan Badges</h2>
        {perf.badges.length === 0 ? (
          <p className="text-sm text-[var(--charcoal)]/70">
            No badges earned yet. Deliver paid orders reliably and gather verified buyer reviews to
            earn badges automatically.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {perf.badges.map((b, idx) => (
              <span
                key={`${b.type}-${b.scope}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-3.5 py-1 text-xs font-bold text-[var(--charcoal)]"
              >
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                {t(`badge.${b.type}`)} ({b.scope === "all" ? "Marketplace" : "Category"})
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Sales Comparison Chart */}
      <SellerPeriodComparisonCard performance={perf} />

      {/* Period Rankings & Seller Performance Breakdown */}
      <div className="grid gap-4 lg:grid-cols-3">
        {perf.periods.map((p) => (
          <article
            key={p.period}
            className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--charcoal)]">{p.period}</h2>
              <span className="rounded-full bg-[var(--sand)] px-3 py-0.5 text-xs font-bold text-[var(--charcoal)]">
                {p.rank !== null ? `Rank #${p.rank}` : "Unranked"}
              </span>
            </div>

            <p className="text-xs text-[var(--charcoal)]/65">
              {p.period === "ALL_TIME"
                ? "All-Time Window"
                : `${formatEatDate(new Date(p.periodStartEat))} – ${
                    p.periodEndEat ? formatEatDate(new Date(p.periodEndEat)) : "Present"
                  }`}
            </p>

            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--charcoal)]/70">Delivered Net Sales:</dt>
                <dd className="font-bold text-[var(--charcoal)]">{etb(p.netSalesMinor)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--charcoal)]/70">Completed Orders:</dt>
                <dd className="font-semibold">{p.completedOrders}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--charcoal)]/70">Fulfilment Rate:</dt>
                <dd className="font-semibold">
                  {p.fulfilmentRatePct}% ({p.fulfilledOrders}/{p.acceptedOrders})
                </dd>
              </div>
              <div className="flex justify-between border-t border-[var(--sand)] pt-1.5">
                <dt className="text-[var(--charcoal)]/70">Verified Buyer Rating:</dt>
                <dd className="font-semibold">
                  {p.ratingAvg !== null
                    ? `${p.ratingAvg.toFixed(1)} / 5 (${p.ratingCount})`
                    : t("card.notEnoughReviews")}
                </dd>
              </div>
            </dl>

            {p.scoreBreakdown && (
              <div className="rounded-xl bg-[var(--offwhite)] p-3 text-xs space-y-1">
                <p className="font-bold text-[var(--charcoal)]">
                  Seller Performance Breakdown {p.scoreBreakdown.provisional ? "(Provisional)" : ""}
                  : {p.score !== null ? `${p.score.toFixed(1)} / 100` : "—"}
                </p>
                <p className="text-[var(--charcoal)]/75">
                  Sales percentile (70%): {p.scoreBreakdown.salesPercentile ?? 0} · Fulfilment
                  (20%): {p.scoreBreakdown.fulfilmentRate ?? 0} · Feedback (10%):{" "}
                  {p.scoreBreakdown.buyerFeedback !== null &&
                  p.scoreBreakdown.buyerFeedback !== undefined
                    ? p.scoreBreakdown.buyerFeedback
                    : "Omitted (< min reviews)"}
                </p>
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Reviews & Single Public Reply */}
      <SellerReviewsPanel initialReviews={reviews} />
    </div>
  );
}
