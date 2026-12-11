"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, PackageCheck, Truck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { ShipmentStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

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

const SHIPMENT_STAGES: Array<{ key: ShipmentStatus; label: string }> = [
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "DISPATCHED", label: "Dispatched" },
  { key: "DELIVERED", label: "Delivered" },
];

function stageIndex(status: ShipmentStatus): number {
  switch (status) {
    case "PENDING":
      return -1;
    case "ACCEPTED":
      return 0;
    case "PREPARING":
      return 1;
    case "DISPATCHED":
      return 2;
    case "DELIVERED":
      return 3;
    case "CANCELLED":
    default:
      return -2;
  }
}

export function ShipmentProgressStepper({ status }: { status: ShipmentStatus }) {
  const activeIdx = stageIndex(status);
  const isCancelled = status === "CANCELLED";

  return (
    <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/65 p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--seller-muted-text)]">
        <span>Fulfilment Pipeline</span>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
            isCancelled
              ? "bg-[var(--danger)]/15 text-[var(--danger)]"
              : status === "DELIVERED"
                ? "bg-[var(--seller-ink)] text-white"
                : "bg-[var(--seller-accent)] text-[var(--seller-ink)]"
          )}
        >
          {status}
        </span>
      </div>
      <ol className="grid grid-cols-4 gap-2">
        {SHIPMENT_STAGES.map((stage, idx) => {
          const completed = !isCancelled && activeIdx >= idx;
          const isCurrent = !isCancelled && activeIdx === idx;
          return (
            <li key={stage.key} className="min-w-0">
              <div
                className={cn(
                  "h-1.5 w-full rounded-full transition-colors",
                  isCancelled
                    ? "bg-[var(--danger)]/35"
                    : completed
                      ? isCurrent
                        ? "bg-[var(--seller-accent)]"
                        : "bg-[var(--seller-ink)]"
                      : "bg-[var(--seller-border)]"
                )}
              />
              <p
                className={cn(
                  "mt-1.5 truncate text-[11px] font-semibold",
                  isCancelled
                    ? "text-[var(--seller-muted-text)]"
                    : completed
                      ? "text-[var(--seller-ink)]"
                      : "text-[var(--seller-muted-text)]"
                )}
              >
                {stage.label}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function SellerShipmentControls({
  shipmentId,
  currentStatus,
  existingTrackingRef,
  onUpdated,
  compact = false,
}: {
  shipmentId: string;
  currentStatus: ShipmentStatus;
  existingTrackingRef?: string | null;
  onUpdated?: () => void;
  compact?: boolean;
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
    return (
      <section className="enku-seller-window space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--seller-ink)]">
            {t("seller.shipmentControlsHeading")}
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-ink)] px-3 py-1 text-xs font-bold text-white">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--seller-accent)]" aria-hidden="true" />
            {currentStatus}
          </span>
        </div>
        <ShipmentProgressStepper status={currentStatus} />
      </section>
    );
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
      showActionToast({
        dedupeKey: `shipment-${shipmentId}`,
        title: `Shipment updated: ${to}`,
        message: to === "DELIVERED" ? "Shipment marked delivered." : "Order status updated.",
        tone: to === "CANCELLED" ? "info" : "success",
      });
      if (onUpdated) {
        onUpdated();
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update shipment status.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className={cn(
        "enku-seller-window space-y-4 border-2 border-[var(--seller-ink)]",
        compact ? "p-4" : "p-6"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--seller-accent)] text-[var(--seller-ink)]">
            {currentStatus === "DISPATCHED" ? (
              <Truck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PackageCheck className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <h2 className="text-base font-bold text-[var(--seller-ink)]">
            {t("seller.shipmentControlsHeading")}
          </h2>
        </div>
        <span className="rounded-full bg-[var(--seller-accent)] px-3 py-1 text-xs font-bold text-[var(--seller-ink)]">
          Shipment: {currentStatus}
        </span>
      </div>

      <ShipmentProgressStepper status={currentStatus} />

      <div className="grid gap-3 sm:grid-cols-2">
        {(currentStatus === "PREPARING" || currentStatus === "DISPATCHED") && (
          <div className={compact ? "sm:col-span-2" : undefined}>
            <label
              htmlFor={`ship-tracking-${shipmentId}`}
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              Tracking / Courier Reference (optional)
            </label>
            <input
              id={`ship-tracking-${shipmentId}`}
              type="text"
              value={trackingRef}
              onChange={(e) => setTrackingRef(e.target.value)}
              placeholder="e.g. ETH-POST-1029 or driver phone"
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-xs text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>
        )}

        <div className="sm:col-span-2">
          <label
            htmlFor={`ship-note-${shipmentId}`}
            className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
          >
            Fulfilment / cancellation note (required only if cancelling)
          </label>
          <input
            id={`ship-note-${shipmentId}`}
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Shared in the customer & seller order timeline"
            className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-xs text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger)]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2.5">
        {forwardStep && (
          <Button
            type="button"
            variant="primary"
            disabled={pending}
            onClick={() => void runTransition(forwardStep.next)}
            className="bg-[var(--seller-ink)] text-white hover:opacity-90"
          >
            <span>{pending ? t("seller.updatingStatus") : t(forwardStep.labelKey)}</span>
            <ArrowRight className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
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
