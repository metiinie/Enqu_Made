"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";

export function CancelOrderButton({
  orderId,
  isPaid = false,
}: {
  orderId: string;
  isPaid?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    setPending(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/account/orders/${orderId}/cancel`, { method: "POST" });
      showActionToast({
        dedupeKey: `cancel-${orderId}`,
        title: "Order cancelled",
        message: "Your order has been cancelled and reserved stock released.",
        tone: "info",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to cancel order.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="danger"
        size="sm"
        disabled={pending}
        onClick={() => void handleCancel()}
      >
        {pending
          ? t("orders.cancelling")
          : isPaid
            ? t("orders.cancelBeforeAcceptBtn")
            : t("orders.cancelUnpaidBtn")}
      </Button>
      {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}
