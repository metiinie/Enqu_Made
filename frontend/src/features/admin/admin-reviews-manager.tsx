"use client";

import { useCallback, useEffect, useState } from "react";
import { Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminReviewItemDto, AdminReviewListDto, ReviewStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";

export function AdminReviewsManager() {
  const [items, setItems] = useState<AdminReviewItemDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await apiFetch<AdminReviewListDto>(`/api/v1/admin/reviews${qs}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load reviews.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function moderate(reviewId: string, decision: "HIDE" | "RESTORE") {
    const reason = (reasons[reviewId] ?? "").trim();
    if (decision === "HIDE" && !reason) {
      setError("Enter a policy reason before hiding a review.");
      return;
    }
    setPendingId(reviewId);
    setError(null);
    try {
      await apiFetch(`/api/v1/admin/reviews/${reviewId}/moderation`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason: reason || null,
        }),
      });
      await loadReviews();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Moderation failed.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter review status"
          className="h-11 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
        >
          <option value="">All review statuses</option>
          {(["VISIBLE", "HIDDEN"] as ReviewStatus[]).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <Button type="button" variant="secondary" onClick={() => void loadReviews()}>
          Refresh
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-[var(--muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center">
          <p className="text-sm text-[var(--muted)]">{t("admin.reviewsEmpty")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((rev) => (
            <article
              key={rev.id}
              className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--charcoal)]">
                      <Star
                        className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                        aria-hidden="true"
                      />
                      {rev.productStars}/5
                    </span>
                    <span className="text-sm font-semibold">{rev.authorName}</span>
                    <span className="text-xs text-[var(--charcoal)]/65">({rev.authorEmail})</span>
                  </div>
                  <p className="text-xs text-[var(--charcoal)]/70">
                    Product: <strong>{rev.productTitle}</strong> · Shop:{" "}
                    <strong>{rev.sellerShopName}</strong> ·{" "}
                    {formatEatDateTime(new Date(rev.createdAt))} EAT
                  </p>
                </div>
                <span className="rounded-full bg-[var(--sand)] px-3 py-0.5 text-xs font-bold">
                  {rev.status}
                </span>
              </div>

              {rev.body && (
                <p className="rounded-lg bg-[var(--offwhite)] p-3 text-sm text-[var(--charcoal)]">
                  {rev.body}
                </p>
              )}

              {rev.hiddenReason && (
                <p className="text-xs font-medium text-[var(--danger)]">
                  Hidden reason: {rev.hiddenReason}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sand)] pt-3">
                {rev.status === "VISIBLE" ? (
                  <>
                    <input
                      type="text"
                      value={reasons[rev.id] ?? ""}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [rev.id]: e.target.value }))
                      }
                      placeholder="Policy violation reason (required to hide)..."
                      aria-label="Reason to hide review"
                      className="h-11 flex-1 min-w-[220px] rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                    />
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={pendingId === rev.id}
                      onClick={() => void moderate(rev.id, "HIDE")}
                    >
                      Hide Review (Audited)
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pendingId === rev.id}
                    onClick={() => void moderate(rev.id, "RESTORE")}
                  >
                    Restore to Visible
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
