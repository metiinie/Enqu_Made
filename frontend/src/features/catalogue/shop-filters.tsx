"use client";

import { useEffect, useState } from "react";
import Form from "next/form";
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
    view?: "grid" | "list";
  };
}

function buildPricePresetHref(
  current: ShopFiltersProps["current"],
  minEtb: string,
  maxEtb: string
): string {
  const next = new URLSearchParams();
  if (current.q) next.set("q", current.q);
  if (current.category) next.set("category", current.category);
  if (current.city) next.set("city", current.city);
  if (minEtb) next.set("minEtb", minEtb);
  if (maxEtb) next.set("maxEtb", maxEtb);
  if (current.inStock) next.set("inStock", "true");
  if (current.sort !== "newest") next.set("sort", current.sort);
  if (current.view === "list") next.set("view", "list");
  const qs = next.toString();
  return qs ? `/shop?${qs}` : "/shop";
}

function FilterFields({ categories, cities, current }: ShopFiltersProps) {
  const pricePresets = [
    { label: t("shop.priceUnder1500"), min: "", max: "1500" },
    { label: t("shop.price1500to3000"), min: "1500", max: "3000" },
    { label: t("shop.priceOver3000"), min: "3000", max: "" },
  ];

  return (
    <div className="space-y-4">
      {current.q && <input type="hidden" name="q" value={current.q} />}
      {current.view === "list" && <input type="hidden" name="view" value="list" />}

      <div className="space-y-2 border-b border-[var(--sand)] pb-4">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
          {t("shop.priceQuickLabel")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {pricePresets.map((preset) => {
            const active = current.minEtb === preset.min && current.maxEtb === preset.max;
            return (
              <Link
                key={preset.label}
                href={buildPricePresetHref(current, preset.min, preset.max)}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-3 text-xs font-semibold transition-colors",
                  active
                    ? "border-[var(--forest)] bg-[var(--forest)] text-white"
                    : "border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--charcoal)] hover:bg-[var(--sand)]"
                )}
              >
                {preset.label}
              </Link>
            );
          })}
        </div>
      </div>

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
        <Button type="submit" variant="forest" className="w-full rounded-full">
          {t("shop.applyFilters")}
        </Button>
        <Link
          href="/shop"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full rounded-full")}
        >
          {t("shop.clearFilters")}
        </Link>
      </div>
    </div>
  );
}

export function ShopFilters(props: ShopFiltersProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeCount = [
    Boolean(props.current.category),
    Boolean(props.current.city),
    Boolean(props.current.minEtb),
    Boolean(props.current.maxEtb),
    props.current.inStock,
  ].filter(Boolean).length;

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
          size="sm"
          onClick={() => setSheetOpen(true)}
          className="min-h-11 rounded-full px-4"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>{t("shop.filtersButton")}</span>
          {activeCount > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--clay)] px-1.5 text-[11px] font-bold text-white tabular-nums">
              {activeCount}
            </span>
          )}
        </Button>

        {sheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("shop.filtersButton")}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSheetOpen(false);
            }}
            className="fixed inset-0 z-50 flex justify-end bg-[var(--charcoal)]/45 backdrop-blur-[1px]"
          >
            <div className="h-full w-full max-w-xs overflow-y-auto bg-[var(--offwhite)] p-5 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--sand-dark)] pb-3">
                <p className="font-display text-lg font-semibold text-[var(--charcoal)]">
                  {t("shop.filtersButton")}
                </p>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setSheetOpen(false)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <Form action="/shop" onSubmit={() => setSheetOpen(false)} className="mt-4">
                <FilterFields {...props} />
              </Form>
            </div>
          </div>
        )}
      </div>

      {/* Desktop filter sidebar */}
      <aside className="hidden w-60 shrink-0 md:block lg:sticky lg:top-36">
        <Form
          action="/shop"
          className="rounded-2xl border border-[var(--sand-dark)]/80 bg-white p-5"
        >
          <FilterFields {...props} />
        </Form>
      </aside>
    </>
  );
}
