import { Suspense } from "react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Award, MapPin, Star } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ServerLoadError } from "@/components/ui/server-load-error";
import { ArtisanCard } from "@/features/artisans/artisan-card";
import type {
  CategoryItem,
  LeaderboardDto,
  PublicArtisanSummaryDto,
  RankPeriod,
} from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata: Metadata = {
  title: `${t("leaderboard.title")} — ${t("brand.name")}`,
  description: t("leaderboard.subtitle"),
};

interface LeaderboardPageProps {
  searchParams: Promise<{
    period?: string;
    category?: string;
    city?: string;
  }>;
}

async function NewArtisansSection() {
  let newArtisans: PublicArtisanSummaryDto[] = [];
  try {
    newArtisans = await publicApiFetch<PublicArtisanSummaryDto[]>(
      "/api/v1/leaderboard/new-artisans",
      0
    );
  } catch {
    return null;
  }
  if (newArtisans.length === 0) return null;

  return (
    <section
      aria-labelledby="lb-new-artisans"
      className="space-y-4 border-t border-[var(--sand-dark)] pt-8"
    >
      <div>
        <h2 id="lb-new-artisans" className="text-2xl font-bold text-[var(--charcoal)]">
          {t("home.newArtisansTitle")}
        </h2>
        <p className="text-sm text-[var(--charcoal)]/75">{t("home.newArtisansSubtitle")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {newArtisans.map((artisan) => (
          <ArtisanCard key={artisan.id} artisan={artisan} variant="new-artisan" />
        ))}
      </div>
    </section>
  );
}

function NewArtisansSkeleton() {
  return (
    <section className="space-y-4 border-t border-[var(--sand-dark)] pt-8" aria-hidden="true">
      <div className="h-7 w-52 animate-pulse rounded-lg bg-[var(--sand)]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
        ))}
      </div>
    </section>
  );
}

