"use client";

import { useMemo, useState } from "react";
import { MessageCircle, ShieldCheck, Star } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { PublicReviewItemDto } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface SellerReviewsPanelProps {
  initialReviews: PublicReviewItemDto[];
}

type ReviewFilter = "ALL" | "NEEDS_REPLY" | "REPLIED";

function StarRow({ stars }: { stars: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${stars} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((idx) => (
        <Star
          key={idx}
          className={cn(
            "h-3.5 w-3.5",
            idx <= stars
              ? "fill-[var(--seller-accent)] text-[var(--seller-accent)]"
              : "text-[var(--seller-muted)]/45"
          )}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function SellerReviewsPanel({ initialReviews }: SellerReviewsPanelProps) {
  const [reviews, setReviews] = useState<PublicReviewItemDto[]>(initialReviews);
  const [filter, setFilter] = useState<ReviewFilter>("ALL");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    const total = reviews.length;
    const replied = reviews.filter((r) => Boolean(r.sellerResponse)).length;
    return { total, replied, needsReply: total - replied };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((rev) => {
      if (filter === "NEEDS_REPLY") return !rev.sellerResponse;
      if (filter === "REPLIED") return Boolean(rev.sellerResponse);
      return true;
    });
  }, [filter, reviews]);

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

  const filterTabs: Array<{ key: ReviewFilter; label: string; count: number }> = [
    { key: "ALL", label: "All reviews", count: summary.total },
    { key: "NEEDS_REPLY", label: "Needs reply", count: summary.needsReply },
    { key: "REPLIED", label: "Replied", count: summary.replied },
  ];

  return (
    <section className="enku-seller-window enku-stage enku-seller-stage">
      <div className="enku-seller-window__chrome">
        <div className="flex items-center gap-2.5">
          <span className="enku-seller-window__dots" aria-hidden="true">
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
          </span>
          <MessageCircle className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[var(--seller-ink)]">Verified Buyer Reviews</h2>
        </div>

        <Badge tone="neutral">{summary.total} review(s)</Badge>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--seller-muted-text)]">
            Post one public reply per verified buyer review. Sellers cannot delete reviews.
          </p>

          {reviews.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter verified reviews">
              {filterTabs.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(tab.key)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors",
                      active
                        ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                        : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-[var(--seller-bg)] px-1.5 py-0.5 text-[10px] text-[var(--seller-ink)] tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--danger)]/10 p-3 text-xs font-medium text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {reviews.length === 0 ? (
          <div className="rounded-2xl bg-[var(--seller-bg)]/60 p-8 text-center">
            <Star className="mx-auto mb-2 h-6 w-6 text-[var(--seller-muted)]" aria-hidden="true" />
            <p className="text-sm text-[var(--seller-muted-text)]">{t("reviews.empty")}</p>
          </div>
        ) : filteredReviews.length === 0 ? (
          <p className="rounded-2xl bg-[var(--seller-bg)]/60 p-6 text-center text-sm text-[var(--seller-muted-text)]">
            No reviews match this filter.
          </p>
        ) : (
          <ul className="space-y-3">
            {filteredReviews.map((rev) => {
              const draftText = drafts[rev.id] ?? "";
              return (
                <li
                  key={rev.id}
                  className="space-y-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--seller-ink)]">
                        {rev.productStars}.0
                      </span>
                      <StarRow stars={rev.productStars} />
                      <span className="text-sm font-bold text-[var(--seller-ink)]">
                        {rev.authorName}
                      </span>
                      <span className="text-xs text-[var(--seller-muted-text)]">
                        · {rev.productTitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-info)]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--seller-ink)]">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        {t("reviews.verifiedBadge")}
                      </span>
                      <span className="text-xs text-[var(--seller-muted-text)]">
                        {formatEatDate(new Date(rev.createdAt))}
                      </span>
                    </div>
                  </div>

                  {rev.body && (
                    <p className="rounded-xl bg-[var(--seller-bg)]/65 p-3 text-sm text-[var(--seller-ink)]">
                      {rev.body}
                    </p>
                  )}

                  {rev.sellerResponse ? (
                    <div className="rounded-xl border border-[var(--seller-info)]/35 bg-[var(--seller-info)]/12 p-3 text-xs">
                      <p className="font-bold text-[var(--seller-ink)]">Your public reply</p>
                      <p className="mt-1 text-[var(--seller-ink)]/90">{rev.sellerResponse}</p>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`rev-reply-${rev.id}`}
                          className="block text-xs font-bold text-[var(--seller-ink)]"
                        >
                          Write a public reply
                        </label>
                        <span className="text-[11px] text-[var(--seller-muted-text)] tabular-nums">
                          {draftText.length} / 1000
                        </span>
                      </div>
                      <textarea
                        id={`rev-reply-${rev.id}`}
                        rows={2}
                        maxLength={1000}
                        value={draftText}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="Thank the buyer or address their feedback respectfully..."
                        className="w-full rounded-xl border border-[var(--seller-border)] p-3 text-xs text-[var(--seller-ink)] placeholder:text-[var(--seller-muted)] focus:border-[var(--seller-ink)]"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={pendingId === rev.id}
                        onClick={() => void submitReply(rev.id)}
                        className="bg-[var(--seller-ink)] text-white hover:opacity-90"
                      >
                        {pendingId === rev.id ? "Publishing..." : "Publish reply"}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
