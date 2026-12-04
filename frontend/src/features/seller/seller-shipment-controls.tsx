"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { ShipmentStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

const NEXT_SHIPMENT_STEP: Partial<
  Record<
    ShipmentStatus,
    {
      next: ShipmentStatus;
      labelKey:
        | "seller.shipmentAcceptBtn"
        | "seller.shipmentPrepareBtn"
        | "seller.shipmentDispatchBtn"
        | "seller.shipmentDeliverBtn";
    }
  >
> = {
  PENDING: { next: "ACCEPTED", labelKey: "seller.shipmentAcceptBtn" },
  ACCEPTED: { next: "PREPARING", labelKey: "seller.shipmentPrepareBtn" },
  PREPARING: { next: "DISPATCHED", labelKey: "seller.shipmentDispatchBtn" },
  DISPATCHED: { next: "DELIVERED", labelKey: "seller.shipmentDeliverBtn" },
};

export function SellerShipmentControls({
  shipmentId,
  currentStatus,
  existingTrackingRef,
}: {
  shipmentId: string;
  currentStatus: ShipmentStatus;
  existingTrackingRef?: string | null;
}) {
  const router = useRouter();
  const [trackingRef, setTrackingRef] = useState(existingTrackingRef ?? "");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forwardStep = NEXT_SHIPMENT_STEP[currentStatus];
  const canCancel =
    currentStatus === "PENDING" || currentStatus === "ACCEPTED" || currentStatus === "PREPARING";

  if (!forwardStep && !canCancel) {
    return null;
  }

  async function runTransition(to: ShipmentStatus) {
    if (to === "CANCELLED" && !note.trim()) {
      setError("Enter a cancellation reason in the note field before cancelling the shipment.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/seller/orders/${shipmentId}/transition`, {
        method: "POST",
        body: JSON.stringify({
          to,
          trackingRef: trackingRef.trim() || null,
          note: note.trim() || null,
        }),
      });
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update shipment status.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-2xl border-2 border-[var(--clay)]/40 bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">
          {t("seller.shipmentControlsHeading")}
        </h2>
        <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-bold text-[var(--charcoal)]">
          Shipment: {currentStatus}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {(currentStatus === "PREPARING" || currentStatus === "DISPATCHED") && (
          <div>
            <label
              htmlFor={`ship-tracking-${shipmentId}`}
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Tracking / Courier Reference (optional)
            </label>
            <input
              id={`ship-tracking-${shipmentId}`}
              type="text"
              value={trackingRef}
              onChange={(e) => setTrackingRef(e.target.value)}
              placeholder="e.g. ETH-POST-1029 or driver phone"
              className="mt-1 h-11 w-full rounded-md border border-[var(--sand-dark)] bg-white px-3 text-xs"
            />
          </div>
        )}

        <div className="sm:col-span-2">
          <label
            htmlFor={`ship-note-${shipmentId}`}
            className="block text-xs font-semibold text-[var(--charcoal)]"
          >
            Fulfilment / cancellation note (required only if cancelling)
          </label>
          <input
            id={`ship-note-${shipmentId}`}
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Shared in the customer & seller order timeline"
            className="mt-1 h-11 w-full rounded-md border border-[var(--sand-dark)] bg-white px-3 text-xs"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        {forwardStep && (
          <Button
            type="button"
            variant="primary"
            disabled={pending}
            onClick={() => void runTransition(forwardStep.next)}
          >
            {pending ? "Updating..." : t(forwardStep.labelKey)}
          </Button>
        )}
        {canCancel && (
          <Button
            type="button"
            variant="danger"
            disabled={pending}
            onClick={() => void runTransition("CANCELLED")}
          >
            {t("seller.shipmentCancelBtn")}
          </Button>
        )}
      </div>
    </section>
  );
}