export default async function LeaderboardPage({ searchParams }: LeaderboardPageProps) {
  const sp = await searchParams;
  const periodParam: RankPeriod =
    sp.period === "WEEK" || sp.period === "ALL_TIME" ? sp.period : "MONTH";
  const category = sp.category?.trim() || "";
  const city = sp.city?.trim() || "";

  const qs = new URLSearchParams({ period: periodParam });
  if (category) qs.set("category", category);
  if (city) qs.set("city", city);

  let board: LeaderboardDto;
  let categories: CategoryItem[];
  let cities: string[];
  try {
    [board, categories, cities] = await Promise.all([
      publicApiFetch<LeaderboardDto>(`/api/v1/leaderboard?${qs.toString()}`, 0),
      publicApiFetch<CategoryItem[]>("/api/v1/categories", 30),
      publicApiFetch<string[]>("/api/v1/catalogue/locations", 30),
    ]);
  } catch (err) {
    return (
      <ServerLoadError
        message={err instanceof Error ? err.message : t("leaderboard.loadError")}
        actionHref="/shop"
        actionLabel={t("home.exploreShop")}
      />
    );
  }

  function buildHref(overrides: { period?: RankPeriod; category?: string; city?: string }) {
    const nextPeriod = overrides.period ?? periodParam;
    const nextCat = overrides.category !== undefined ? overrides.category : category;
    const nextCity = overrides.city !== undefined ? overrides.city : city;
    const params = new URLSearchParams({ period: nextPeriod });
    if (nextCat) params.set("category", nextCat);
    if (nextCity) params.set("city", nextCity);
    return `/leaderboard?${params.toString()}`;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-10">
      {/* Header & Transparency Link */}
      <header className="surface-atelier rounded-3xl border border-[var(--sand-dark)]/80 p-6 sm:p-10 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
              {t("home.leaderboardEyebrow")}
            </p>
            <h1 className="font-display text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
              {t("leaderboard.title")}
            </h1>
            <p className="text-sm text-[var(--muted)] sm:text-base">
              {t("leaderboard.subtitle")}
            </p>
          </div>
          <Link
            href="/how-rankings-work"
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              "rounded-full bg-white/85 px-4"
            )}
          >
            {t("footer.howRankingsWork")}
          </Link>
        </div>

        {/* EAT Period Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/85 px-4 py-3 text-xs text-[var(--charcoal)]">
          <span>
            <strong>Period window:</strong>{" "}
            {board.period === "ALL_TIME"
              ? "All-Time Marketplace History"
              : `${formatEatDate(new Date(board.periodStartEat))} – ${board.periodEndEat ? formatEatDate(new Date(board.periodEndEat)) : "Present"
              }`}
          </span>
          <span>
            Time zone: <strong>{board.timezone} (EAT, UTC+3)</strong> · Sales rank and star ratings
            are strictly separate indicators.
          </span>
        </div>
      </header>

      {/* Period Tabs & Category / City Filters */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Ranking period" className="flex flex-wrap gap-2">
          {(
            [
              { key: "WEEK" as const, label: t("leaderboard.periodWeek") },
              { key: "MONTH" as const, label: t("leaderboard.periodMonth") },
              { key: "ALL_TIME" as const, label: t("leaderboard.periodAllTime") },
            ] as const
          ).map((tab) => {
            const active = periodParam === tab.key;
            return (
              <Link
                key={tab.key}
                href={buildHref({ period: tab.key })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white"
                    : "bg-[var(--sand)] text-[var(--charcoal)] hover:bg-[var(--sand-dark)]"
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <Form action="/leaderboard" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="period" value={periodParam} />
          <select
            name="category"
            defaultValue={category}
            aria-label="Filter by craft category"
            className="h-11 rounded-lg border border-[var(--sand-dark)] bg-white px-3 text-sm"
          >
            <option value="">{t("shop.allCategories")}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            name="city"
            defaultValue={city}
            aria-label="Filter by artisan city"
            className="h-11 rounded-lg border border-[var(--sand-dark)] bg-white px-3 text-sm"
          >
            <option value="">{t("shop.allCities")}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            {t("shop.applyFilters")}
          </button>
        </Form>
      </div>

      {/* Ranked Leaderboard */}
      {board.entries.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center">
          <p className="text-sm text-[var(--charcoal)]/75">{t("leaderboard.empty")}</p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (360px safe, zero horizontal overflow) */}
          <div className="space-y-4 md:hidden">
            {board.entries.map((entry) => (
              <article
                key={entry.sellerId}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-sm font-bold text-[var(--charcoal)]">
                      #{entry.rank}
                    </span>
                    <div>
                      <Link
                        href={`/artisans/${entry.slug}`}
                        className="font-bold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                      >
                        {entry.shopName}
                      </Link>
                      <p className="inline-flex items-center gap-1 text-xs text-[var(--charcoal)]/70">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {entry.city}
                      </p>
                    </div>
                  </div>
                </div>

                {entry.badges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {entry.badges.map((b) => (
                      <span
                        key={b}
                        title={t(`badgeTooltip.${b}`)}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]"
                      >
                        <Award className="h-3 w-3" aria-hidden="true" />
                        {t(`badge.${b}`)}
                      </span>
                    ))}
                  </div>
                )}

                {/* Explicitly separated Sales Volume vs Customer Rating */}
                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[var(--offwhite)] p-3 text-xs">
                  <div>
                    <dt className="font-semibold text-[var(--charcoal)]/65">
                      {t("leaderboard.salesHeader")}
                    </dt>
                    <dd className="mt-0.5 font-bold text-[var(--charcoal)]">
                      {typeof entry.exactNetSalesMinor === "number"
                        ? etb(entry.exactNetSalesMinor)
                        : entry.salesBandLabel}
                    </dd>
                    <dd className="text-[var(--charcoal)]/65">
                      {entry.completedOrders} delivered order(s)
                    </dd>
                  </div>

                  <div className="border-l border-[var(--sand-dark)] pl-3">
                    <dt className="font-semibold text-[var(--charcoal)]/65">
                      {t("leaderboard.ratingHeader")}
                    </dt>
                    <dd className="mt-0.5 font-bold text-[var(--charcoal)]">
                      {entry.ratingAvg !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <Star
                            className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
                            aria-hidden="true"
                          />
                          {entry.ratingAvg.toFixed(1)} ({entry.ratingCount})
                        </span>
                      ) : (
                        <span className="font-normal text-[var(--charcoal)]/70">
                          {t("card.notEnoughReviews")}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                <Link
                  href={`/artisans/${entry.slug}`}
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "w-full")}
                >
                  {t("card.viewShop")}
                </Link>
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--sand-dark)] bg-[var(--sand)]/50 text-xs uppercase text-[var(--charcoal)]/75">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Artisan & Craft</th>
                  <th className="px-4 py-3">{t("leaderboard.salesHeader")}</th>
                  <th className="px-4 py-3">{t("leaderboard.ratingHeader")}</th>
                  {board.scoreEnabled && <th className="px-4 py-3">Seller Performance</th>}
                  <th className="px-4 py-3 text-right">Shop</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sand)]">
                {board.entries.map((entry) => (
                  <tr key={entry.sellerId}>
                    <td className="px-4 py-4">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--gold)] text-sm font-bold text-[var(--charcoal)]">
                        #{entry.rank}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <Link
                        href={`/artisans/${entry.slug}`}
                        className="font-bold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                      >
                        {entry.shopName}
                      </Link>
                      <p className="text-xs text-[var(--charcoal)]/70">
                        {entry.city}
                        {entry.categories.length > 0
                          ? ` · ${entry.categories.map((c) => c.name).join(", ")}`
                          : ""}
                      </p>
                      {entry.badges.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {entry.badges.map((b) => (
                            <span
                              key={b}
                              title={t(`badgeTooltip.${b}`)}
                              className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]"
                            >
                              <Award className="h-3 w-3" aria-hidden="true" />
                              {t(`badge.${b}`)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-bold text-[var(--charcoal)]">
                        {typeof entry.exactNetSalesMinor === "number"
                          ? etb(entry.exactNetSalesMinor)
                          : entry.salesBandLabel}
                      </p>
                      <p className="text-xs text-[var(--charcoal)]/65">
                        {entry.completedOrders} completed order(s)
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      {entry.ratingAvg !== null ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--charcoal)]">
                          <Star
                            className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                            aria-hidden="true"
                          />
                          {entry.ratingAvg.toFixed(1)} ({entry.ratingCount} verified)
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--charcoal)]/70">
                          {t("card.notEnoughReviews")}
                        </span>
                      )}
                    </td>
                    {board.scoreEnabled && (
                      <td className="px-4 py-4 font-semibold text-[var(--charcoal)]">
                        {entry.performanceScore !== null
                          ? `${entry.performanceScore.toFixed(1)} / 100`
                          : "—"}
                      </td>
                    )}
                    <td className="px-4 py-4 text-right">
                      <Link
                        href={`/artisans/${entry.slug}`}
                        className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                      >
                        {t("card.viewShop")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Welcoming New Artisans Area (streamed independently so leaderboard paints immediately) */}
      <Suspense fallback={<NewArtisansSkeleton />}>
        <NewArtisansSection />
      </Suspense>
    </div>
  );
}
