"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { SellerEnquiryDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";

interface SellerEnquiriesManagerProps {
  initialItems: SellerEnquiryDto[];
}

export function SellerEnquiriesManager({ initialItems }: SellerEnquiriesManagerProps) {
  const [items, setItems] = useState<SellerEnquiryDto[]>(initialItems);
  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function sendReply(enquiryId: string) {
    const replyText = (draftReplies[enquiryId] ?? "").trim();
    if (replyText.length < 2) {
      setError("Please enter a reply before sending.");
      return;
    }
    setPendingId(enquiryId);
    setError(null);
    try {
      const updated = await apiFetch<SellerEnquiryDto>(
        `/api/v1/seller/enquiries/${enquiryId}/reply`,
        {
          method: "POST",
          body: JSON.stringify({ reply: replyText }),
        }
      );
      setItems((prev) => prev.map((it) => (it.id === enquiryId ? updated : it)));
      setDraftReplies((prev) => ({ ...prev, [enquiryId]: "" }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send reply.");
    } finally {
      setPendingId(null);
    }
  }

  async function closeEnquiry(enquiryId: string) {
    setPendingId(enquiryId);
    setError(null);
    try {
      const updated = await apiFetch<SellerEnquiryDto>(
        `/api/v1/seller/enquiries/${enquiryId}/close`,
        { method: "POST" }
      );
      setItems((prev) => prev.map((it) => (it.id === enquiryId ? updated : it)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not close enquiry.");
    } finally {
      setPendingId(null);
    }
  }

  if (items.length === 0) {
    return (
      <div className="enku-seller-window p-10 text-center">
        <p className="text-sm text-[var(--seller-muted-text)]">{t("seller.enquiriesEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {items.map((enq) => (
        <article key={enq.id} className="enku-seller-window space-y-3 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[var(--seller-ink)]">
                {enq.name}{" "}
                <span className="text-xs font-normal text-[var(--seller-muted-text)]">
                  ({enq.email})
                </span>
              </p>
              <p className="text-xs text-[var(--seller-muted-text)]">
                {formatEatDateTime(new Date(enq.createdAt))} EAT
                {enq.productTitle ? ` · Product: ${enq.productTitle}` : ""}
              </p>
            </div>
            <span
              className={
                enq.status === "OPEN"
                  ? "rounded-full bg-[var(--seller-accent)] px-3 py-0.5 text-xs font-bold text-[var(--seller-ink)]"
                  : "rounded-full bg-[var(--seller-bg)] px-3 py-0.5 text-xs font-bold text-[var(--seller-ink)]"
              }
            >
              {enq.status}
            </span>
          </div>

          <p className="rounded-xl bg-[var(--seller-bg)] p-3.5 text-sm text-[var(--seller-ink)]">
            {enq.message}
          </p>

          {enq.reply && (
            <div className="rounded-xl border border-[var(--seller-info)]/40 bg-[var(--seller-info)]/12 p-3.5 text-sm">
              <p className="text-xs font-bold text-[var(--seller-ink)]">Your reply:</p>
              <p className="mt-1 text-[var(--seller-ink)]">{enq.reply}</p>
            </div>
          )}

          {enq.status !== "CLOSED" && (
            <div className="space-y-2 pt-1">
              <label
                htmlFor={`reply-${enq.id}`}
                className="block text-xs font-semibold text-[var(--seller-ink)]"
              >
                {enq.reply ? "Send follow-up reply" : "Reply to customer"}
              </label>
              <textarea
                id={`reply-${enq.id}`}
                rows={2}
                value={draftReplies[enq.id] ?? ""}
                onChange={(e) => setDraftReplies((prev) => ({ ...prev, [enq.id]: e.target.value }))}
                placeholder="Write a helpful response..."
                className="w-full rounded-xl border border-[var(--seller-border)] p-3 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={pendingId === enq.id}
                  onClick={() => void sendReply(enq.id)}
                  className="bg-[var(--seller-ink)] text-white hover:opacity-90"
                >
                  {pendingId === enq.id ? t("seller.sendingReply") : t("seller.sendReply")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pendingId === enq.id}
                  onClick={() => void closeEnquiry(enq.id)}
                  className="text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                >
                  {t("seller.markClosed")}
                </Button>
              </div>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
