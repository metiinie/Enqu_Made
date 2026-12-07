"use client";

import { useMemo, useState } from "react";
import { MessageCircle, Reply, ShieldCheck, Star, X } from "lucide-react";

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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const second = parts[1] ?? "";
  if (!first) return "B";
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

export function SellerReviewsPanel({ initialReviews }: SellerReviewsPanelProps) {
  const [reviews, setReviews] = useState<PublicReviewItemDto[]>(initialReviews);
  const [filter, setFilter] = useState<ReviewFilter>("ALL");
  const [openReplyId, setOpenReplyId] = useState<string | null>(null);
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
      setOpenReplyId(null);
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

      {/* Distinct background tray so each review card boundary stands out clearly */}
      <div className="space-y-4 bg-[var(--seller-bg)]/70 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--seller-muted-text)]">
            Click Reply on any review to post one public response. Sellers cannot delete reviews.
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
            className="rounded-xl border border-[var(--danger)]/30 bg-[var(--seller-surface)] p-3 text-xs font-medium text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {reviews.length === 0 ? (
          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-8 text-center">
            <Star className="mx-auto mb-2 h-6 w-6 text-[var(--seller-muted)]" aria-hidden="true" />
            <p className="text-sm text-[var(--seller-muted-text)]">{t("reviews.empty")}</p>
          </div>
        ) : filteredReviews.length === 0 ? (
          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-6 text-center">
            <p className="text-sm text-[var(--seller-muted-text)]">
              No reviews match this filter.
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {filteredReviews.map((rev) => {
              const draftText = drafts[rev.id] ?? "";
              const isReplying = openReplyId === rev.id;

              return (
                <li
                  key={rev.id}
                  className="overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] shadow-xs"
                >
                  {/* Distinct Review Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--seller-border)] bg-[var(--seller-surface)] px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--seller-ink)] text-xs font-bold text-[var(--seller-accent)]"
                      >
                        {getInitials(rev.authorName)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-[var(--seller-ink)]">
                            {rev.authorName}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-info)]/18 px-2 py-0.5 text-[10px] font-bold text-[var(--seller-ink)]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            {t("reviews.verifiedBadge")}
                          </span>
                        </div>
                        <p className="truncate text-xs text-[var(--seller-muted-text)]">
                          Product: {rev.productTitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <StarRow stars={rev.productStars} />
                      <span className="rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--seller-ink)] tabular-nums">
                        {rev.productStars}.0 / 5
                      </span>
                      <span className="text-xs text-[var(--seller-muted-text)]">
                        {formatEatDate(new Date(rev.createdAt))}
                      </span>
                    </div>
                  </div>

                  {/* Review Body & Reply Action */}
                  <div className="space-y-3 p-4 sm:p-5">
                    {rev.body ? (
                      <p className="text-sm leading-relaxed text-[var(--seller-ink)]">{rev.body}</p>
                    ) : (
                      <p className="text-xs italic text-[var(--seller-muted-text)]">
                        No written comment left with this star rating.
                      </p>
                    )}

                    {rev.sellerResponse ? (
                      <div className="rounded-2xl border border-[var(--seller-info)]/35 bg-[var(--seller-info)]/12 p-3.5 text-xs">
                        <p className="font-bold text-[var(--seller-ink)]">Your public reply</p>
                        <p className="mt-1 leading-relaxed text-[var(--seller-ink)]/90">
                          {rev.sellerResponse}
                        </p>
                      </div>
                    ) : !isReplying ? (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setOpenReplyId(rev.id);
                          }}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                        >
                          <Reply
                            className="h-3.5 w-3.5 text-[var(--seller-accent)]"
                            aria-hidden="true"
                          />
                          <span>Reply</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`rev-reply-${rev.id}`}
                            className="block text-xs font-bold text-[var(--seller-ink)]"
                          >
                            Reply to {rev.authorName}
                          </label>
                          <span className="text-[11px] text-[var(--seller-muted-text)] tabular-nums">
                            {draftText.length} / 1000
                          </span>
                        </div>
                        <textarea
                          id={`rev-reply-${rev.id}`}
                          rows={3}
                          maxLength={1000}
                          autoFocus
                          value={draftText}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                          placeholder="Thank the buyer or address their feedback respectfully..."
                          className="w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3 text-xs text-[var(--seller-ink)] placeholder:text-[var(--seller-muted)] focus:border-[var(--seller-ink)]"
                        />
                        <div className="flex flex-wrap items-center gap-2">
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
                          <button
                            type="button"
                            disabled={pendingId === rev.id}
                            onClick={() => {
                              setOpenReplyId(null);
                              setError(null);
                            }}
                            className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-xs font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                          >
                            <X className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
