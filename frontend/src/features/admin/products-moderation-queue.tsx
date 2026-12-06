"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Tag,
  X,
} from "lucide-react";

import { Badge, Count, Meter, Row } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminProductDto,
  AdminProductListDto,
  AdminReportsDto,
  ProductStatus,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

const PRODUCT_STATUS_OPTIONS: Array<{ value: ProductStatus | ""; label: string }> = [
  { value: "", label: t("admin.filterAllStatuses") },
  { value: "PENDING_REVIEW", label: "Pending Review" },
  { value: "PUBLISHED", label: "Published" },
  { value: "REJECTED", label: "Rejected" },
  { value: "PAUSED", label: "Paused" },
  { value: "DRAFT", label: "Draft" },
];

function productBadgeTone(
  status: ProductStatus
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "PUBLISHED":
      return "success";
    case "PENDING_REVIEW":
      return "warning";
    case "REJECTED":
      return "danger";
    default:
      return "neutral";
  }
}

export function ProductsModerationQueue() {
  const [products, setProducts] = useState<AdminProductDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<ProductStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "100");

      const [productsData, reportsData] = await Promise.all([
        apiFetch<AdminProductListDto>(`/api/v1/admin/products?${params.toString()}`),
        apiFetch<AdminReportsDto>("/api/v1/admin/reports").catch(() => null),
      ]);
      setProducts(productsData.items);
      setTotal(productsData.total);
      if (reportsData) setReports(reportsData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load product listings.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function moderate(productId: string, decision: "APPROVE" | "REJECT" | "PAUSE") {
    const reason = (reasons[productId] ?? "").trim();
    if (decision !== "APPROVE" && !reason) {
      setError("Enter a moderation reason before rejecting or pausing a listing.");
      return;
    }
    setBusyId(productId);
    setError(null);
    try {
      await apiFetch<AdminProductDto>(`/api/v1/admin/products/${productId}/moderation`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      setReasons((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      await loadProducts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Moderation update failed.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingReviewCount = products.filter((p) => p.status === "PENDING_REVIEW").length;
  const publishedCount =
    reports?.publishedProductsCount ??
    products.filter((p) => p.status === "PUBLISHED").length;
  const inStockCount = products.filter((p) => p.stock > 0).length;
  const stockCoverage = products.length > 0 ? inStockCount / products.length : 0;

  return (
    <div className="enku-stage enku-admin-stage space-y-6">
      {/* Executive Command Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.productsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.productsSubtitle")}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            {t("admin.navOverview")}
          </Link>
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

      {/* StageShow Ruled-Bento Telemetry & Filter Window */}
      <section className="enku-admin-window">
        <div className="enku-admin-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-admin-window__dots" aria-hidden="true">
              <span className="enku-admin-window__dot" />
              <span className="enku-admin-window__dot" />
              <span className="enku-admin-window__dot" />
            </span>
            <ShoppingBag className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--charcoal)]">
              Enku Made · Handmade Catalogue &amp; Moderation Console
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={pendingReviewCount > 0 ? "warning" : "success"}>
              {pendingReviewCount > 0
                ? `${pendingReviewCount} awaiting review`
                : "Queue clear"}
            </Badge>
            <Badge tone="neutral">{total} matching</Badge>
          </div>
        </div>

        <div className="enku-admin-bento rounded-none border-0 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter("PENDING_REVIEW")}
            className="enku-admin-bento__cell text-left transition-colors hover:bg-[var(--offwhite)]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Pending Review
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
              <Count value={pendingReviewCount} duration={360} />
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {pendingReviewCount > 0
                ? "Click to filter pending submissions"
                : "No pending listings in view"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("PUBLISHED")}
            className="enku-admin-bento__cell text-left transition-colors hover:bg-[var(--offwhite)]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Published Listings
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
              <Count value={publishedCount} duration={360} />
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">Live handmade marketplace pieces</p>
          </button>

          <div className="enku-admin-bento__cell enku-admin-bento__cell--tint">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              In-Stock Ratio
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
              {inStockCount}/{products.length}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Meter value={stockCoverage} tone="success" className="h-1.5 flex-1" />
              <span className="text-[11px] font-semibold text-[var(--muted)] tabular-nums">
                {Math.round(stockCoverage * 100)}%
              </span>
            </div>
          </div>

          <div className="enku-admin-bento__cell enku-admin-bento__cell--forest">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
              Current View
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              <Count value={products.length} duration={360} />
            </p>
            <p className="mt-1 text-xs text-white/75">
              Filter: {statusFilter || t("admin.filterAllStatuses")}
            </p>
          </div>
        </div>

        {/* Status Pills & Search Toolbar */}
        <div className="flex flex-col gap-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/70 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="no-scrollbar flex flex-wrap gap-1.5"
            role="group"
            aria-label="Product status filter"
          >
            {PRODUCT_STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  aria-pressed={active}
                  className={cn(
                    "min-h-11 rounded-full px-3.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--forest)] text-white shadow-xs"
                      : "border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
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

          <div className="relative w-full lg:max-w-xs">
            <label htmlFor="product-search" className="sr-only">
              Search product title, shop, or materials
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              id="product-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search listing or artisan shop..."
              className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear product search"
                className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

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

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="enku-admin-window h-64 animate-pulse bg-[var(--sand)]/60"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <section className="enku-admin-window">
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2.5">
              <span className="enku-admin-window__dots" aria-hidden="true">
                <span className="enku-admin-window__dot" />
                <span className="enku-admin-window__dot" />
                <span className="enku-admin-window__dot" />
              </span>
              <span className="text-xs font-semibold text-[var(--muted)]">
                Moderation Queue
              </span>
            </div>
            <Badge tone="neutral">0 results</Badge>
          </div>
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--forest)]/10 text-[var(--forest)]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-[var(--charcoal)]">
              {t("admin.productsEmpty")}
            </p>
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
                Show all listings
              </Button>
            )}
          </div>
        </section>
      ) : (
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {products.map((p) => {
            const busy = busyId === p.id;
            const thumb = p.images[0]?.url;

            return (
              <li
                key={p.id}
                className="enku-admin-window flex flex-col justify-between bg-white"
              >
                <div>
                  {/* Unified StageShow Chrome Header */}
                  <div className="enku-admin-window__chrome">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="enku-admin-window__dots" aria-hidden="true">
                        <span className="enku-admin-window__dot" />
                        <span className="enku-admin-window__dot" />
                        <span className="enku-admin-window__dot" />
                      </span>
                      <span className="inline-flex items-center gap-1 truncate text-xs text-[var(--muted)]">
                        <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{p.categoryName}</span>
                      </span>
                    </div>

                    <Badge tone={productBadgeTone(p.status)}>{p.status}</Badge>
                  </div>

                  {/* Unified Card Body */}
                  <div className="space-y-4 p-5">
                    <Row
                      pad={0}
                      lead={
                        thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumb}
                            alt={p.images[0]?.alt ?? p.title}
                            className="h-14 w-14 rounded-xl border border-[var(--sand-dark)] object-cover"
                          />
                        ) : (
                          <span className="flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--forest)]">
                            <Package className="h-5 w-5" aria-hidden="true" />
                          </span>
                        )
                      }
                      title={
                        <h2 className="truncate font-display text-lg font-semibold text-[var(--forest)]">
                          {p.title}
                        </h2>
                      }
                      subtitle={
                        <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
                          <Store className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                          <span className="font-medium text-[var(--charcoal)]">
                            {p.sellerShopName}
                          </span>
                          <span>({p.sellerStatus})</span>
                        </span>
                      }
                      meta={
                        <span className="font-display text-sm font-bold text-[var(--charcoal)] tabular-nums">
                          {etb(p.priceMinor)}
                        </span>
                      }
                    />

                    <p className="line-clamp-2 text-sm leading-relaxed text-[var(--charcoal)]/85">
                      {p.description}
                    </p>

                    {p.statusReason && (
                      <div className="rounded-xl border border-[var(--gold)]/60 bg-[var(--gold)]/12 px-3.5 py-2 text-xs text-[var(--charcoal)]">
                        <span className="font-semibold">Moderation note:</span> {p.statusReason}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={p.stock > 0 ? "success" : "danger"}>
                        {p.stock > 0 ? `${p.stock} in stock` : "Out of stock"}
                      </Badge>
                      {p.materials && <Badge tone="neutral">{p.materials}</Badge>}
                      {p.leadTimeDays ? (
                        <Badge tone="neutral">Lead ~{p.leadTimeDays}d</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Unified Card Footer */}
                <div className="space-y-3 border-t border-[var(--sand-dark)]/60 p-5">
                  <div>
                    <label
                      htmlFor={`product-note-${p.id}`}
                      className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]"
                    >
                      Moderation Reason
                    </label>
                    <input
                      id={`product-note-${p.id}`}
                      type="text"
                      aria-label={`Moderation reason for ${p.title}`}
                      placeholder={t("admin.reasonPlaceholder")}
                      value={reasons[p.id] ?? ""}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {p.status !== "PUBLISHED" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void moderate(p.id, "APPROVE")}
                      >
                        {t("admin.approveProductBtn")}
                      </Button>
                    )}

                    {p.status !== "REJECTED" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => void moderate(p.id, "REJECT")}
                      >
                        {t("admin.rejectProductBtn")}
                      </Button>
                    )}

                    {p.status === "PUBLISHED" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void moderate(p.id, "PAUSE")}
                      >
                        {t("admin.pauseProductBtn")}
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
