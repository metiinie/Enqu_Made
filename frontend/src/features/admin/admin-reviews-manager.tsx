"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  MessageSquareQuote,
  RefreshCw,
  Search,
  Star,
  Store,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminReviewItemDto, AdminReviewListDto, ReviewStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const REVIEW_TABS: Array<{ value: "" | ReviewStatus; label: string }> = [
  { value: "", label: "All reviews" },
  { value: "VISIBLE", label: "Visible" },
  { value: "HIDDEN", label: "Hidden" },
];

function StarRow({ stars }: { stars: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${stars} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            "h-3.5 w-3.5",
            n <= stars
              ? "fill-[var(--gold)] text-[var(--gold)]"
              : "fill-transparent text-[var(--sand-dark)]"
          )}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function AdminReviewsManager() {
  const [items, setItems] = useState<AdminReviewItemDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await apiFetch<AdminReviewListDto>(`/api/v1/admin/reviews${qs}`);
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load reviews.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function moderate(rev: AdminReviewItemDto, decision: "HIDE" | "RESTORE") {
    const reason = (reasons[rev.id] ?? "").trim();
    if (decision === "HIDE" && !reason) {
      setError("Enter a policy reason before hiding a review.");
      return;
    }
    setPendingId(rev.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/admin/reviews/${rev.id}/moderation`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason: reason || null,
        }),
      });
      setReasons((prev) => {
        const next = { ...prev };
        delete next[rev.id];
        return next;
      });
      setNotice(
        decision === "HIDE"
          ? `Hidden review on "${rev.productTitle}".`
          : `Restored review on "${rev.productTitle}" to visible.`
      );
      await loadReviews();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Moderation failed.");
    } finally {
      setPendingId(null);
    }
  }

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((rev) =>
      `${rev.productTitle} ${rev.sellerShopName} ${rev.authorName} ${rev.authorEmail} ${rev.body ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, searchQuery]);

  const visibleCount = useMemo(
    () => items.filter((r) => r.status === "VISIBLE").length,
    [items]
  );
  const hiddenCount = useMemo(
    () => items.filter((r) => r.status === "HIDDEN").length,
    [items]
  );
  const avgStars = useMemo(() => {
    if (filteredItems.length === 0) return null;
    const sum = filteredItems.reduce((acc, r) => acc + r.productStars, 0);
    return (sum / filteredItems.length).toFixed(1);
  }, [filteredItems]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.reviewsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.reviewsSubtitle")}</p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void loadReviews()}
          disabled={loading}
        >
          <RefreshCw
            className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {/* 4-Cell Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter("")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "" ? "border-[var(--forest)]/45 shadow-xs" : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Total Reviews</span>
            <MessageSquareQuote className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("VISIBLE")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "VISIBLE"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Visible Publicly</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--green-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
            {visibleCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("HIDDEN")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "HIDDEN"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Hidden by Policy</span>
            <EyeOff className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {hiddenCount}
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--forest-deep)] bg-[var(--forest-deep)] p-4 text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/75">Average Rating</span>
            <Star className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
            {avgStars ? `${avgStars} / 5` : "—"}
          </p>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div
          className="no-scrollbar flex flex-wrap gap-1.5"
          role="group"
          aria-label="Filter review status"
        >
          {REVIEW_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value || "ALL"}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                aria-pressed={active}
                className={cn(
                  "min-h-11 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white shadow-xs"
                    : "text-[var(--muted)] hover:bg-[var(--offwhite)] hover:text-[var(--charcoal)]"
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label htmlFor="admin-review-status-select" className="sr-only">
          Filter review status
        </label>
        <select
          id="admin-review-status-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sr-only"
        >
          {REVIEW_TABS.map((tab) => (
            <option key={tab.value || "ALL"} value={tab.value}>
              {tab.label}
            </option>
          ))}
        </select>

        <div className="relative w-full lg:max-w-xs">
          <label htmlFor="admin-review-search" className="sr-only">
            Search product, shop, or reviewer
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="admin-review-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search product, shop, or buyer..."
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/60 pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear review search"
              className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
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
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadReviews()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* 2-Column Verified Reviews Moderation Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-52 animate-pulse rounded-2xl bg-[var(--sand)]/60" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center space-y-3">
          <MessageSquareQuote className="mx-auto h-8 w-8 text-[var(--forest)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("admin.reviewsEmpty")}</p>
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
              Reset filters
            </Button>
          )}
        </div>
      ) : (
        <div data-testid="admin-reviews-grid" className="grid gap-4 md:grid-cols-2">
          {filteredItems.map((rev) => {
            const isHidden = rev.status === "HIDDEN";
            const busy = pendingId === rev.id;
            return (
              <article
                key={rev.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-2xs transition-colors hover:border-[var(--forest)]/35"
              >
                <div>
                  {/* Card Top Header */}
                  <div className="surface-atelier flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sand-dark)]/80 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRow stars={rev.productStars} />
                      <span className="text-xs font-bold text-[var(--charcoal)] tabular-nums">
                        {rev.productStars}/5
                      </span>
                      {rev.sellerStars !== null && (
                        <span className="rounded-full border border-[var(--sand-dark)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--muted)] tabular-nums">
                          Shop {rev.sellerStars}/5
                        </span>
                      )}
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                        isHidden
                          ? "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
                          : "border-[var(--green)]/25 bg-[var(--green)]/12 text-[var(--green-strong)]"
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isHidden ? "bg-[var(--danger)]" : "bg-[var(--green-strong)]"
                        )}
                        aria-hidden="true"
                      />
                      {rev.status}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="space-y-3 p-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                        {rev.productTitle}
                      </h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
                        <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-[var(--charcoal)]">
                          {rev.sellerShopName}
                        </span>
                        <span>·</span>
                        <span>{rev.authorName}</span>
                        <span className="truncate">({rev.authorEmail})</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)] tabular-nums">
                        {formatEatDateTime(new Date(rev.createdAt))} EAT
                      </p>
                    </div>

                    {rev.body && (
                      <blockquote className="rounded-xl border border-[var(--sand-dark)]/60 bg-[var(--offwhite)] p-3 text-sm leading-relaxed text-[var(--charcoal)]">
                        &ldquo;{rev.body}&rdquo;
                      </blockquote>
                    )}

                    {rev.sellerResponse && (
                      <div className="rounded-xl border-l-2 border-[var(--forest)] bg-[var(--sand)]/40 px-3 py-2 text-xs text-[var(--charcoal)]">
                        <span className="font-semibold text-[var(--forest)]">Seller reply:</span>{" "}
                        {rev.sellerResponse}
                      </div>
                    )}

                    {rev.hiddenReason && (
                      <div className="rounded-xl border border-[var(--danger)]/25 bg-[var(--danger)]/8 px-3 py-2 text-xs font-medium text-[var(--danger)]">
                        Hidden reason: {rev.hiddenReason}
                      </div>
                    )}
                  </div>
                </div>

                {/* Moderation Footer */}
                <div className="flex flex-col gap-2 border-t border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/60 p-4 sm:flex-row sm:items-center">
                  {rev.status === "VISIBLE" ? (
                    <>
                      <input
                        type="text"
                        value={reasons[rev.id] ?? ""}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="Policy violation reason (required to hide)..."
                        aria-label={`Reason to hide review on ${rev.productTitle}`}
                        className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                      />
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => void moderate(rev, "HIDE")}
                        className="shrink-0"
                      >
                        Hide Review (Audited)
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => void moderate(rev, "RESTORE")}
                      className="w-full"
                    >
                      Restore to Visible
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
