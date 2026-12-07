"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { ItemStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

const NEXT_STEP_BY_STATUS: Partial<Record<ItemStatus, { next: ItemStatus; label: string }>> = {
  PENDING: { next: "ACCEPTED", label: "Accept order item" },
  ACCEPTED: { next: "PREPARING", label: "Start preparing" },
  PREPARING: { next: "DISPATCHED", label: "Mark dispatched" },
  DISPATCHED: { next: "DELIVERED", label: "Mark delivered" },
};

interface SellerOrderItemControlsProps {
  orderId: string;
  itemId: string;
  currentStatus: ItemStatus;
  isAdmin?: boolean;
  onUpdated?: () => void;
}

export function SellerOrderItemControls({
  orderId,
  itemId,
  currentStatus,
  isAdmin = false,
  onUpdated,
}: SellerOrderItemControlsProps) {
  const router = useRouter();
  const [trackingRef, setTrackingRef] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forwardStep = NEXT_STEP_BY_STATUS[currentStatus];
  const canCancelBeforeDispatch =
    currentStatus === "PENDING" || currentStatus === "ACCEPTED" || currentStatus === "PREPARING";

  if (!forwardStep && !canCancelBeforeDispatch) {
    return null;
  }

  const endpoint = isAdmin
    ? `/api/v1/admin/orders/${orderId}/items/${itemId}/status`
    : `/api/v1/seller/orders/${orderId}/items/${itemId}/status`;

  async function applyTransition(targetStatus: ItemStatus) {
    if (targetStatus === "CANCELLED" && !note.trim()) {
      setError("Please enter a cancellation reason in the note field before cancelling.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify({
          status: targetStatus,
          trackingRef: trackingRef.trim() || null,
          note: note.trim() || null,
        }),
      });
      setNote("");
      if (onUpdated) {
        onUpdated();
      } else {
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update item status.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className={
        isAdmin
          ? "mt-3 space-y-2 rounded-2xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-3.5"
          : "mt-3 space-y-2 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-3.5"
      }
    >
      {currentStatus === "PREPARING" && (
        <div>
          <label
            htmlFor={`tracking-${itemId}`}
            className={
              isAdmin
                ? "block text-xs font-semibold text-[var(--charcoal)]"
                : "block text-xs font-semibold text-[var(--seller-ink)]"
            }
          >
            {t("seller.trackingLabel")}
          </label>
          <input
            id={`tracking-${itemId}`}
            type="text"
            value={trackingRef}
            onChange={(e) => setTrackingRef(e.target.value)}
            placeholder={t("seller.trackingPlaceholder")}
            className={
              isAdmin
                ? "mt-1 h-10 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3 text-xs text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                : "mt-1 h-10 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-xs text-[var(--seller-ink)]"
            }
          />
        </div>
      )}

      <div>
        <label
          htmlFor={`note-${itemId}`}
          className={
            isAdmin
              ? "block text-xs font-semibold text-[var(--charcoal)]"
              : "block text-xs font-semibold text-[var(--seller-ink)]"
          }
        >
          {t("seller.fulfilmentNoteLabel")}
        </label>
        <input
          id={`note-${itemId}`}
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("seller.fulfilmentNotePlaceholder")}
          className={
            isAdmin
              ? "mt-1 h-10 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3 text-xs text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              : "mt-1 h-10 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-xs text-[var(--seller-ink)]"
          }
        />
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {forwardStep && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={pending}
            onClick={() => void applyTransition(forwardStep.next)}
            className={
              isAdmin
                ? undefined
                : "bg-[var(--seller-ink)] text-white hover:opacity-90"
            }
          >
            {pending ? t("seller.updatingStatus") : forwardStep.label}
          </Button>
        )}

        {canCancelBeforeDispatch && (
          <Button
            type="button"
            variant="danger"
            size="sm"
            disabled={pending}
            onClick={() => void applyTransition("CANCELLED")}
          >
            {t("seller.cancelItemBtn")}
          </Button>
        )}
      </div>
    </div>
  );
}
