"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  LayoutGrid,
  List,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { SafeMediaImage } from "@/components/ui/safe-media-image";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminProductDto, AdminProductListDto, ProductStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatCommissionPercent } from "@/lib/money";
import { cn } from "@/lib/utils";

type ViewMode = "grid" | "list";

const STATUS_OPTIONS: Array<{ value: ProductStatus | ""; label: string }> = [
  { value: "", label: t("admin.filterAllStatuses") },
  { value: "PENDING_REVIEW", label: "Pending Review" },
  { value: "PUBLISHED", label: "Published" },
  { value: "REJECTED", label: "Rejected" },
  { value: "PAUSED", label: "Paused" },
  { value: "DRAFT", label: "Draft" },
];

function productStatusStyles(status: ProductStatus): {
  pill: string;
  label: string;
} {
  switch (status) {
    case "PUBLISHED":
      return {
        pill: "bg-[var(--green-strong)] text-white",
        label: "Published",
      };
    case "PENDING_REVIEW":
      return {
        pill: "bg-[var(--gold)] text-[var(--charcoal)]",
        label: "Pending",
      };
    case "REJECTED":
      return {
        pill: "bg-[var(--danger)] text-white",
        label: "Rejected",
      };
    case "PAUSED":
      return {
        pill: "bg-[var(--charcoal)] text-white",
        label: "Paused",
      };
    case "DRAFT":
    default:
      return {
        pill: "bg-[var(--offwhite)]/95 text-[var(--charcoal)] border border-[var(--sand-dark)]",
        label: "Draft",
      };
  }
}

