"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { OrderFlowSteps } from "@/features/checkout/order-flow-steps";
import { ApiError, apiFetch } from "@/lib/api";
import type { OrderDetailDto } from "@/lib/auth-types";
import { notifyCartUpdated } from "@/lib/guest-cart";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function CheckoutResultContent() {
  const searchParams = useSearchParams();
  const txRef = searchParams.get("txRef");
  const provider = searchParams.get("provider");

  const [order, setOrder] = useState<OrderDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncCartIfPaid = useCallback((updatedOrder: OrderDetailDto) => {
    if (updatedOrder.status === "PAID" || updatedOrder.status === "COMPLETED") {
      notifyCartUpdated();
      void refreshCartSnapshot();
    }
  }, []);

  const verifyServerSide = useCallback(async () => {
    if (!txRef) {
      setError("Missing payment reference.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const verified = await apiFetch<OrderDetailDto>("/api/v1/checkout/verify", {
        method: "POST",
        body: JSON.stringify({ txRef }),
      });
      setOrder(verified);
      syncCartIfPaid(verified);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to verify payment status.");
    } finally {
      setLoading(false);
    }
  }, [syncCartIfPaid, txRef]);

  useEffect(() => {
    void verifyServerSide();
  }, [verifyServerSide]);

  async function runMockSimulation(outcome: "SUCCESS" | "FAILED") {
    if (!txRef) return;
    setSimulating(true);
    setError(null);
    try {
      const updated = await apiFetch<OrderDetailDto>("/api/v1/checkout/mock-complete", {
        method: "POST",
        body: JSON.stringify({ txRef, outcome }),
      });
      setOrder(updated);
      syncCartIfPaid(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Simulation failed.");
    } finally {
      setSimulating(false);
    }
  }

  const isConfirmed = order?.status === "PAID" || order?.status === "COMPLETED";

  return (
    <div className="space-y-6">
      <OrderFlowSteps current={isConfirmed ? "confirmation" : "payment"} />

      {loading ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center">
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("checkout.verifying")}</p>
        </div>
      ) : (
        <div className="space-y-6 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
            >
              {error}
            </div>
          )}

          {order && (
            <>
              {isConfirmed ? (
                <div className="space-y-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--green)] text-white">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="text-2xl font-bold text-[var(--charcoal)]">
                    {t("checkout.paidSuccessTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    {t("checkout.paidSuccessBody")}
                  </p>
                </div>
              ) : order.status === "PENDING_PAYMENT" ? (
                <div className="space-y-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--gold)] text-[var(--charcoal)]">
                    <Clock className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="text-2xl font-bold text-[var(--charcoal)]">
                    {t("checkout.pendingTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    Order <strong>{order.orderNumber}</strong> ({etb(order.totalMinor)}) is reserved
                    while payment is verified.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger)] text-white">
                    <XCircle className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="text-2xl font-bold text-[var(--charcoal)]">
                    {t("checkout.failedTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    Status: <strong>{order.status}</strong> — reserved stock has been released.
                  </p>
                </div>
              )}

              {/* Dev/Test Mock Provider controls when provider == mock & order is still PENDING_PAYMENT */}
              {provider === "mock" && order.status === "PENDING_PAYMENT" && (
                <div className="rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)]/60 p-4 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--charcoal)]">
                    {t("checkout.mockSandboxTitle")}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      disabled={simulating}
                      onClick={() => void runMockSimulation("SUCCESS")}
                    >
                      {t("checkout.mockApproveBtn")} ({etb(order.totalMinor)})
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={simulating}
                      onClick={() => void runMockSimulation("FAILED")}
                    >
                      {t("checkout.mockFailBtn")}
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href={`/account/orders/${order.id}`}
                  className={cn(buttonVariants({ variant: "primary" }))}
                >
                  {t("orders.viewOrder")} ({order.orderNumber})
                </Link>
                <Link href="/shop" className={cn(buttonVariants({ variant: "secondary" }))}>
                  {t("home.exploreShop")}
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function CheckoutResultPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <Suspense fallback={<p className="text-sm">{t("common.loading")}</p>}>
        <CheckoutResultContent />
      </Suspense>
    </div>
  );
}
