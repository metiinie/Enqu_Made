import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { ProductCard } from "@/features/catalogue/product-card";
import { ShopFilters } from "@/features/catalogue/shop-filters";
import type { CategoryItem, ProductSortOption, PublicProductListDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { parseEtbToMinor } from "@/lib/money";
import { publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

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
  let productList: PublicProductListDto = { items: [], total: 0, limit: PAGE_SIZE, offset };
  let loadError: string | null = null;

  try {
    const [cats, locs, prods] = await Promise.all([
      publicApiFetch<CategoryItem[]>("/api/v1/categories", 60),
      publicApiFetch<string[]>("/api/v1/catalogue/locations", 60),
      publicApiFetch<PublicProductListDto>(`/api/v1/products?${apiParams.toString()}`, 10),
    ]);
    categories = cats;
    cities = locs;
    productList = prods;
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Unable to load catalogue.";
  }

  function buildPageHref(targetPage: number): string {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (category) next.set("category", category);
    if (city) next.set("city", city);
    if (minEtb) next.set("minEtb", minEtb);
    if (maxEtb) next.set("maxEtb", maxEtb);
    if (inStock) next.set("inStock", "true");
    if (sort !== "newest") next.set("sort", sort);
    if (targetPage > 1) next.set("page", String(targetPage));
    const qs = next.toString();
    return qs ? `/shop?${qs}` : "/shop";
  }

  const hasPrev = page > 1;
  const hasNext = offset + productList.items.length < productList.total;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-[var(--charcoal)]">{t("shop.title")}</h1>
        <p className="mt-1 text-sm text-[var(--charcoal)]/75">{t("shop.subtitle")}</p>
      </div>

      {/* Fast 1-tap category pills for mobile discovery in under 3 taps */}
      {categories.length > 0 && (
        <nav aria-label="Quick category filter" className="flex flex-wrap gap-2">
          <Link
            href={q ? `/shop?q=${encodeURIComponent(q)}` : "/shop"}
            className={cn(
              "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold",
              !category
                ? "bg-[var(--clay)] text-white"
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
                  "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold",
                  active
                    ? "bg-[var(--clay)] text-white"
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
        <ShopFilters
          categories={categories}
          cities={cities}
          current={{ q, category, city, minEtb, maxEtb, inStock, sort }}
        />

        <div className="min-w-0 flex-1 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--charcoal)]/70">
            {t("shop.resultsCount", { total: productList.total })}
          </p>

          {loadError ? (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 text-sm text-[var(--danger)]"
            >
              {t("common.errorPrefix")} {loadError}
            </div>
          ) : productList.items.length === 0 ? (
            <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
              <p className="text-sm text-[var(--charcoal)]/75">{t("shop.empty")}</p>
              <Link href="/shop" className={cn(buttonVariants({ variant: "secondary" }))}>
                {t("shop.clearFilters")}
              </Link>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {productList.items.map((prod) => (
                  <ProductCard key={prod.id} product={prod} />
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
      </div>
    </div>
  );
}
