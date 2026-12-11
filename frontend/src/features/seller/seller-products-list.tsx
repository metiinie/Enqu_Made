"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Info, Package, Plus, X } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerProductDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatCommissionPercent } from "@/lib/money";
import { cn } from "@/lib/utils";

export function SellerProductsList() {
  const [products, setProducts] = useState<SellerProductDto[]>([]);
  const [filter, setFilter] = useState<"ALL" | "LOW" | "PUBLISHED" | "PENDING" | "DRAFT">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState<{
    status: string;
    slug: string | null;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const submitted = params.get("submitted");
    if (submitted) {
      setSubmittedBanner({ status: submitted, slug: params.get("slug") });
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await apiFetch<SellerProductDto[]>("/api/v1/seller/products");
      setProducts(rows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load products.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function handlePublish(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${id}/publish`, {
        method: "POST",
      });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setSubmittedBanner({ status: updated.status, slug: updated.slug });
      showActionToast({
        dedupeKey: `seller-prod-${id}`,
        title: updated.status === "PUBLISHED" ? "Product published!" : "Submitted for review",
        message: `"${updated.title}" updated.`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to publish product.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleResume(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${id}/resume`, {
        method: "POST",
      });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setSubmittedBanner({ status: updated.status, slug: updated.slug });
      showActionToast({
        dedupeKey: `seller-prod-${id}`,
        title: updated.status === "PUBLISHED" ? "Product published!" : "Submitted for review",
        message: `"${updated.title}" updated.`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to resume product.");
    } finally {
      setBusyId(null);
    }
  }

  async function handlePause(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const updated = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${id}/pause`, {
        method: "POST",
      });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showActionToast({
        dedupeKey: `seller-prod-${id}`,
        title: "Listing paused",
        message: `"${updated.title}" is hidden from buyers until resumed.`,
        tone: "info",
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to pause product.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch<void>(`/api/v1/seller/products/${id}`, { method: "DELETE" });
      setProducts((prev) => prev.filter((p) => p.id !== id));
      showActionToast({
        dedupeKey: `seller-prod-${id}`,
        title: "Product deleted",
        tone: "info",
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to delete product.");
    } finally {
      setBusyId(null);
    }
  }

  const filteredProducts = products.filter((product) => {
    if (filter === "LOW") return product.stock <= 5;
    if (filter === "PUBLISHED") return product.status === "PUBLISHED";
    if (filter === "PENDING") return product.status === "PENDING_REVIEW";
    if (filter === "DRAFT") {
      return product.status === "DRAFT" || product.status === "PAUSED" || product.status === "REJECTED";
    }
    return true;
  });

  const lowCount = products.filter((p) => p.stock <= 5).length;
  const publishedCount = products.filter((p) => p.status === "PUBLISHED").length;
  const pendingCount = products.filter((p) => p.status === "PENDING_REVIEW").length;
  const draftCount = products.filter(
    (p) => p.status === "DRAFT" || p.status === "PAUSED" || p.status === "REJECTED"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
            {t("seller.productsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--seller-muted-text)]">
            {t("seller.productsSubtitle")}
          </p>
        </div>
        <Link
          href="/seller/products/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--seller-ink)] px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
          <span>{t("seller.navNewProduct")}</span>
        </Link>
      </div>

      {!loading && products.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("seller.productsTitle")}>
          {(
            [
              { key: "ALL", label: t("seller.inventoryFilterAll"), count: products.length },
              { key: "PUBLISHED", label: t("seller.inventoryFilterPublished"), count: publishedCount },
              { key: "PENDING", label: t("seller.inventoryFilterPending"), count: pendingCount },
              { key: "DRAFT", label: t("seller.inventoryFilterDraft"), count: draftCount },
              { key: "LOW", label: t("seller.inventoryFilterLow"), count: lowCount },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-xs font-bold transition-colors",
                  active
                    ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)] shadow-xs"
                    : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                )}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      )}

      {submittedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4 text-sm text-[var(--seller-ink)] shadow-2xs"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--seller-info-text)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium">
                {submittedBanner.status === "PUBLISHED"
                  ? t("seller.submittedPublishedNotice")
                  : submittedBanner.status === "PENDING_REVIEW"
                    ? t("seller.submittedPendingNotice")
                    : t("seller.submittedDraftNotice")}
              </p>
              {submittedBanner.status === "PUBLISHED" && (
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  {submittedBanner.slug && (
                    <Link
                      href={`/products/${submittedBanner.slug}`}
                      className="inline-flex items-center gap-1 text-[var(--seller-info-text)] hover:underline"
                    >
                      <span>{t("seller.viewLiveLink")}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                  <Link
                    href="/shop"
                    className="inline-flex items-center gap-1 text-[var(--seller-info-text)] hover:underline"
                  >
                    <span>{t("seller.browseMarketplaceLink")}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setSubmittedBanner(null)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--seller-muted-text)] hover:bg-[var(--seller-bg)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {!loading && pendingCount > 0 && submittedBanner?.status !== "PENDING_REVIEW" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 py-3 text-xs font-medium text-[var(--seller-ink)]"
        >
          <span>{t("seller.pendingReviewQueueNotice", { count: pendingCount })}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>
            {t("common.errorPrefix")} {error}
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadProducts()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)]"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="enku-seller-window space-y-4 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--seller-bg)] text-[var(--seller-muted)]">
            <Package className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-[var(--seller-muted-text)]">{t("seller.productsEmpty")}</p>
          <Link
            href="/seller/products/new"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--seller-ink)] px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
            <span>{t("seller.navNewProduct")}</span>
          </Link>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="enku-seller-window p-10 text-center">
          <p className="text-sm text-[var(--seller-muted-text)]">
            {t("seller.productsFilterEmpty")}
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => {
            const busy = busyId === product.id;
            const thumb = product.images[0]?.url;
            return (
              <li
                key={product.id}
                className="enku-stage enku-seller-stage flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] transition-shadow hover:shadow-md"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--seller-bg)]">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={product.images[0]?.alt ?? product.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--seller-muted)]">
                        <Package className="h-8 w-8" aria-hidden="true" />
                      </div>
                    )}

                    <span className="absolute top-3 left-3 rounded-full bg-[var(--seller-ink)]/90 px-3 py-1 text-xs font-bold text-white tabular-nums">
                      {etb(product.listingPriceMinor ?? product.priceMinor)}
                    </span>

                    <span
                      className={cn(
                        "absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase",
                        product.status === "PUBLISHED"
                          ? "bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                          : "bg-[var(--seller-surface)]/95 text-[var(--seller-ink)]"
                      )}
                    >
                      {product.status}
                    </span>
                  </div>

                  <div className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-base font-bold text-[var(--seller-ink)]">
                        {product.title}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--seller-muted-text)]">
                      <span>{product.categoryName}</span>
                      <span>·</span>
                      <Badge tone={product.stock <= 5 ? "warning" : "accent"}>
                        Stock: {product.stock}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--seller-muted-text)] tabular-nums">
                      Base: {etb(product.basePriceMinor ?? product.priceMinor)}
                      {(product.commissionMinor ?? 0) > 0 &&
                        ` + ${formatCommissionPercent(product.commissionBps ?? 0)} (${etb(product.commissionMinor ?? 0)})`}
                    </p>
                    {product.statusReason && (
                      <p className="text-xs font-medium text-[var(--danger)]">
                        {product.statusReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--seller-border)] bg-[var(--seller-bg)]/45 p-3.5">
                  {(product.status === "DRAFT" || product.status === "REJECTED") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePublish(product.id)}
                      className="inline-flex min-h-10 items-center rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {t("seller.publishAction")}
                    </button>
                  )}

                  {product.status === "PAUSED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResume(product.id)}
                      className="inline-flex min-h-10 items-center rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {t("seller.resumeAction")}
                    </button>
                  )}

                  {product.status === "PUBLISHED" && (
                    <Link
                      href={`/products/${product.slug}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full bg-[var(--seller-accent)] px-3.5 text-xs font-bold text-[var(--seller-ink)] transition-opacity hover:opacity-90"
                    >
                      <span>{t("seller.viewLiveLink")}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}

                  {(product.status === "PUBLISHED" || product.status === "PENDING_REVIEW") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePause(product.id)}
                      className="inline-flex min-h-10 items-center rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)] disabled:opacity-50"
                    >
                      {t("seller.pauseAction")}
                    </button>
                  )}

                  <Link
                    href={`/seller/products/${product.id}`}
                    className="inline-flex min-h-10 items-center rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
                  >
                    {t("seller.editAction")}
                  </Link>

                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void handleDelete(product.id)}
                    className="ml-auto"
                  >
                    {t("seller.deleteAction")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
