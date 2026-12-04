"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import type { CategoryItem, ProductSortOption } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface ShopFiltersProps {
  categories: CategoryItem[];
  cities: string[];
  current: {
    q: string;
    category: string;
    city: string;
    minEtb: string;
    maxEtb: string;
    inStock: boolean;
    sort: ProductSortOption;
  };
}

function FilterFields({ categories, cities, current }: ShopFiltersProps) {
  return (
    <div className="space-y-4">
      {current.q && <input type="hidden" name="q" value={current.q} />}

      <div>
        <label
          htmlFor="filter-category"
          className="block text-xs font-semibold text-[var(--charcoal)]"
        >
          {t("seller.productCategoryLabel")}
        </label>
        <select
          id="filter-category"
          name="category"
          defaultValue={current.category}
          className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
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
        <label htmlFor="filter-city" className="block text-xs font-semibold text-[var(--charcoal)]">
          {t("shop.cityLabel")}
        </label>
        <select
          id="filter-city"
          name="city"
          defaultValue={current.city}
          className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
        >
          <option value="">{t("shop.allCities")}</option>
          {cities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label
            htmlFor="filter-min-etb"
            className="block text-xs font-semibold text-[var(--charcoal)]"
          >
            {t("shop.minPriceLabel")}
          </label>
          <input
            id="filter-min-etb"
            name="minEtb"
            type="number"
            min={0}
            step={1}
            defaultValue={current.minEtb}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="filter-max-etb"
            className="block text-xs font-semibold text-[var(--charcoal)]"
          >
            {t("shop.maxPriceLabel")}
          </label>
          <input
            id="filter-max-etb"
            name="maxEtb"
            type="number"
            min={0}
            step={1}
            defaultValue={current.maxEtb}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor="filter-sort" className="block text-xs font-semibold text-[var(--charcoal)]">
          {t("shop.sortLabel")}
        </label>
        <select
          id="filter-sort"
          name="sort"
          defaultValue={current.sort}
          className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
        >
          <option value="newest">{t("shop.sortNewest")}</option>
          <option value="best_selling">{t("shop.sortBestSelling")}</option>
          <option value="top_rated">{t("shop.sortTopRated")}</option>
          <option value="price_asc">{t("shop.sortPriceAsc")}</option>
          <option value="price_desc">{t("shop.sortPriceDesc")}</option>
          <option value="title_asc">{t("shop.sortTitleAsc")}</option>
        </select>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--charcoal)]">
        <input
          type="checkbox"
          name="inStock"
          value="true"
          defaultChecked={current.inStock}
          className="h-4 w-4 accent-[var(--clay)]"
        />
        <span>{t("shop.inStockOnly")}</span>
      </label>

      <div className="flex flex-col gap-2 pt-2">
        <Button type="submit" className="w-full">
          {t("shop.applyFilters")}
        </Button>
        <Link
          href="/shop"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full")}
        >
          {t("shop.clearFilters")}
        </Link>
      </div>
    </div>
  );
}

export function ShopFilters(props: ShopFiltersProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetOpen]);

  return (
    <>
      {/* Mobile sheet trigger */}
      <div className="md:hidden">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setSheetOpen(true)}
          className="w-full sm:w-auto"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>{t("shop.filtersButton")}</span>
        </Button>

        {sheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("shop.filtersButton")}
            className="fixed inset-0 z-50 flex justify-end bg-black/40"
          >
            <div className="h-full w-full max-w-xs overflow-y-auto bg-[var(--offwhite)] p-5 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--sand-dark)] pb-3">
                <p className="text-base font-bold text-[var(--charcoal)]">
                  {t("shop.filtersButton")}
                </p>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setSheetOpen(false)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <form action="/shop" method="get" className="mt-4">
                <FilterFields {...props} />
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Desktop filter sidebar */}
      <aside className="hidden w-64 shrink-0 md:block">
        <form
          action="/shop"
          method="get"
          className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5"
        >
          <FilterFields {...props} />
        </form>
      </aside>
    </>
  );
}
