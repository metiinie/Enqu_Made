"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Award, Calendar, CheckCircle2, Star, TrendingUp, Trophy } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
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

interface CircularGaugeProps {
  label: string;
  sublabel: string;
  progress: number;
  strokeVar: string;
  centerPrimary: string;
  centerSecondary: string;
  pillText: string;
  pillTone?: "accent" | "info" | "dark";
  footer: string;
}

function CircularGaugeCard({
  label,
  sublabel,
  progress,
  strokeVar,
  centerPrimary,
  centerSecondary,
  pillText,
  pillTone = "info",
  footer,
}: CircularGaugeProps) {
  const clamped = Math.max(0, Math.min(1, progress));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashLength = clamped > 0 ? Math.max(8, clamped * circumference) : 0;

  return (
    <article className="flex flex-col items-center justify-between rounded-3xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5 text-center transition-shadow hover:shadow-sm">
      <div className="flex w-full items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
          {label}
        </p>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
            pillTone === "accent"
              ? "bg-[var(--seller-accent)] text-[var(--seller-ink)]"
              : pillTone === "dark"
                ? "bg-[var(--seller-ink)] text-white"
                : "bg-[var(--seller-info)]/20 text-[var(--seller-ink)]"
          )}
        >
          {pillText}
        </span>
      </div>

      {/* Circular Radial Ring */}
      <div className="relative my-4 flex h-36 w-36 items-center justify-center">
        <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="var(--seller-bg)"
            strokeWidth="12"
          />
          {dashLength > 0 && (
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke={strokeVar}
              strokeWidth="12"
              strokeDasharray={`${dashLength} ${circumference}`}
              strokeLinecap="round"
              className="transition-all duration-500 ease-out"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
          <span className="text-xl font-bold leading-tight text-[var(--seller-ink)] tabular-nums">
            {centerPrimary}
          </span>
          <span className="mt-0.5 text-[11px] font-semibold text-[var(--seller-muted-text)]">
            {centerSecondary}
          </span>
        </div>
      </div>

      <div className="w-full space-y-1 border-t border-[var(--seller-border)] pt-3">
        <p className="text-sm font-bold text-[var(--seller-ink)] tabular-nums">{sublabel}</p>
        <p className="text-xs text-[var(--seller-muted-text)]">{footer}</p>
      </div>
    </article>
  );
}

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

  const salesShare = activePeriod
    ? activePeriod.netSalesMinor > 0
      ? Math.max(0.12, activePeriod.netSalesMinor / maxSalesMinor)
      : 0
    : 0;
  const fulfilmentRatio = activePeriod ? activePeriod.fulfilmentRatePct / 100 : 0;
  const ratingRatio =
    activePeriod && activePeriod.ratingAvg !== null ? activePeriod.ratingAvg / 5 : 0;

  return (
    <div className="space-y-6">
      {/* Studio Header */}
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

      {/* Earned Artisan Badges Strip */}
      <section className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--seller-accent)] text-[var(--seller-ink)]">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-sm font-bold text-[var(--seller-ink)]">Earned Artisan Badges</h2>
          </div>

          {perf.badges.length === 0 ? (
            <p className="text-xs text-[var(--seller-muted-text)]">
              Deliver paid orders reliably and gather verified reviews to earn badges.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {perf.badges.map((b, idx) => (
                <span
                  key={`${b.type}-${b.scope}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seller-accent)] px-3 py-1 text-xs font-bold text-[var(--seller-ink)]"
                >
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(`badge.${b.type}`)} ({b.scope === "all" ? "Marketplace" : "Category"})
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Main Circular Performance Studio Window */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-seller-window__dots" aria-hidden="true">
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
            </span>
            <TrendingUp className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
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
                      ? "bg-[var(--seller-accent)] text-[var(--seller-ink)] shadow-xs"
                      : "bg-[var(--seller-bg)] text-[var(--seller-muted-text)] hover:text-[var(--seller-ink)]"
                  )}
                >
                  {PERIOD_LABELS[p.period] ?? p.period}
                </button>
              );
            })}
          </div>
        </div>

        {activePeriod && (
          <div className="space-y-5 bg-[var(--seller-bg)]/45 p-5 sm:p-6">
            {/* Period Date & Score Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--seller-muted-text)]">
                <Calendar className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                {activePeriod.period === "ALL_TIME"
                  ? "All-Time Window (EAT)"
                  : `${formatEatDate(new Date(activePeriod.periodStartEat))} – ${
                      activePeriod.periodEndEat
                        ? formatEatDate(new Date(activePeriod.periodEndEat))
                        : "Present"
                    }`}
              </span>

              {activePeriod.score !== null && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seller-ink)] px-3 py-1 font-bold text-white tabular-nums">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[var(--seller-accent)]"
                    aria-hidden="true"
                  />
                  Studio Score: {activePeriod.score.toFixed(1)} / 100
                </span>
              )}
            </div>

            {/* 3 Circular Gauges */}
            <div className="grid gap-4 md:grid-cols-3">
              <CircularGaugeCard
                label="Sales Rank"
                pillText={activePeriod.rank !== null ? `Rank #${activePeriod.rank}` : "Unranked"}
                pillTone="accent"
                progress={salesShare}
                strokeVar="var(--seller-ink)"
                centerPrimary={activePeriod.rank !== null ? `#${activePeriod.rank}` : "—"}
                centerSecondary={`${activePeriod.completedOrders} orders`}
                sublabel={etb(activePeriod.netSalesMinor)}
                footer="Delivered net sales (EAT)"
              />

              <CircularGaugeCard
                label="Fulfilment"
                pillText={`${activePeriod.fulfilledOrders}/${activePeriod.acceptedOrders}`}
                pillTone="info"
                progress={fulfilmentRatio}
                strokeVar="var(--seller-info)"
                centerPrimary={`${activePeriod.fulfilmentRatePct}%`}
                centerSecondary="Fulfilled"
                sublabel={`${activePeriod.fulfilmentRatePct}% on-track`}
                footer="Accepted orders fulfilled"
              />

              <CircularGaugeCard
                label="Buyer Rating"
                pillText="Separate"
                pillTone="dark"
                progress={ratingRatio}
                strokeVar="var(--seller-accent)"
                centerPrimary={
                  activePeriod.ratingAvg !== null ? activePeriod.ratingAvg.toFixed(1) : "New"
                }
                centerSecondary={
                  activePeriod.ratingAvg !== null ? "out of 5.0" : `${activePeriod.ratingCount} reviews`
                }
                sublabel={
                  activePeriod.ratingAvg !== null
                    ? `${activePeriod.ratingCount} verified review(s)`
                    : t("card.notEnoughReviews")
                }
                footer={`Shown after ${perf.minCountToShowRating} verified reviews`}
              />
            </div>

            {activePeriod.scoreBreakdown && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 py-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-[var(--seller-ink)]">
                  <Star
                    className="h-3.5 w-3.5 fill-[var(--seller-accent)] text-[var(--seller-accent)]"
                    aria-hidden="true"
                  />
                  <span>
                    Score Breakdown {activePeriod.scoreBreakdown.provisional ? "(Provisional)" : ""}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">
                    Sales 70%: {activePeriod.scoreBreakdown.salesPercentile ?? 0}
                  </Badge>
                  <Badge tone="accent">
                    Fulfilment 20%: {activePeriod.scoreBreakdown.fulfilmentRate ?? 0}
                  </Badge>
                  <Badge tone="warning">
                    Feedback 10%:{" "}
                    {activePeriod.scoreBreakdown.buyerFeedback !== null &&
                    activePeriod.scoreBreakdown.buyerFeedback !== undefined
                      ? activePeriod.scoreBreakdown.buyerFeedback
                      : "Omitted"}
                  </Badge>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
