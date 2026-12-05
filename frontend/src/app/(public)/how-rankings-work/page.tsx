import type { Metadata } from "next";

import { RankingsFlowStage } from "@/components/stageshow/RankingsFlowStage";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: `${t("footer.howRankingsWork")} — ${t("brand.name")}`,
};

export default function HowRankingsWorkPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14 space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("home.leaderboardEyebrow")}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--charcoal)] sm:text-4xl">
          {t("footer.howRankingsWork")}
        </h1>
        <p className="mt-2 text-base text-[var(--muted)]">
          Enku Made ranks artisans transparently using verified marketplace transactions. Paid
          promotions never affect leaderboard positions.
        </p>
      </header>

      <RankingsFlowStage />

      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">1. Eligible Net Sales</h2>
        <p className="text-sm text-[var(--charcoal)]/85">
          Only order items with verified payment (<strong>SUCCESS</strong>) that have been marked{" "}
          <strong>DELIVERED</strong> count toward rankings. Unpaid, cancelled, failed, or fully
          refunded items never count. Any partial or full refund is subtracted from net sales.
        </p>
      </section>

      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">
          2. Ranking Periods (Africa/Addis_Ababa, UTC+3)
        </h2>
        <p className="text-sm text-[var(--charcoal)]/85">
          Leaderboards cover <strong>Weekly</strong>, <strong>Monthly</strong> (Gregorian calendar
          month), and <strong>All-Time</strong> windows measured in Ethiopian time (
          <code>Africa/Addis_Ababa</code>, UTC+3). Sales are attributed to the period in which the
          order item was delivered.
        </p>
      </section>

      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">
          3. Sales Rank vs. Customer Star Ratings Are Separate
        </h2>
        <p className="text-sm text-[var(--charcoal)]/85">
          Sales rank measures completed sales volume; customer star ratings reflect verified buyer
          reviews on delivered orders. We never present sales volume as a quality rating. Shops or
          products below the minimum verified review count show{" "}
          <em>&ldquo;{t("card.notEnoughReviews")}&rdquo;</em>.
        </p>
      </section>

      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">4. New Artisans & Badges</h2>
        <p className="text-sm text-[var(--charcoal)]/85">
          Newly approved makers appear in our welcoming <strong>New Artisans</strong> showcase
          without unranked penalties. Badges (Top Seller, Rising Artisan, Highly Rated, Trusted
          Seller) are awarded automatically from verified sales, fulfilment rates, and verified
          reviews.
        </p>
      </section>
    </div>
  );
}
