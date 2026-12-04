"use client";

import { useState } from "react";
import { Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { PublicReviewItemDto } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";

interface SellerReviewsPanelProps {
  initialReviews: PublicReviewItemDto[];
}

export function SellerReviewsPanel({ initialReviews }: SellerReviewsPanelProps) {
  const [reviews, setReviews] = useState<PublicReviewItemDto[]>(initialReviews);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitReply(reviewId: string) {
    const reply = (drafts[reviewId] ?? "").trim();
    if (reply.length < 2) {
      setError("Please enter a public reply (at least 2 characters).");
      return;
    }
    setPendingId(reviewId);
    setError(null);
    try {
      const updated = await apiFetch<PublicReviewItemDto>(
        `/api/v1/seller/reviews/${reviewId}/reply`,
        {
          method: "POST",
          body: JSON.stringify({ reply }),
        }
      );
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
      setDrafts((prev) => ({ ...prev, [reviewId]: "" }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not publish reply.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[var(--charcoal)]">Verified Buyer Reviews</h2>
        <p className="text-xs text-[var(--charcoal)]/70">
          You may post one public reply per review. Sellers cannot delete customer reviews.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-[var(--danger)]/10 p-3 text-xs text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {reviews.length === 0 ? (
        <p className="text-sm text-[var(--charcoal)]/70">{t("reviews.empty")}</p>
      ) : (
        <ul className="space-y-4">
          {reviews.map((rev) => (
            <li key={rev.id} className="rounded-xl border border-[var(--sand)] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-[var(--charcoal)]">
                    <Star
                      className="h-4 w-4 fill-[var(--gold)] text-[var(--gold)]"
                      aria-hidden="true"
                    />
                    {rev.productStars}/5
                  </span>
                  <span className="text-sm font-semibold">{rev.authorName}</span>
                  <span className="text-xs text-[var(--charcoal)]/65">· {rev.productTitle}</span>
                </div>
                <span className="text-xs text-[var(--charcoal)]/65">
                  {formatEatDate(new Date(rev.createdAt))}
                </span>
              </div>

              {rev.body && <p className="text-sm text-[var(--charcoal)]/90">{rev.body}</p>}

              {rev.sellerResponse ? (
                <div className="rounded-lg bg-[var(--offwhite)] p-3 text-xs">
                  <p className="font-bold text-[var(--charcoal)]">Your public reply:</p>
                  <p className="mt-1">{rev.sellerResponse}</p>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <label
                    htmlFor={`rev-reply-${rev.id}`}
                    className="block text-xs font-semibold text-[var(--charcoal)]"
                  >
                    Post one public reply (max 1000 characters)
                  </label>
                  <textarea
                    id={`rev-reply-${rev.id}`}
                    rows={2}
                    maxLength={1000}
                    value={drafts[rev.id] ?? ""}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                    placeholder="Thank the buyer or address their feedback respectfully..."
                    className="w-full rounded-md border border-[var(--sand-dark)] p-2 text-xs"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={pendingId === rev.id}
                    onClick={() => void submitReply(rev.id)}
                  >
                    {pendingId === rev.id ? "Publishing..." : "Publish reply"}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
