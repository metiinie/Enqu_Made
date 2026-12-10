import { Suspense } from "react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import { ArtisanCard } from "@/features/artisans/artisan-card";
import type { CategoryItem, PublicArtisanSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata: Metadata = {
  title: `${t("artisans.title")} — ${t("brand.name")}`,
  description: t("artisans.subtitle"),
};

interface ArtisansPageProps {
  searchParams: Promise<{ q?: string; category?: string; city?: string }>;
}

async function ArtisansResults({ queryString }: { queryString: string }) {
  let artisans: PublicArtisanSummaryDto[] = [];
  let loadError: string | null = null;
  try {
    artisans = await publicApiFetch<PublicArtisanSummaryDto[]>(
      `/api/v1/artisans${queryString ? `?${queryString}` : ""}`,
      0
    );
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Unable to load artisans.";
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 text-sm text-[var(--danger)]"
      >
        {t("common.errorPrefix")} {loadError}
      </div>
    );
  }
  if (artisans.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
        <p className="text-sm text-[var(--charcoal)]/75">{t("artisans.empty")}</p>
        <Link href="/artisans" className={cn(buttonVariants({ variant: "secondary" }))}>
          {t("shop.clearFilters")}
        </Link>
      </div>
    );
  }
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {artisans.map((artisan) => (
        <ArtisanCard key={artisan.id} artisan={artisan} />
      ))}
    </div>
  );
}

function ArtisansResultsSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <div key={n} className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]" />
      ))}
    </div>
  );
}

export default async function ArtisansDirectoryPage({ searchParams }: ArtisansPageProps) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "").trim();
  const city = (sp.city ?? "").trim();

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  if (city) params.set("city", city);
  const queryString = params.toString();

  const [catsRes, locsRes] = await Promise.allSettled([
    publicApiFetch<CategoryItem[]>("/api/v1/categories", 30),
    publicApiFetch<string[]>("/api/v1/catalogue/locations", 30),
  ]);
  const categories = catsRes.status === "fulfilled" ? catsRes.value : [];
  const cities = locsRes.status === "fulfilled" ? locsRes.value : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-6">
      <header className="surface-atelier rounded-3xl border border-[var(--sand-dark)]/80 p-6 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("home.makersEyebrow")}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {t("artisans.title")}
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-[var(--muted)]">{t("artisans.subtitle")}</p>
      </header>

      {/* Search & filter bar */}
      <Form
        action="/artisans"
        className="grid gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4 sm:grid-cols-4"
      >
        <div>
          <label htmlFor="artisan-q" className="sr-only">
            Search artisans
          </label>
          <input
            id="artisan-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search shop or story..."
            className="h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>

        <div>
          <label htmlFor="artisan-cat" className="sr-only">
            {t("shop.allCategories")}
          </label>
          <select
            id="artisan-cat"
            name="category"
            defaultValue={category}
            className="h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          >
            <option value="">{t("shop.allCategories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="artisan-city" className="sr-only">
            {t("shop.allCities")}
          </label>
          <select
            id="artisan-city"
            name="city"
            defaultValue={city}
            className="h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          >
            <option value="">{t("shop.allCities")}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <Button type="submit">{t("shop.applyFilters")}</Button>
      </Form>

      <Suspense key={queryString} fallback={<ArtisansResultsSkeleton />}>
        <ArtisansResults queryString={queryString} />
      </Suspense>
    </div>
  );
}
