"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, MapPin, ShieldCheck } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { applyServerCartToSnapshot } from "@/features/cart/use-cart-snapshot";
import { OrderFlowSteps } from "@/features/checkout/order-flow-steps";
import { AddressesManager } from "@/features/orders/addresses-manager";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AddressDto, CartDto, CheckoutCreatedDto, CheckoutQuoteDto } from "@/lib/auth-types";
import {
  consumeCartMergeWarnings,
  mergeGuestCartIntoAccount,
  readGuestCart,
} from "@/lib/guest-cart";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function generateIdempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function CheckoutFlow() {
  const router = useRouter();
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);

  const [cart, setCart] = useState<CartDto | null>(null);
  const [addresses, setAddresses] = useState<AddressDto[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);

  const [quote, setQuote] = useState<CheckoutQuoteDto | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteErrorCode, setQuoteErrorCode] = useState<string | null>(null);

  const [customerNote, setCustomerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [mergeNotices, setMergeNotices] = useState<string[]>([]);

  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setSubmitError(null);
    setSubmitErrorCode(null);
    try {
      if (readGuestCart().length > 0) {
        await mergeGuestCartIntoAccount();
      }
      const storedWarnings = consumeCartMergeWarnings();

      const [cartData, addrList] = await Promise.all([
        apiFetch<CartDto>("/api/v1/cart"),
        apiFetch<AddressDto[]>("/api/v1/account/addresses"),
      ]);
      setCart(cartData);
      applyServerCartToSnapshot(cartData);
      const combinedWarnings = [...storedWarnings, ...(cartData.warnings ?? [])];
      if (combinedWarnings.length > 0) {
        setMergeNotices(Array.from(new Set(combinedWarnings)));
      }

      setAddresses(addrList);
      const defaultAddr = addrList.find((a) => a.isDefault) ?? addrList[0];
      if (defaultAddr) {
        setSelectedAddressId(defaultAddr.id);
        setShowNewAddressForm(false);
      } else {
        setShowNewAddressForm(true);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login?next=%2Fcheckout");
        return;
      }
      setSubmitError(err instanceof ApiError ? err.message : "Failed to load checkout.");
      setSubmitErrorCode(err instanceof ApiError ? err.code : null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (!selectedAddressId || !cart || cart.items.length === 0) {
      setQuote(null);
      setQuoteError(null);
      setQuoteErrorCode(null);
      return;
    }
    let active = true;
    async function fetchQuote() {
      setQuoteLoading(true);
      setQuoteError(null);
      setQuoteErrorCode(null);
      try {
        const res = await apiFetch<CheckoutQuoteDto>("/api/v1/checkout/quote", {
          method: "POST",
          body: JSON.stringify({ addressId: selectedAddressId }),
        });
        if (active) {
          setQuote(res);
        }
      } catch (err) {
        if (active) {
          setQuote(null);
          setQuoteError(
            err instanceof ApiError ? err.message : "Unable to calculate delivery for this address."
          );
          setQuoteErrorCode(err instanceof ApiError ? err.code : null);
        }
      } finally {
        if (active) {
          setQuoteLoading(false);
        }
      }
    }
    void fetchQuote();
    return () => {
      active = false;
    };
  }, [selectedAddressId, cart]);

  async function handleResendVerification() {
    setResendingVerification(true);
    try {
      await apiFetch("/api/v1/auth/resend-verification", { method: "POST" });
      setVerificationSent(true);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : "Could not resend verification email."
      );
    } finally {
      setResendingVerification(false);
    }
  }

  async function handleConfirmOrder() {
    if (!selectedAddressId) {
      setSubmitError("Select or save a delivery address in Step 1 first.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setSubmitErrorCode(null);
    try {
      const res = await apiFetch<CheckoutCreatedDto>("/api/v1/checkout", {
        method: "POST",
        body: JSON.stringify({
          addressId: selectedAddressId,
          idempotencyKey,
          customerNote: customerNote.trim() || null,
        }),
      });
      showActionToast({
        dedupeKey: "checkout-order",
        title: "Order submitted",
        message: "Stock reserved — complete payment to confirm your order.",
      });
      if (res.checkoutUrl.startsWith("http")) {
        try {
          const parsedUrl = new URL(res.checkoutUrl);
          if (
            parsedUrl.pathname === "/checkout/result" ||
            (typeof window !== "undefined" && parsedUrl.origin === window.location.origin)
          ) {
            router.push(`${parsedUrl.pathname}${parsedUrl.search}`);
            return;
          }
        } catch {
          // Fall through to full external navigation if URL parsing fails
        }
        window.location.assign(res.checkoutUrl);
      } else {
        router.push(res.checkoutUrl);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "IDEMPOTENCY_CONFLICT") {
        setIdempotencyKey(generateIdempotencyKey());
      }
      setSubmitError(err instanceof ApiError ? err.message : "Unable to submit order.");
      setSubmitErrorCode(err instanceof ApiError ? err.code : null);
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 space-y-6">
        <OrderFlowSteps current="delivery" />
        <div className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-6">
        <OrderFlowSteps current="delivery" />
        {mergeNotices.length > 0 && (
          <div
            role="status"
            className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/15 p-4 text-sm text-[var(--charcoal)] space-y-1"
          >
            {mergeNotices.map((msg) => (
              <p key={msg} className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay-strong)]"
                  aria-hidden="true"
                />
                <span>{msg}</span>
              </p>
            ))}
          </div>
        )}
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("checkout.title")}
          </h1>
          <p className="text-sm text-[var(--muted)]">{t("cart.empty")}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
              {t("home.exploreShop")}
            </Link>
            <Link href="/account/orders" className={cn(buttonVariants({ variant: "secondary" }))}>
              {t("orders.title")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeErrorCode = submitErrorCode ?? quoteErrorCode;
  const needsEmailVerification = activeErrorCode === "EMAIL_NOT_VERIFIED";
  const hitMaxPendingOrders = activeErrorCode === "MAX_PENDING_ORDERS_REACHED";
  const needsCartAdjustment =
    activeErrorCode === "SELF_PURCHASE_BLOCKED" ||
    activeErrorCode === "PRODUCT_UNAVAILABLE" ||
    activeErrorCode === "STOCK_INSUFFICIENT";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-6">
      <OrderFlowSteps current="delivery" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {t("checkout.title")}
        </h1>
        <Link href="/cart" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
          ← {t("checkout.backToCartCta")}
        </Link>
      </div>

      {mergeNotices.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/15 p-4 text-sm text-[var(--charcoal)] space-y-1"
        >
          {mergeNotices.map((msg) => (
            <p key={msg} className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay-strong)]"
                aria-hidden="true"
              />
              <span>{msg}</span>
            </p>
          ))}
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)] space-y-3"
        >
          <p>{submitError}</p>
          {hitMaxPendingOrders && (
            <Link
              href="/account/orders"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            >
              {t("checkout.managePendingOrdersCta")} →
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Step 1: Delivery Address */}
          <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-lg font-bold text-[var(--charcoal)]">
                <MapPin className="h-5 w-5 text-[var(--clay-strong)]" aria-hidden="true" />
                <span>{t("checkout.selectAddressHeading")}</span>
              </h2>
              {addresses.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowNewAddressForm((prev) => !prev)}
                >
                  {showNewAddressForm
                    ? t("checkout.cancelNewAddress")
                    : t("checkout.addNewAddressToggle")}
                </Button>
              )}
            </div>

            {addresses.length > 0 && (
              <div className="space-y-2.5">
                {addresses.map((addr) => {
                  const isSelected = selectedAddressId === addr.id;
                  return (
                    <label
                      key={addr.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors",
                        isSelected
                          ? "border-[var(--clay)] bg-[var(--sand)]/40"
                          : "border-[var(--sand-dark)] hover:bg-[var(--sand)]/20"
                      )}
                    >
                      <input
                        type="radio"
                        name="checkout-address"
                        checked={isSelected}
                        onChange={() => {
                          setSelectedAddressId(addr.id);
                          setIdempotencyKey(generateIdempotencyKey());
                        }}
                        className="mt-1 h-4 w-4 accent-[var(--clay)]"
                      />
                      <div className="text-sm">
                        <p className="font-semibold text-[var(--charcoal)]">
                          {addr.label ? `${addr.label} · ` : ""}
                          {addr.fullName} ({addr.city})
                        </p>
                        <p className="text-xs text-[var(--muted)]">
                          {addr.line1}
                          {addr.subCity ? `, ${addr.subCity}` : ""} · {addr.phone}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {(addresses.length === 0 || showNewAddressForm) && (
              <AddressesManager
                compactFormOnly
                onAddressCreated={(created) => {
                  setAddresses((prev) => [created, ...prev]);
                  setSelectedAddressId(created.id);
                  setIdempotencyKey(generateIdempotencyKey());
                  setShowNewAddressForm(false);
                }}
              />
            )}
          </section>

          {/* Step 2: Optional Note */}
          <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
            <label
              htmlFor="checkout-note"
              className="block text-lg font-bold text-[var(--charcoal)]"
            >
              {t("checkout.noteHeading")}
            </label>
            <textarea
              id="checkout-note"
              rows={2}
              value={customerNote}
              onChange={(e) => {
                setCustomerNote(e.target.value);
                setIdempotencyKey(generateIdempotencyKey());
              }}
              placeholder="Optional gift note or delivery timing preference..."
              className="w-full rounded-md border border-[var(--charcoal)]/25 bg-white p-3 text-sm"
            />
          </section>
        </div>

        {/* Sticky Order Summary */}
        <aside className="lg:sticky lg:top-24 h-fit rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">
            {t("checkout.summaryHeading")}
          </h2>

          <ul className="divide-y divide-[var(--sand)] text-sm">
            {cart.items.map((item) => (
              <li key={item.productId} className="flex justify-between gap-2 py-2">
                <span className="text-[var(--charcoal)]">
                  {item.title} × {item.quantity}
                </span>
                <span className="font-semibold tabular-nums text-[var(--charcoal)]">
                  {etb(item.lineTotalMinor)}
                </span>
              </li>
            ))}
          </ul>

          {!selectedAddressId && (
            <div className="rounded-lg border border-[var(--clay)]/30 bg-[var(--sand)]/60 p-3 text-xs font-medium text-[var(--charcoal)]">
              {t("checkout.addressRequiredHint")}
            </div>
          )}

          {quoteLoading && (
            <p aria-live="polite" className="text-xs font-medium text-[var(--muted)]">
              {t("common.loading")}
            </p>
          )}

          {quoteError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3 text-xs text-[var(--danger)] space-y-2.5"
            >
              <p>{quoteError}</p>

              {needsEmailVerification && (
                <div className="space-y-2">
                  {verificationSent ? (
                    <p className="font-medium text-[var(--green-strong)]">
                      {t("checkout.verificationSent")}
                    </p>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={resendingVerification}
                      onClick={() => void handleResendVerification()}
                    >
                      {t("checkout.resendVerificationBtn")}
                    </Button>
                  )}
                </div>
              )}

              {needsCartAdjustment && (
                <Link
                  href="/cart"
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                >
                  ← {t("checkout.backToCartCta")}
                </Link>
              )}

              {quoteErrorCode === "DELIVERY_NOT_AVAILABLE" && !showNewAddressForm && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowNewAddressForm(true)}
                >
                  {t("checkout.addNewAddressToggle")}
                </Button>
              )}
            </div>
          )}

          {quote ? (
            <dl className="space-y-2 border-t border-[var(--sand-dark)] pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--muted)]">{t("cart.subtotalLabel")}</dt>
                <dd className="font-medium tabular-nums">{etb(quote.subtotalMinor)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--muted)]">
                  {t("checkout.deliveryFeeLabel", { count: quote.shipmentCount })}
                </dt>
                <dd className="font-medium tabular-nums">{etb(quote.deliveryFeeMinor)}</dd>
              </div>
              {quote.shipments && quote.shipments.length > 0 && (
                <ul className="space-y-1 rounded-lg bg-[var(--sand)]/50 p-2.5 text-xs text-[var(--charcoal)]">
                  {quote.shipments.map((sh) => (
                    <li key={sh.sellerId} className="flex justify-between gap-2">
                      <span>
                        {sh.shopName}
                        {sh.estimate ? ` (${sh.estimate})` : ""}
                      </span>
                      <span className="font-semibold tabular-nums">{etb(sh.feeMinor)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {quote.warnings && quote.warnings.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-[var(--gold)] bg-[var(--gold)]/20 p-2.5 text-xs font-medium text-[var(--charcoal)]">
                  {quote.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-[var(--muted)]">
                {quote.zoneName} ·{" "}
                {quote.deliveryMode === "SELLER"
                  ? t("product.deliverySellerNote")
                  : t("product.deliveryAdminNote")}
              </p>
              <div className="flex justify-between border-t border-[var(--sand)] pt-2 text-base font-bold text-[var(--charcoal)]">
                <dt>{t("checkout.totalLabel")}</dt>
                <dd className="tabular-nums">{etb(quote.totalMinor)}</dd>
              </div>
            </dl>
          ) : (
            <dl className="space-y-1 border-t border-[var(--sand-dark)] pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--muted)]">{t("cart.subtotalLabel")}</dt>
                <dd className="font-semibold tabular-nums text-[var(--charcoal)]">
                  {etb(cart.subtotalMinor)}
                </dd>
              </div>
              <div className="flex justify-between text-xs text-[var(--muted)]">
                <dt>Delivery</dt>
                <dd>{t("cart.deliveryAtCheckout")}</dd>
              </div>
            </dl>
          )}

          <p className="text-xs text-[var(--muted)]">
            {t("checkout.returnsSummary")}{" "}
            <Link href="/policies/returns" className="text-[var(--clay-strong)] underline">
              {t("footer.returns")}
            </Link>
          </p>

          <Button
            type="button"
            disabled={!quote || Boolean(quoteError) || quoteLoading || submitting}
            onClick={() => void handleConfirmOrder()}
            className="w-full"
          >
            {submitting
              ? t("checkout.submitting")
              : quote
                ? `${t("checkout.confirmPayBtn")} (${etb(quote.totalMinor)})`
                : t("checkout.confirmPayBtn")}
          </Button>

          <p className="flex items-start gap-2 rounded-lg bg-[var(--sand)]/50 p-3 text-xs text-[var(--charcoal)]/85">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--green-strong)]"
              aria-hidden="true"
            />
            <span>{t("checkout.trustBanner")}</span>
          </p>
        </aside>
      </div>
    </div>
  );
}
