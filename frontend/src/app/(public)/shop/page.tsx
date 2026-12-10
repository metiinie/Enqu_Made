import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, List } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ProductCard } from "@/features/catalogue/product-card";
import { ShopFilters } from "@/features/catalogue/shop-filters";
import { ShopRetryButton } from "@/features/catalogue/shop-retry-button";
import type { CategoryItem, ProductSortOption, PublicProductListDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { parseEtbToMinor } from "@/lib/money";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata: Metadata = {
  title: `${t("shop.title")} — ${t("brand.name")}`,
  description: t("shop.subtitle"),
};

const PAGE_SIZE = 12;
const VALID_SORTS: readonly ProductSortOption[] = [
  "newest",
  "price_asc",
  "price_desc",
  "title_asc",
  "top_rated",
  "best_selling",
];

interface ShopPageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    city?: string;
    minEtb?: string;
    maxEtb?: string;
    inStock?: string;
    sort?: string;
    page?: string;
    view?: string;
  }>;
}

function safeMinor(raw: string | undefined): number | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    return parseEtbToMinor(raw);
  } catch {
    return undefined;
  }
}

export default async function ShopPage({ searchParams }: ShopPageProps) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "").trim();
  const city = (sp.city ?? "").trim();
  const minEtb = (sp.minEtb ?? "").trim();
  const maxEtb = (sp.maxEtb ?? "").trim();
  const inStock = sp.inStock === "true";
  const view: "grid" | "list" = sp.view === "list" ? "list" : "grid";
  const sort: ProductSortOption = VALID_SORTS.includes(sp.sort as ProductSortOption)
    ? (sp.sort as ProductSortOption)
    : "newest";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;

  const apiParams = new URLSearchParams();
  if (q) apiParams.set("q", q);
  if (category) apiParams.set("category", category);
  if (city) apiParams.set("city", city);
  const minMinor = safeMinor(minEtb);
  const maxMinor = safeMinor(maxEtb);
  if (minMinor !== undefined) apiParams.set("minPriceMinor", String(minMinor));
  if (maxMinor !== undefined) apiParams.set("maxPriceMinor", String(maxMinor));
  if (inStock) apiParams.set("inStock", "true");
  apiParams.set("sort", sort);
  apiParams.set("limit", String(PAGE_SIZE));
  apiParams.set("offset", String(offset));

  let categories: CategoryItem[] = [];
  let cities: string[] = [];

  try {
    const [catsRes, locsRes] = await Promise.allSettled([
      publicApiFetch<CategoryItem[]>("/api/v1/categories", 30),
      publicApiFetch<string[]>("/api/v1/catalogue/locations", 30),
    ]);
    categories = catsRes.status === "fulfilled" ? catsRes.value : [];
    cities = locsRes.status === "fulfilled" ? locsRes.value : [];
  } catch {
    categories = [];
    cities = [];
  }

  function buildPageHref(targetPage: number, overrideView?: "grid" | "list"): string {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (category) next.set("category", category);
    if (city) next.set("city", city);
    if (minEtb) next.set("minEtb", minEtb);
    if (maxEtb) next.set("maxEtb", maxEtb);
    if (inStock) next.set("inStock", "true");
    if (sort !== "newest") next.set("sort", sort);
    const effectiveView = overrideView ?? view;
    if (effectiveView === "list") next.set("view", "list");
    if (targetPage > 1) next.set("page", String(targetPage));
    const qs = next.toString();
    return qs ? `/shop?${qs}` : "/shop";
  }

  function buildFilterHref(
    omit: Partial<Record<"q" | "category" | "city" | "minEtb" | "maxEtb" | "inStock", boolean>>
  ): string {
    const next = new URLSearchParams();
    if (q && !omit.q) next.set("q", q);
    if (category && !omit.category) next.set("category", category);
    if (city && !omit.city) next.set("city", city);
    if (minEtb && !omit.minEtb) next.set("minEtb", minEtb);
    if (maxEtb && !omit.maxEtb) next.set("maxEtb", maxEtb);
    if (inStock && !omit.inStock) next.set("inStock", "true");
    if (sort !== "newest") next.set("sort", sort);
    if (view === "list") next.set("view", "list");
    const qs = next.toString();
    return qs ? `/shop?${qs}` : "/shop";
  }

  const activeCategoryName = categories.find((c) => c.slug === category)?.name ?? category;
  const activeChips: Array<{ key: string; label: string; href: string }> = [];
  if (q) activeChips.push({ key: "q", label: `"${q}"`, href: buildFilterHref({ q: true }) });
  if (category) {
    activeChips.push({
      key: "category",
      label: activeCategoryName,
      href: buildFilterHref({ category: true }),
    });
  }
  if (city) activeChips.push({ key: "city", label: city, href: buildFilterHref({ city: true }) });
  if (minEtb) {
    activeChips.push({
      key: "minEtb",
      label: `≥ ETB ${minEtb}`,
      href: buildFilterHref({ minEtb: true }),
    });
  }
  if (maxEtb) {
    activeChips.push({
      key: "maxEtb",
      label: `≤ ETB ${maxEtb}`,
      href: buildFilterHref({ maxEtb: true }),
    });
  }
  if (inStock) {
    activeChips.push({
      key: "inStock",
      label: t("shop.inStockOnly"),
      href: buildFilterHref({ inStock: true }),
    });
  }

  async function ShopResults() {
    let productList: PublicProductListDto = { items: [], total: 0, limit: PAGE_SIZE, offset };
    let loadError: string | null = null;

    try {
      productList = await publicApiFetch<PublicProductListDto>(
        `/api/v1/products?${apiParams.toString()}`,
        0
      );
    } catch (err) {
      loadError = err instanceof Error ? err.message : "Unable to load catalogue.";
    }

    const hasPrev = page > 1;
    const hasNext = offset + productList.items.length < productList.total;

    return (
      <div className="min-w-0 flex-1 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              {t("shop.resultsCount", { total: productList.total })}
            </p>

            {activeChips.length > 0 && (
              <div
                aria-label={t("shop.activeFiltersLabel")}
                className="flex flex-wrap items-center gap-2"
              >
                {activeChips.map((chip) => (
                  <Link
                    key={chip.key}
                    href={chip.href}
                    aria-label={t("shop.removeFilterAria", { label: chip.label })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--sand-dark)] bg-white px-3.5 text-xs font-semibold text-[var(--charcoal)] transition-colors hover:border-[var(--clay-strong)] hover:bg-[var(--sand)]"
                  >
                    <span>{chip.label}</span>
                    <span aria-hidden="true" className="text-[var(--muted)]">
                      ×
                    </span>
                  </Link>
                ))}
                <Link
                  href="/shop"
                  className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-[var(--clay-strong)] hover:underline"
                >
                  {t("shop.clearFilters")}
                </Link>
              </div>
            )}
          </div>

          <div className="hidden items-center gap-1 rounded-full border border-[var(--sand-dark)] bg-white p-1 sm:inline-flex">
            <Link
              href={buildPageHref(page, "grid")}
              aria-label={t("shop.viewGridAria")}
              aria-current={view === "grid" ? "true" : undefined}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
                view === "grid"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href={buildPageHref(page, "list")}
              aria-label={t("shop.viewListAria")}
              aria-current={view === "list" ? "true" : undefined}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
                view === "list"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 text-sm text-[var(--danger)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p>
              {t("common.errorPrefix")} {loadError}
            </p>
            <ShopRetryButton />
          </div>
        ) : productList.items.length === 0 ? (
          <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
            <p className="text-sm text-[var(--muted)]">{t("shop.empty")}</p>
            <Link href="/shop" className={cn(buttonVariants({ variant: "secondary" }))}>
              {t("shop.clearFilters")}
            </Link>
          </div>
        ) : (
          <>
            <div
              className={cn(
                view === "list"
                  ? "grid grid-cols-1 gap-4"
                  : "grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3"
              )}
            >
              {productList.items.map((prod) => (
                <ProductCard key={prod.id} product={prod} view={view} />
              ))}
            </div>

            {(hasPrev || hasNext) && (
              <nav
                aria-label="Pagination"
                className="flex items-center justify-between border-t border-[var(--sand-dark)] pt-4"
              >
                {hasPrev ? (
                  <Link
                    href={buildPageHref(page - 1)}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                  >
                    {t("shop.prevPage")}
                  </Link>
                ) : (
                  <span />
                )}

                <span className="text-xs text-[var(--charcoal)]/75">Page {page}</span>

                {hasNext ? (
                  <Link
                    href={buildPageHref(page + 1)}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                  >
                    {t("shop.nextPage")}
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10 space-y-6">
      <header className="border-b border-[var(--sand-dark)]/80 pb-5">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("home.curatedEyebrow")}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {t("shop.title")}
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-[var(--muted)]">{t("shop.subtitle")}</p>
      </header>

      {/* Fast 1-tap category pills for mobile discovery in under 3 taps */}
      {categories.length > 0 && (
        <nav aria-label="Quick category filter" className="flex flex-wrap gap-2">
          <Link
            href={q ? `/shop?q=${encodeURIComponent(q)}` : "/shop"}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold transition-colors",
              !category
                ? "bg-[var(--forest)] text-white"
                : "bg-[var(--sand)] text-[var(--charcoal)] hover:bg-[var(--sand-dark)]"
            )}
          >
            {t("shop.allCategories")}
          </Link>
          {categories.map((cat) => {
            const active = category === cat.slug;
            const hrefParams = new URLSearchParams();
            if (q) hrefParams.set("q", q);
            hrefParams.set("category", cat.slug);
            return (
              <Link
                key={cat.id}
                href={`/shop?${hrefParams.toString()}`}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white"
                    : "bg-[var(--sand)] text-[var(--charcoal)] hover:bg-[var(--sand-dark)]"
                )}
              >
                {cat.name}
              </Link>
            );
          })}
        </nav>
      )}

      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <div className="flex items-center justify-between gap-3 md:block">
          <ShopFilters
            categories={categories}
            cities={cities}
            current={{ q, category, city, minEtb, maxEtb, inStock, sort, view }}
          />
        </div>

        <Suspense
          key={`${apiParams.toString()}:${view}`}
          fallback={
            <div className="min-w-0 flex-1 space-y-5" aria-hidden="true">
              <div className="h-5 w-36 animate-pulse rounded-lg bg-[var(--sand)]" />
              <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-72 animate-pulse rounded-2xl bg-[var(--sand)]" />
                ))}
              </div>
            </div>
          }
        >
          <ShopResults />
        </Suspense>
      </div>
    </div>
  );
}