export function ProductsModerationQueue() {
  const [products, setProducts] = useState<AdminProductDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<ProductStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [view, setView] = useState<ViewMode>("grid");
  const [activeProduct, setActiveProduct] = useState<AdminProductDto | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "100");
      const data = await apiFetch<AdminProductListDto>(
        `/api/v1/admin/products?${params.toString()}`
      );
      setProducts(data.items);
      setTotal(data.total);
      setActiveProduct((prev) =>
        prev ? data.items.find((item) => item.id === prev.id) ?? null : null
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load product listings.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (!activeProduct) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveProduct(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeProduct]);

  async function moderate(product: AdminProductDto, decision: "APPROVE" | "REJECT" | "PAUSE") {
    const reason = (reasons[product.id] ?? "").trim();
    if (decision !== "APPROVE" && !reason) {
      setError("Enter a moderation reason before rejecting or pausing a listing.");
      return;
    }
    setBusyId(product.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<AdminProductDto>(`/api/v1/admin/products/${product.id}/moderation`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      setReasons((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      const productMsg = `Updated "${product.title}" (${decision.toLowerCase()}).`;
      setNotice(productMsg);
      showActionToast({
        dedupeKey: `admin-product-${product.id}`,
        title:
          decision === "APPROVE"
            ? "Product approved & published!"
            : decision === "PAUSE"
              ? "Listing paused"
              : "Listing rejected",
        message: productMsg,
        tone: decision === "APPROVE" ? "success" : "warning",
      });
      setActiveProduct(null);
      await loadProducts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Moderation update failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header matching Customer Shop + Admin Console */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sand-dark)]/80 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.productsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.productsSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-1 rounded-full border border-[var(--sand-dark)] bg-white p-1 sm:inline-flex">
            <button
              type="button"
              onClick={() => setView("grid")}
              aria-label={t("shop.viewGridAria")}
              aria-pressed={view === "grid"}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
                view === "grid"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              aria-label={t("shop.viewListAria")}
              aria-pressed={view === "list"}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
                view === "list"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadProducts()}
            disabled={loading}
          >
            <RefreshCw
              className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Customer-Shop-Style Quick Status Pills + Search Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="no-scrollbar flex flex-wrap gap-2"
          role="group"
          aria-label="Product status filter"
        >
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value || "ALL"}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                aria-pressed={active}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white"
                    : "bg-[var(--sand)] text-[var(--charcoal)] hover:bg-[var(--sand-dark)]"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <label htmlFor="product-status-filter" className="sr-only">
          {t("admin.filterAllStatuses")}
        </label>
        <select
          id="product-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ProductStatus | "")}
          className="sr-only"
        >
          <option value="">{t("admin.filterAllStatuses")}</option>
          <option value="PENDING_REVIEW">PENDING_REVIEW</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="PAUSED">PAUSED</option>
          <option value="DRAFT">DRAFT</option>
        </select>

        <div className="flex items-center gap-3 lg:w-80">
          <div className="relative flex-1">
            <label htmlFor="admin-product-search" className="sr-only">
              Search product or shop
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              id="admin-product-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search listing or shop..."
              className="h-11 w-full rounded-full border border-[var(--sand-dark)] bg-white pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear product search"
                className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--sand)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results Count Bar */}
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        <p>{t("shop.resultsCount", { total })}</p>
        {statusFilter && (
          <button
            type="button"
            onClick={() => setStatusFilter("")}
            className="text-[var(--clay-strong)] hover:underline"
          >
            {t("shop.clearFilters")}
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--green)]/35 bg-[var(--green)]/12 px-4 py-3 text-sm font-medium text-[var(--green-strong)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--green)]/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadProducts()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Product Listing Grid / List matching Customer Shop */}
      {loading ? (
        <div
          className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3"
          aria-busy="true"
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="overflow-hidden rounded-2xl border border-[var(--sand-dark)]/60 bg-white"
            >
              <div className="aspect-[4/4.3] w-full animate-pulse bg-[var(--sand)]" />
              <div className="space-y-2 p-4">
                <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--sand)]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[var(--sand)]" />
                <div className="h-8 w-full animate-pulse rounded-full bg-[var(--sand)]" />
              </div>
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center space-y-3">
          <Package className="mx-auto h-8 w-8 text-[var(--forest)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("admin.productsEmpty")}</p>
          {(statusFilter || searchQuery) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setStatusFilter("");
                setSearchQuery("");
              }}
            >
              {t("shop.clearFilters")}
            </Button>
          )}
        </div>
      ) : (
        <div
          data-testid="admin-products-grid"
          className={cn(
            view === "list"
              ? "grid grid-cols-1 gap-4"
              : "grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3"
          )}
        >
          {products.map((p) => {
            const isList = view === "list";
            const busy = busyId === p.id;
            const thumb = p.images[0]?.url;
            const statusStyle = productStatusStyles(p.status);

            return (
              <article
                key={p.id}
                className={cn(
                  "group flex min-w-0 overflow-hidden rounded-2xl border border-[var(--sand-dark)]/80 bg-white transition-all duration-200 hover:border-[var(--sand-dark)] hover:shadow-md",
                  isList ? "flex-row" : "flex-col"
                )}
              >
                {/* Product Media Box matching ProductCard */}
                <div
                  className={cn(
                    "relative shrink-0 overflow-hidden bg-[var(--sand)]",
                    isList ? "aspect-square w-32 sm:w-44" : "aspect-[4/4.3] w-full"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveProduct(p)}
                    aria-label={`Inspect ${p.title}`}
                    className="block h-full w-full text-left"
                  >
                    {thumb ? (
                      <SafeMediaImage
                        src={thumb}
                        alt={p.images[0]?.alt ?? p.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none"
                        fallback={
                          <div className="surface-atelier flex h-full w-full flex-col items-center justify-center p-3 text-center">
                            <span className="font-display text-xs font-medium text-[var(--muted)]">
                              {p.categoryName}
                            </span>
                          </div>
                        }
                      />
                    ) : (
                      <div className="surface-atelier flex h-full w-full flex-col items-center justify-center p-3 text-center">
                        <span className="font-display text-xs font-medium text-[var(--muted)]">
                          {p.categoryName}
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Status Pill (top-right) */}
                  <span
                    className={cn(
                      "absolute top-2 right-2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-2xs",
                      statusStyle.pill
                    )}
                  >
                    {statusStyle.label}
                  </span>

                  {/* Stock Pill (bottom-left matching ProductCard) */}
                  {p.stock === 0 ? (
                    <span className="absolute bottom-2 left-2 rounded-full bg-[var(--charcoal)]/92 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      {t("card.outOfStock")}
                    </span>
                  ) : (
                    <span className="absolute bottom-2 left-2 rounded-full bg-[var(--offwhite)]/92 px-2.5 py-0.5 text-[11px] font-medium text-[var(--charcoal)] backdrop-blur-sm tabular-nums">
                      {p.stock} in stock
                      {p.leadTimeDays ? ` · ~${p.leadTimeDays}d` : ""}
                    </span>
                  )}
                </div>

                {/* Card Body matching ProductCard */}
                <div
                  className={cn(
                    "flex min-w-0 flex-1 flex-col justify-between",
                    isList ? "p-4 sm:p-5" : "p-3 sm:p-4"
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-[var(--clay-strong)]">
                      {p.categoryName}
                    </p>

                    <button
                      type="button"
                      onClick={() => setActiveProduct(p)}
                      className="mt-0.5 block w-full text-left"
                    >
                      <h2 className="font-display line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--charcoal)] transition-colors hover:text-[var(--clay-strong)] sm:text-base">
                        {p.title}
                      </h2>
                    </button>

                    <p className="mt-1 truncate text-xs text-[var(--muted)]">
                      {p.sellerShopName}
                    </p>

                    {isList && p.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-[var(--charcoal)]/80">
                        {p.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[var(--charcoal)] tabular-nums sm:text-base">
                        {etb(p.listingPriceMinor ?? p.priceMinor)}
                        {(p.commissionMinor ?? 0) > 0 && (
                          <span className="ml-1.5 text-[11px] font-normal text-[var(--muted)]">
                            (Base {etb(p.basePriceMinor ?? p.priceMinor)} +{" "}
                            {formatCommissionPercent(p.commissionBps ?? 0)})
                          </span>
                        )}
                      </p>
                      <span className="text-[11px] text-[var(--muted)]">
                        Seller: {p.sellerStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.status !== "PUBLISHED" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void moderate(p, "APPROVE")}
                          className="flex-1"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("admin.approveProductBtn")}</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setActiveProduct(p)}
                        className="flex-1"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Moderate</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Slide-Over Moderation Inspector Drawer */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Moderate ${activeProduct.title}`}
        >
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/55 backdrop-blur-xs"
            onClick={() => setActiveProduct(null)}
            aria-hidden="true"
          />

          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="surface-atelier flex items-start justify-between gap-3 border-b border-[var(--sand-dark)] px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--clay-strong)]">
                  {activeProduct.categoryName}
                </p>
                <h2 className="mt-0.5 font-display text-lg font-semibold text-[var(--forest)]">
                  {activeProduct.title}
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  {activeProduct.sellerShopName} ·{" "}
                  {etb(activeProduct.listingPriceMinor ?? activeProduct.priceMinor)}
                  {(activeProduct.commissionMinor ?? 0) > 0 &&
                    ` (Base ${etb(activeProduct.basePriceMinor ?? activeProduct.priceMinor)} + ${formatCommissionPercent(activeProduct.commissionBps ?? 0)})`}{" "}
                  · Stock: {activeProduct.stock}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                aria-label="Close moderation drawer"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {activeProduct.images.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {activeProduct.images.slice(0, 6).map((img) => (
                    <SafeMediaImage
                      key={img.id}
                      src={img.url}
                      alt={img.alt ?? activeProduct.title}
                      className="aspect-square w-full rounded-xl border border-[var(--sand-dark)] object-cover"
                      fallback={
                        <div className="surface-atelier flex aspect-square w-full items-center justify-center rounded-xl border border-[var(--sand-dark)] text-[10px] font-medium text-[var(--muted)]">
                          No preview
                        </div>
                      }
                    />
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold",
                    productStatusStyles(activeProduct.status).pill
                  )}
                >
                  {activeProduct.status}
                </span>
                <span className="rounded-full border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3 py-1 text-xs font-medium text-[var(--charcoal)]">
                  Seller: {activeProduct.sellerStatus}
                </span>
              </div>

              {activeProduct.statusReason && (
                <div className="rounded-xl border border-[var(--gold)]/60 bg-[var(--gold)]/15 p-3 text-xs text-[var(--charcoal)]">
                  <span className="font-semibold">Previous reason:</span>{" "}
                  {activeProduct.statusReason}
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Description
                </p>
                <p className="text-sm leading-relaxed text-[var(--charcoal)]/90">
                  {activeProduct.description}
                </p>
              </div>

              {(activeProduct.materials || activeProduct.dimensions) && (
                <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/70 p-3.5 text-xs">
                  {activeProduct.materials && (
                    <div>
                      <dt className="font-semibold text-[var(--muted)]">Materials</dt>
                      <dd className="mt-0.5 text-[var(--charcoal)]">{activeProduct.materials}</dd>
                    </div>
                  )}
                  {activeProduct.dimensions && (
                    <div>
                      <dt className="font-semibold text-[var(--muted)]">Dimensions</dt>
                      <dd className="mt-0.5 text-[var(--charcoal)]">{activeProduct.dimensions}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>

            <div className="space-y-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/80 p-5">
              <div>
                <label
                  htmlFor={`product-reason-${activeProduct.id}`}
                  className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]"
                >
                  Moderation Reason
                </label>
                <input
                  id={`product-reason-${activeProduct.id}`}
                  type="text"
                  aria-label={`Moderation reason for ${activeProduct.title}`}
                  placeholder={t("admin.reasonPlaceholder")}
                  value={reasons[activeProduct.id] ?? ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [activeProduct.id]: e.target.value }))
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {activeProduct.status !== "PUBLISHED" && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === activeProduct.id}
                    onClick={() => void moderate(activeProduct, "APPROVE")}
                    className="flex-1"
                  >
                    {t("admin.approveProductBtn")}
                  </Button>
                )}

                {activeProduct.status !== "REJECTED" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busyId === activeProduct.id}
                    onClick={() => void moderate(activeProduct, "REJECT")}
                    className="flex-1"
                  >
                    {t("admin.rejectProductBtn")}
                  </Button>
                )}

                {activeProduct.status === "PUBLISHED" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busyId === activeProduct.id}
                    onClick={() => void moderate(activeProduct, "PAUSE")}
                    className="flex-1"
                  >
                    {t("admin.pauseProductBtn")}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
