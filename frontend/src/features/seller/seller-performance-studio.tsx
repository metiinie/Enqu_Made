"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Award, BarChart3, Star, Trophy } from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import type { RankPeriod, SellerPerformanceDto } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

const PERIOD_LABELS: Record<RankPeriod, string> = {
  WEEK: "This Week",
  MONTH: "This Month",
  ALL_TIME: "All-Time",
};

export function SellerPerformanceStudio({ perf }: { perf: SellerPerformanceDto }) {
  const defaultPeriod = perf.periods[0]?.period ?? "WEEK";
  const [selectedPeriod, setSelectedPeriod] = useState<RankPeriod>(defaultPeriod);

  const activePeriod = useMemo(
    () => perf.periods.find((p) => p.period === selectedPeriod) ?? perf.periods[0] ?? null,
    [perf.periods, selectedPeriod]
  );

  const maxSalesMinor = useMemo(
    () => Math.max(1, ...perf.periods.map((p) => p.netSalesMinor)),
    [perf.periods]
  );

  const headlinePeriod = perf.periods.find((p) => p.period === "WEEK") ?? perf.periods[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Clean Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
            {t("seller.performanceTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--seller-muted-text)]">
            {t("seller.performanceSubtitle")} ({perf.timezone})
          </p>
        </div>

        <Link
          href="/how-rankings-work"
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
        >
          <span>{t("footer.howRankingsWork")}</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
        </Link>
      </div>

      {/* 3 Simple At-a-Glance Summary Cards (No repetition) */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* 1. Weekly Rank & Earned Badges */}
        <section className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--seller-ink)]">
              <Award className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
              <span>Earned Artisan Badges</span>
            </h2>
            <span className="rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--seller-ink)]">
              {headlinePeriod?.rank !== null && headlinePeriod?.rank !== undefined
                ? `Weekly #${headlinePeriod.rank}`
                : "Unranked"}
            </span>
          </div>

          {perf.badges.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--seller-muted-text)]">
              No badges earned yet. Deliver paid orders reliably and collect verified reviews to
              earn badges.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {perf.badges.map((b, idx) => (
                <span
                  key={`${b.type}-${b.scope}-${idx}`}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-accent)] px-3 py-1 text-xs font-bold text-[var(--seller-ink)]"
                >
                  <Trophy className="h-3 w-3" aria-hidden="true" />
                  {t(`badge.${b.type}`)}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* 2. Verified Buyer Rating (Independent) */}
        <section className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Verified Buyer Rating
            </p>
            <span className="rounded-full bg-[var(--seller-info)]/20 px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
              Separate from rank
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="inline-flex items-center gap-1.5 text-2xl font-bold text-[var(--seller-ink)] tabular-nums">
              <Star
                className="h-5 w-5 fill-[var(--seller-accent)] text-[var(--seller-accent)]"
                aria-hidden="true"
              />
              {headlinePeriod?.ratingAvg !== null && headlinePeriod?.ratingAvg !== undefined
                ? `${headlinePeriod.ratingAvg.toFixed(1)} / 5`
                : "New"}
            </span>
            <span className="text-xs text-[var(--seller-muted-text)]">
              ({headlinePeriod?.ratingCount ?? 0} reviews)
            </span>
          </div>
          <p className="text-xs text-[var(--seller-muted-text)]">
            Shown publicly after {perf.minCountToShowRating} verified reviews.
          </p>
        </section>

        {/* 3. Fulfilment Reliability */}
        <section className="enku-stage enku-seller-stage rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
              Weekly Fulfilment
            </p>
            {headlinePeriod?.score !== null && headlinePeriod?.score !== undefined && (
              <Badge tone="neutral">Score {Math.round(headlinePeriod.score)}/100</Badge>
            )}
          </div>

          <p className="text-2xl font-bold text-[var(--seller-ink)] tabular-nums">
            {headlinePeriod ? `${headlinePeriod.fulfilmentRatePct}%` : "—"}
          </p>
          <Meter
            value={(headlinePeriod?.fulfilmentRatePct ?? 0) / 100}
            tone="accent"
            className="h-2 w-full"
          />
          <p className="text-xs text-[var(--seller-muted-text)]">
            {headlinePeriod
              ? `${headlinePeriod.fulfilledOrders} of ${headlinePeriod.acceptedOrders} accepted orders fulfilled`
              : "No orders recorded this week yet."}
          </p>
        </section>
      </div>

      {/* Single Unified Period Explorer & Comparison Window */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-seller-window__dots" aria-hidden="true">
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
            </span>
            <BarChart3 className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--seller-ink)]">
              {t("seller.periodComparisonTitle")}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select EAT period">
            {perf.periods.map((p) => {
              const active = p.period === (activePeriod?.period ?? selectedPeriod);
              return (
                <button
                  key={p.period}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedPeriod(p.period)}
                  className={cn(
                    "min-h-9 rounded-full px-3.5 text-xs font-bold transition-colors",
                    active
                      ? "bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                      : "bg-[var(--seller-bg)] text-[var(--seller-muted-text)] hover:text-[var(--seller-ink)]"
                  )}
                >
                  {PERIOD_LABELS[p.period] ?? p.period}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Left: Clickable Period Bars */}
          <div className="space-y-3">
            {perf.periods.map((period) => {
              const isSelected = period.period === activePeriod?.period;
              const ratio = period.netSalesMinor > 0 ? period.netSalesMinor / maxSalesMinor : 0;
              return (
                <button
                  key={period.period}
                  type="button"
                  onClick={() => setSelectedPeriod(period.period)}
                  className={cn(
                    "w-full space-y-2 rounded-2xl border p-3.5 text-left transition-all",
                    isSelected
                      ? "border-[var(--seller-ink)] bg-[var(--seller-bg)]/70"
                      : "border-[var(--seller-border)] bg-[var(--seller-surface)] hover:border-[var(--seller-muted)]"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--seller-ink)]">
                        {PERIOD_LABELS[period.period] ?? period.period}
                      </span>
                      <span className="rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
                        {period.rank !== null ? `#${period.rank}` : "Unranked"}
                      </span>
                    </div>
                    <span className="font-bold text-[var(--seller-ink)] tabular-nums">
                      {etb(period.netSalesMinor)}
                    </span>
                  </div>
                  <Meter value={ratio} tone="accent" className="h-2 w-full" />
                </button>
              );
            })}
          </div>

          {/* Right: Selected Period Details */}
          {activePeriod && (
            <div className="space-y-4 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/45 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-base font-bold text-[var(--seller-ink)]">
                    {PERIOD_LABELS[activePeriod.period] ?? activePeriod.period} Details
                  </p>
                  <p className="text-xs text-[var(--seller-muted-text)]">
                    {activePeriod.period === "ALL_TIME"
                      ? "All-Time Window"
                      : `${formatEatDate(new Date(activePeriod.periodStartEat))} – ${
                          activePeriod.periodEndEat
                            ? formatEatDate(new Date(activePeriod.periodEndEat))
                            : "Present"
                        }`}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--seller-info)]/22 px-3 py-1 text-xs font-bold text-[var(--seller-ink)]">
                  {activePeriod.completedOrders} orders
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                  <dt className="text-[var(--seller-muted-text)]">Net Sales</dt>
                  <dd className="mt-1 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                    {etb(activePeriod.netSalesMinor)}
                  </dd>
                </div>
                <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                  <dt className="text-[var(--seller-muted-text)]">Fulfilment Rate</dt>
                  <dd className="mt-1 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                    {activePeriod.fulfilmentRatePct}%
                  </dd>
                </div>
                <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                  <dt className="text-[var(--seller-muted-text)]">Buyer Rating</dt>
                  <dd className="mt-1 font-bold text-[var(--seller-ink)] tabular-nums">
                    {activePeriod.ratingAvg !== null
                      ? `${activePeriod.ratingAvg.toFixed(1)} / 5 (${activePeriod.ratingCount})`
                      : t("card.notEnoughReviews")}
                  </dd>
                </div>
                <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                  <dt className="text-[var(--seller-muted-text)]">Performance Score</dt>
                  <dd className="mt-1 font-bold text-[var(--seller-ink)] tabular-nums">
                    {activePeriod.score !== null ? `${activePeriod.score.toFixed(1)} / 100` : "—"}
                  </dd>
                </div>
              </dl>

              {activePeriod.scoreBreakdown && (
                <p className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3 text-xs text-[var(--seller-muted-text)]">
                  <strong className="text-[var(--seller-ink)]">Breakdown:</strong> Sales percentile
                  (70%): {activePeriod.scoreBreakdown.salesPercentile ?? 0} · Fulfilment (20%):{" "}
                  {activePeriod.scoreBreakdown.fulfilmentRate ?? 0} · Feedback (10%):{" "}
                  {activePeriod.scoreBreakdown.buyerFeedback !== null &&
                  activePeriod.scoreBreakdown.buyerFeedback !== undefined
                    ? activePeriod.scoreBreakdown.buyerFeedback
                    : "Omitted (< min reviews)"}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
