"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminProductDto, AdminProductListDto, ProductStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";

export function ProductsModerationQueue() {
  const [products, setProducts] = useState<AdminProductDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<ProductStatus | "">("PENDING_REVIEW");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = statusFilter ? `?status=${statusFilter}` : "";
      const data = await apiFetch<AdminProductListDto>(`/api/v1/admin/products${query}`);
      setProducts(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load product listings.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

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
      await loadProducts();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Moderation update failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.productsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.productsSubtitle")}</p>
        </div>

        <div>
          <div className="no-scrollbar flex flex-wrap gap-1.5" role="group" aria-label="Product status filter">
            {(["", "PENDING_REVIEW", "PUBLISHED", "REJECTED", "PAUSED", "DRAFT"] as const).map(
              (st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st || "ALL"}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    aria-pressed={active}
                    className={`min-h-11 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[var(--forest)] text-white shadow-sm"
                        : "border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                    }`}
                  >
                    {st || t("admin.filterAllStatuses")}
                  </button>
                );
              }
            )}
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
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {t("admin.productsEmpty")}
        </div>
      ) : (
        <ul className="space-y-4">
          {products.map((p) => {
            const busy = busyId === p.id;
            const thumb = p.images[0]?.url;
            const statusPillClass =
              p.status === "PUBLISHED"
                ? "bg-[var(--green-strong)] text-white"
                : p.status === "REJECTED"
                  ? "bg-[var(--danger)]/15 text-[var(--danger)]"
                  : p.status === "PENDING_REVIEW"
                    ? "bg-[var(--gold)]/25 text-[var(--charcoal)]"
                    : "bg-[var(--sand)] text-[var(--charcoal)]";
            return (
              <li
                key={p.id}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt={p.images[0]?.alt ?? p.title}
                        className="h-20 w-20 shrink-0 rounded-xl border border-[var(--sand-dark)] object-cover"
                      />
                    ) : (
                      <div className="h-20 w-20 shrink-0 rounded-xl bg-[var(--sand)]" />
                    )}
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
                        {p.title}
                      </h2>
                      <p className="text-xs text-[var(--muted)] tabular-nums">
                        Shop: {p.sellerShopName} · {p.categoryName} · {etb(p.priceMinor)} · Stock:{" "}
                        {p.stock}
                      </p>
                      <p className="mt-2 line-clamp-2 text-sm text-[var(--charcoal)]/85">
                        {p.description}
                      </p>
                    </div>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusPillClass}`}>
                    {p.status}
                  </span>
                </div>

                <div className="flex flex-col gap-3 border-t border-[var(--sand)] pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    aria-label={`Moderation reason for ${p.title}`}
                    placeholder={t("admin.reasonPlaceholder")}
                    value={reasons[p.id] ?? ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="h-11 flex-1 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                  />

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
