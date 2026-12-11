"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, RefreshCw, ShieldCheck, XCircle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { refreshCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { OrderFlowSteps } from "@/features/checkout/order-flow-steps";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { OrderDetailDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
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
      if (updated.status === "PAID" || updated.status === "COMPLETED") {
        showActionToast({
          dedupeKey: `payment-${updated.id}`,
          title: "Payment verified!",
          message: `Order #${updated.orderNumber} is confirmed and artisans have been notified.`,
        });
      }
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
        <div
          aria-busy="true"
          className="space-y-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-8"
        >
          <div className="mx-auto h-11 w-11 animate-pulse rounded-full bg-[var(--sand)]" />
          <p className="text-center text-sm font-medium text-[var(--charcoal)]">
            {t("checkout.verifying")}
          </p>
          <div className="mx-auto h-4 w-56 animate-pulse rounded bg-[var(--sand)]" />
        </div>
      ) : (
        <div className="space-y-6 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8">
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
            >
              <span>{error}</span>
              {txRef && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void verifyServerSide()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("checkout.retryVerifyBtn")}</span>
                </Button>
              )}
            </div>
          )}

          {order && (
            <>
              {isConfirmed ? (
                <div className="space-y-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--green)] text-white">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
                    {t("checkout.paidSuccessTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    {t("checkout.paidSuccessBody")}
                  </p>
                </div>
              ) : order.status === "PENDING_PAYMENT" ? (
                <div className="space-y-3">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--gold)] text-[var(--charcoal)]">
                    <Clock className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
                    {t("checkout.pendingTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    Order <strong>{order.orderNumber}</strong> ({etb(order.totalMinor)}) is reserved
                    while payment is verified.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void verifyServerSide()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("checkout.retryVerifyBtn")}</span>
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger)] text-white">
                    <XCircle className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
                    {t("checkout.failedTitle")}
                  </h1>
                  <p className="text-sm text-[var(--charcoal)]/80">
                    Status: <strong>{order.status}</strong> — reserved stock has been released.
                  </p>
                </div>
              )}

              {/* Server-confirmed itemized receipt */}
              <section className="rounded-xl border border-[var(--sand-dark)] bg-[var(--sand)]/35 p-4 space-y-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-1.5 font-bold text-[var(--charcoal)]">
                    <ShieldCheck
                      className="h-4 w-4 text-[var(--green-strong)]"
                      aria-hidden="true"
                    />
                    <span>{t("checkout.receiptSummaryHeading")}</span>
                  </h2>
                  <span className="font-mono text-xs font-semibold text-[var(--muted)]">
                    {order.orderNumber}
                  </span>
                </div>

                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[var(--muted)]">Placed (EAT)</dt>
                    <dd className="font-medium text-[var(--charcoal)]">
                      {formatEatDateTime(new Date(order.placedAt))}
                    </dd>
                  </div>
                  {order.txRef && (
                    <div className="flex justify-between">
                      <dt className="text-[var(--muted)]">Payment Ref</dt>
                      <dd className="font-mono text-[var(--charcoal)]">{order.txRef}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-[var(--muted)]">{t("cart.subtotalLabel")}</dt>
                    <dd className="tabular-nums">{etb(order.subtotalMinor)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--muted)]">Delivery</dt>
                    <dd className="tabular-nums">{etb(order.deliveryFeeMinor)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--sand-dark)] pt-1.5 text-sm font-bold text-[var(--charcoal)]">
                    <dt>{t("checkout.totalLabel")}</dt>
                    <dd className="tabular-nums">{etb(order.totalMinor)}</dd>
                  </div>
                </dl>
              </section>

              {/* Dev/Test Mock Provider controls when provider == mock & order is still PENDING_PAYMENT */}
              {(provider ?? order.paymentProvider) === "mock" &&
                order.status === "PENDING_PAYMENT" && (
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
