"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerProductDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

export function SellerProductsList() {
  const [products, setProducts] = useState<SellerProductDto[]>([]);
  const [filter, setFilter] = useState<"ALL" | "LOW" | "PUBLISHED" | "DRAFT">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to publish product.");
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to delete product.");
    } finally {
      setBusyId(null);
    }
  }

  const filteredProducts = products.filter((product) => {
    if (filter === "LOW") return product.stock <= 5;
    if (filter === "PUBLISHED") return product.status === "PUBLISHED";
    if (filter === "DRAFT") {
      return product.status === "DRAFT" || product.status === "PENDING_REVIEW";
    }
    return true;
  });

  const lowCount = products.filter((p) => p.stock <= 5).length;
  const publishedCount = products.filter((p) => p.status === "PUBLISHED").length;
  const draftCount = products.filter(
    (p) => p.status === "DRAFT" || p.status === "PENDING_REVIEW"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("seller.productsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("seller.productsSubtitle")}</p>
        </div>
        <Link href="/seller/products/new" className={cn(buttonVariants({ variant: "primary" }))}>
          {t("seller.navNewProduct")}
        </Link>
      </div>

      {!loading && products.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("seller.productsTitle")}>
          {(
            [
              { key: "ALL", label: t("seller.inventoryFilterAll"), count: products.length },
              { key: "LOW", label: t("seller.inventoryFilterLow"), count: lowCount },
              { key: "PUBLISHED", label: t("seller.inventoryFilterPublished"), count: publishedCount },
              { key: "DRAFT", label: t("seller.inventoryFilterDraft"), count: draftCount },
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
                  "min-h-11 rounded-full border px-4 text-xs font-semibold transition-colors",
                  active
                    ? "border-[var(--charcoal)] bg-[var(--charcoal)] text-white"
                    : "border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]/60"
                )}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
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
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-20 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-8 text-center space-y-4">
          <p className="text-sm text-[var(--charcoal)]/75">{t("seller.productsEmpty")}</p>
          <Link href="/seller/products/new" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("seller.navNewProduct")}
          </Link>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-8 text-center">
          <p className="text-sm text-[var(--charcoal)]/75">
            {t("seller.productsFilterEmpty")}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredProducts.map((product) => {
            const busy = busyId === product.id;
            const thumb = product.images[0]?.url;
            return (
              <li
                key={product.id}
                className="flex flex-col gap-4 rounded-xl border border-[var(--sand-dark)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-4">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={product.images[0]?.alt ?? product.title}
                      className="h-16 w-16 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="h-16 w-16 shrink-0 rounded-lg bg-[var(--sand)]" />
                  )}

                  <div>
                    <p className="font-semibold text-[var(--charcoal)]">{product.title}</p>
                    <p className="text-xs text-[var(--charcoal)]/70">
                      {product.categoryName} · {etb(product.priceMinor)} · Stock: {product.stock}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                        {product.status}
                      </span>
                      {product.statusReason && (
                        <span className="text-xs text-[var(--danger)]">{product.statusReason}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(product.status === "DRAFT" ||
                    product.status === "PAUSED" ||
                    product.status === "REJECTED") && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handlePublish(product.id)}
                    >
                      {t("seller.publishAction")}
                    </Button>
                  )}

                  {(product.status === "PUBLISHED" || product.status === "PENDING_REVIEW") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handlePause(product.id)}
                    >
                      {t("seller.pauseAction")}
                    </Button>
                  )}

                  <Link
                    href={`/seller/products/${product.id}`}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                  >
                    {t("seller.editAction")}
                  </Link>

                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void handleDelete(product.id)}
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
