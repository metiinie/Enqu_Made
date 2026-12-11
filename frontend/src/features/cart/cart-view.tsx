"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  applyServerCartToSnapshot,
  broadcastAdminEvent,
  notifyGuestCartAdded,
  refreshCartSnapshot,
} from "@/features/cart/use-cart-snapshot";
import { OrderFlowSteps } from "@/features/checkout/order-flow-steps";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { CartDto, CartLineDto } from "@/lib/auth-types";
import {
  clearGuestCart,
  consumeCartMergeWarnings,
  notifyCartUpdated,
  readGuestCart,
  setGuestCartItemQuantity,
  writeGuestCart,
} from "@/lib/guest-cart";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

function computeOptimisticCart(items: CartLineDto[], currency = "ETB"): CartDto {
  const subtotalMinor = items
    .filter((i) => i.isAvailable)
    .reduce((sum, i) => sum + i.unitPriceMinor * i.quantity, 0);
  return { items, subtotalMinor, currency };
}

interface LineSyncState {
  desiredQty: number;
  fallbackCart: CartDto;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
}

export function CartView() {
  const [cart, setCart] = useState<CartDto>({ items: [], subtotalMinor: 0, currency: "ETB" });
  const [isGuest, setIsGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);

  const cartRef = useRef<CartDto>({ items: [], subtotalMinor: 0, currency: "ETB" });
  const lineSyncRef = useRef<Map<string, LineSyncState>>(new Map());

  const commitCart = useCallback((nextCart: CartDto) => {
    cartRef.current = nextCart;
    setCart(nextCart);
  }, []);

  const loadCart = useCallback(async () => {
    setLoading(true);
    setError(null);
    const mergeWarnings = consumeCartMergeWarnings();
    try {
      const accountCart = await apiFetch<CartDto>("/api/v1/cart");
      setIsGuest(false);
      commitCart(accountCart);
      applyServerCartToSnapshot(accountCart);
      const combinedWarnings = [...mergeWarnings, ...(accountCart.warnings ?? [])];
      if (combinedWarnings.length > 0) {
        setNotices(Array.from(new Set(combinedWarnings)));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsGuest(true);
        const guestItems = readGuestCart();
        if (guestItems.length === 0) {
          commitCart({ items: [], subtotalMinor: 0, currency: "ETB" });
        } else {
          try {
            const quoted = await apiFetch<CartDto>("/api/v1/cart/quote", {
              method: "POST",
              body: JSON.stringify({ items: guestItems }),
            });
            commitCart(quoted);
            const syncedGuest = quoted.items.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
            }));
            if (JSON.stringify(syncedGuest) !== JSON.stringify(guestItems)) {
              writeGuestCart(syncedGuest);
            }
            if (quoted.warnings && quoted.warnings.length > 0) {
              setNotices(Array.from(new Set([...mergeWarnings, ...quoted.warnings])));
            }
          } catch (quoteErr) {
            setError(quoteErr instanceof ApiError ? quoteErr.message : "Failed to load cart.");
          }
        }
      } else {
        setError(err instanceof ApiError ? err.message : "Failed to load cart.");
      }
    } finally {
      setLoading(false);
    }
  }, [commitCart]);

  useEffect(() => {
    void loadCart();
    const syncMap = lineSyncRef.current;
    return () => {
      for (const state of syncMap.values()) {
        if (state.timer) clearTimeout(state.timer);
      }
    };
  }, [loadCart]);

  async function flushServerLineUpdate(productId: string) {
    const syncState = lineSyncRef.current.get(productId);
    if (!syncState || syncState.inFlight) return;
    syncState.timer = null;
    syncState.inFlight = true;
    const targetQty = syncState.desiredQty;

    try {
      const updated =
        targetQty === 0
          ? await apiFetch<CartDto>(`/api/v1/cart/items/${productId}`, {
              method: "DELETE",
            })
          : await apiFetch<CartDto>(`/api/v1/cart/items/${productId}`, {
              method: "PUT",
              body: JSON.stringify({ quantity: targetQty }),
            });

      syncState.inFlight = false;
      syncState.fallbackCart = updated;
      if (targetQty > 0) {
        broadcastAdminEvent();
      }

      if (syncState.desiredQty !== targetQty) {
        void flushServerLineUpdate(productId);
        return;
      }

      lineSyncRef.current.delete(productId);
      // Only overwrite local UI & header snapshot if no other product line is mid-edit
      if (lineSyncRef.current.size === 0) {
        applyServerCartToSnapshot(updated);
        commitCart(updated);
      }
      if (updated.warnings && updated.warnings.length > 0) {
        setNotices(updated.warnings);
      }
    } catch (err) {
      syncState.inFlight = false;
      const rollback = syncState.fallbackCart;
      lineSyncRef.current.delete(productId);
      commitCart(rollback);
      applyServerCartToSnapshot(rollback);
      setError(err instanceof ApiError ? err.message : "Unable to update cart.");
    }
  }

  function adjustQty(productId: string, delta: number) {
    const currentLine = cartRef.current.items.find((item) => item.productId === productId);
    if (!currentLine) return;
    updateQty(currentLine, currentLine.quantity + delta);
  }

  function updateQty(line: CartLineDto, nextQty: number) {
    const clampedNext = Math.max(0, nextQty);
    const isIncreasing = clampedNext > line.quantity;

    if (isIncreasing && clampedNext > line.availableStock) {
      setError(`Only ${line.availableStock} unit(s) of "${line.title}" available in stock.`);
      return;
    }

    setError(null);

    const effectiveQty =
      clampedNext > 0 && line.availableStock > 0
        ? Math.min(clampedNext, line.availableStock)
        : clampedNext;

    // Instant 0 ms optimistic cart calculation (never locks +/- buttons).
    // Compute nextCart outside setCart so external snapshot/storage notifications
    // never execute inside React's state updater / render phase.
    const prevCart = cartRef.current;
    const existingSync = lineSyncRef.current.get(line.productId);
    const fallbackCart = existingSync ? existingSync.fallbackCart : prevCart;

    const optimisticLines =
      effectiveQty === 0
        ? prevCart.items.filter((item) => item.productId !== line.productId)
        : prevCart.items.map((item) => {
            if (item.productId !== line.productId) return item;
            const nowAvailable =
              item.unavailableReason === "OWN_SHOP" || item.unavailableReason === "UNAVAILABLE"
                ? false
                : item.availableStock > 0 && effectiveQty <= item.availableStock;
            return {
              ...item,
              quantity: effectiveQty,
              lineTotalMinor: item.unitPriceMinor * effectiveQty,
              isAvailable: nowAvailable,
              unavailableReason: nowAvailable ? null : item.unavailableReason,
            };
          });

    const nextCart = computeOptimisticCart(optimisticLines, prevCart.currency);
    commitCart(nextCart);
    if (effectiveQty === 0) {
      showActionToast({
        dedupeKey: "cart-update",
        title: "Removed from cart",
        message: line.title,
        tone: "info",
        durationMs: 2600,
      });
    } else if (effectiveQty > line.quantity) {
      showActionToast({
        dedupeKey: "cart-update",
        title: "Cart updated",
        message: `${line.title} (${effectiveQty} in cart)`,
        durationMs: 2600,
      });
    }

    if (isGuest) {
      // 0 ms local guest cart update — zero blocking round-trip required
      setGuestCartItemQuantity(
        line.productId,
        effectiveQty,
        line.availableStock > 0 ? line.availableStock : undefined
      );
      if (effectiveQty > line.quantity) {
        notifyGuestCartAdded(line.productId, effectiveQty, effectiveQty - line.quantity);
      }
    } else {
      applyServerCartToSnapshot(nextCart);
      if (existingSync) {
        if (existingSync.timer) {
          clearTimeout(existingSync.timer);
          existingSync.timer = null;
        }
        existingSync.desiredQty = effectiveQty;
        if (!existingSync.inFlight) {
          existingSync.timer = setTimeout(() => {
            void flushServerLineUpdate(line.productId);
          }, 120);
        }
      } else {
        const entry: LineSyncState = {
          desiredQty: effectiveQty,
          fallbackCart,
          timer: null,
          inFlight: false,
        };
        lineSyncRef.current.set(line.productId, entry);
        entry.timer = setTimeout(() => {
          void flushServerLineUpdate(line.productId);
        }, 120);
      }
    }
  }

  async function handleClearCart() {
    const previousCart = cartRef.current;
    setClearing(true);
    setError(null);
    for (const st of lineSyncRef.current.values()) {
      if (st.timer) clearTimeout(st.timer);
    }
    lineSyncRef.current.clear();

    const emptyCart: CartDto = { items: [], subtotalMinor: 0, currency: "ETB" };
    commitCart(emptyCart);

    try {
      if (isGuest) {
        clearGuestCart();
      } else {
        applyServerCartToSnapshot(emptyCart);
        await apiFetch<void>("/api/v1/cart", { method: "DELETE" });
        notifyCartUpdated();
      }
      showActionToast({
        dedupeKey: "cart-update",
        title: "Cart cleared",
        message: "All items removed from your cart.",
        tone: "info",
      });
    } catch (err) {
      commitCart(previousCart);
      if (!isGuest) {
        applyServerCartToSnapshot(previousCart);
      } else {
        void refreshCartSnapshot();
      }
      setError(err instanceof ApiError ? err.message : "Unable to clear cart.");
    } finally {
      setClearing(false);
    }
  }

  const hasUnavailableItems = cart.items.some((line) => !line.isAvailable);
  const availableItemCount = cart.items
    .filter((line) => line.isAvailable)
    .reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-6">
      <OrderFlowSteps current="cart" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {t("cart.title")}
        </h1>
        {cart.items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/shop" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
              ← {t("cart.continueShopping")}
            </Link>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={clearing}
              onClick={() => void handleClearCart()}
            >
              <Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
              <span>{clearing ? t("cart.clearing") : t("cart.clearBtn")}</span>
            </Button>
          </div>
        )}
      </div>

      {notices.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/15 p-4 text-sm text-[var(--charcoal)] space-y-1"
        >
          {notices.map((msg) => (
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

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : cart.items.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sand)] text-[var(--clay-strong)]">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-sm text-[var(--charcoal)]/75">{t("cart.empty")}</p>
          <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("home.exploreShop")}
          </Link>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-3">
          <ul className="space-y-4 lg:col-span-2">
            {cart.items.map((line) => {
              const atStockCap = line.availableStock > 0 && line.quantity >= line.availableStock;
              return (
                <li
                  key={line.productId}
                  className={cn(
                    "flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
                    line.isAvailable
                      ? "border-[var(--sand-dark)] bg-white"
                      : "border-[var(--danger)]/40 bg-[var(--danger)]/5"
                  )}
                >
                  <div className="flex items-start gap-4">
                    {line.primaryImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={line.primaryImageUrl}
                        alt={line.title}
                        className="h-20 w-20 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="h-20 w-20 shrink-0 rounded-xl bg-[var(--sand)]" />
                    )}

                    <div className="space-y-1">
                      <Link
                        href={`/products/${line.slug}`}
                        className="font-semibold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                      >
                        {line.title}
                      </Link>
                      <p className="text-xs text-[var(--muted)]">
                        <Link href={`/artisans/${line.sellerSlug}`} className="hover:underline">
                          {line.sellerShopName}
                        </Link>
                      </p>
                      <p className="text-sm font-bold tabular-nums text-[var(--charcoal)]">
                        {etb(line.unitPriceMinor)}
                      </p>

                      {line.isAvailable ? (
                        <p className="text-xs text-[var(--muted)]">
                          {atStockCap
                            ? t("cart.maxInCartBadge", { count: line.availableStock })
                            : t("cart.stockRemaining", { count: line.availableStock })}
                        </p>
                      ) : line.unavailableReason === "OWN_SHOP" ? (
                        <p className="text-xs font-semibold text-[var(--danger)]">
                          {t("cart.ownShopWarning")}
                        </p>
                      ) : (
                        <p className="text-xs font-semibold text-[var(--danger)]">
                          {t("card.outOfStock")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
                    <div className="inline-flex items-center rounded-md border border-[var(--charcoal)]/20 bg-[var(--offwhite)]">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${line.title}`}
                        onClick={() => adjustQty(line.productId, -1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-l-md text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)]"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span
                        aria-live="polite"
                        className="min-w-9 px-2 text-center text-sm font-semibold tabular-nums"
                      >
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={!line.isAvailable || atStockCap}
                        aria-label={`Increase quantity of ${line.title}`}
                        onClick={() => adjustQty(line.productId, 1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-r-md text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)] disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <p className="min-w-24 text-right text-sm font-bold tabular-nums text-[var(--charcoal)]">
                      {etb(line.lineTotalMinor)}
                    </p>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`${t("cart.removeItem")} ${line.title}`}
                      onClick={() => updateQty(line, 0)}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Order summary */}
          <aside className="lg:sticky lg:top-24 h-fit rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
            <h2 className="text-lg font-bold text-[var(--charcoal)]">
              {t("checkout.summaryHeading")}
            </h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--muted)]">
                  {t("cart.subtotalLabel")} ({availableItemCount})
                </dt>
                <dd className="font-bold tabular-nums text-[var(--charcoal)]">
                  {etb(cart.subtotalMinor)}
                </dd>
              </div>
              <div className="flex justify-between text-xs text-[var(--muted)]">
                <dt>Delivery</dt>
                <dd>{t("cart.deliveryAtCheckout")}</dd>
              </div>
            </dl>

            {hasUnavailableItems && (
              <p
                role="alert"
                className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3 text-xs font-medium text-[var(--danger)]"
              >
                {t("cart.unavailableBlocker")}
              </p>
            )}

            {isGuest ? (
              <div className="space-y-2.5 border-t border-[var(--sand)] pt-3">
                <p className="text-xs text-[var(--muted)]">{t("cart.guestAuthHint")}</p>
                {hasUnavailableItems ? (
                  <Button type="button" disabled className="w-full">
                    {t("cart.signInToCheckout")}
                  </Button>
                ) : (
                  <>
                    <Link
                      href="/login?next=%2Fcheckout"
                      className={cn(buttonVariants({ variant: "primary" }), "w-full")}
                    >
                      {t("cart.signInToCheckout")} →
                    </Link>
                    <Link
                      href="/register?next=%2Fcheckout"
                      className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
                    >
                      {t("cart.registerToCheckout")}
                    </Link>
                  </>
                )}
              </div>
            ) : hasUnavailableItems || availableItemCount === 0 ? (
              <Button type="button" disabled className="w-full">
                {t("cart.checkoutCta")}
              </Button>
            ) : (
              <Link
                href="/checkout"
                className={cn(buttonVariants({ variant: "primary" }), "w-full")}
              >
                {t("cart.checkoutCta")} →
              </Link>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
