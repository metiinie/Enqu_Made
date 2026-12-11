"use client";

import { useState } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingBag } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  adjustSnapshotProductQuantityOptimistic,
  setSnapshotProductQuantityOptimistic,
  useCartSnapshot,
} from "@/features/cart/use-cart-snapshot";
import { showActionToast } from "@/lib/action-toast";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AddToCartButton({
  productId,
  availableStock,
  sellerSlug,
  size = "default",
  compactCard = false,
  iconCircle = false,
  className,
}: {
  productId: string;
  availableStock: number;
  sellerSlug?: string;
  size?: "default" | "sm";
  compactCard?: boolean;
  iconCircle?: boolean;
  className?: string;
}) {
  const { user, quantitiesByProduct } = useCartSnapshot();
  const [error, setError] = useState<string | null>(null);

  const qtyInCart = quantitiesByProduct[productId] ?? 0;
  const isOwnShopProduct = Boolean(
    sellerSlug && user?.sellerSlug && sellerSlug === user.sellerSlug
  );
  const atMaxStock = qtyInCart >= availableStock;

  function changeQuantity(nextQty: number) {
    if (availableStock <= 0 && nextQty > 0) return;
    setError(null);
    setSnapshotProductQuantityOptimistic(productId, nextQty, availableStock, (msg) => {
      setError(msg);
    });
    if (nextQty > 0) {
      showActionToast({
        dedupeKey: "cart-update",
        title: "Added to cart",
        message: nextQty === 1 ? "Item added to your cart." : `${nextQty} in your cart.`,
        durationMs: 2800,
      });
    }
  }

  function adjustQuantity(delta: number) {
    if (availableStock <= 0 && delta > 0) return;
    setError(null);
    const nextQty =
      availableStock > 0
        ? Math.max(0, Math.min(availableStock, qtyInCart + delta))
        : Math.max(0, qtyInCart + delta);
    adjustSnapshotProductQuantityOptimistic(productId, delta, availableStock, (msg) => {
      setError(msg);
    });
    if (delta > 0 && nextQty > qtyInCart) {
      showActionToast({
        dedupeKey: "cart-update",
        title: "Added to cart",
        message: `${nextQty} in your cart.`,
        durationMs: 2800,
      });
    } else if (nextQty === 0 && qtyInCart > 0) {
      showActionToast({
        dedupeKey: "cart-update",
        title: "Removed from cart",
        tone: "info",
        durationMs: 2800,
      });
    }
  }

  if (isOwnShopProduct) {
    return (
      <div className={className}>
        <Button
          type="button"
          size={size}
          variant="secondary"
          disabled
          className={cn(
            iconCircle ? "h-11 rounded-full px-3 text-xs" : "w-full",
            compactCard && "px-2 text-xs"
          )}
        >
          {t("product.ownShopItem")}
        </Button>
      </div>
    );
  }

  if (qtyInCart > 0) {
    if (compactCard || iconCircle) {
      return (
        <div className={cn("space-y-1", className)}>
          <div className="inline-flex min-h-11 items-center justify-between rounded-full border border-[var(--forest)] bg-[var(--offwhite)]">
            <button
              type="button"
              aria-label="Decrease cart quantity"
              onClick={() => adjustQuantity(-1)}
              className="inline-flex h-11 w-10 shrink-0 items-center justify-center rounded-l-full text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)]"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span
              aria-live="polite"
              className="px-1.5 text-xs font-bold tabular-nums text-[var(--charcoal)]"
            >
              {qtyInCart}
            </span>
            <button
              type="button"
              disabled={atMaxStock}
              aria-label="Increase cart quantity"
              onClick={() => adjustQuantity(1)}
              className="inline-flex h-11 w-10 shrink-0 items-center justify-center rounded-r-full text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {error && <p className="text-[11px] text-[var(--danger)]">{error}</p>}
        </div>
      );
    }

    return (
      <div className={cn("space-y-1.5", className)}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex min-h-11 items-center rounded-lg border border-[var(--clay)] bg-[var(--offwhite)]">
            <button
              type="button"
              aria-label="Decrease cart quantity"
              onClick={() => adjustQuantity(-1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-l-lg text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span
              aria-live="polite"
              className="px-2.5 text-xs font-bold tabular-nums whitespace-nowrap text-[var(--charcoal)]"
            >
              {t("product.inCartQty", { count: qtyInCart })}
            </span>
            <button
              type="button"
              disabled={atMaxStock}
              aria-label="Increase cart quantity"
              onClick={() => adjustQuantity(1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-r-lg text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <Link
            href="/cart"
            className={cn(
              buttonVariants({ variant: "primary", size: size === "sm" ? "sm" : "default" }),
              "min-h-11 whitespace-nowrap"
            )}
          >
            {t("product.viewCartCta")} →
          </Link>
        </div>

        <div aria-live="polite" className="text-xs">
          {atMaxStock && !error && (
            <span className="text-[var(--muted)]">
              {t("product.maxStockReached", { count: availableStock })}
            </span>
          )}
          {error && <span className="text-[var(--danger)]">{error}</span>}
        </div>
      </div>
    );
  }

  if (iconCircle) {
    return (
      <div className={className}>
        <Button
          type="button"
          variant="forest"
          size="icon"
          disabled={availableStock <= 0}
          aria-label={availableStock <= 0 ? t("card.outOfStock") : t("product.addToCart")}
          title={availableStock <= 0 ? t("card.outOfStock") : t("product.addToCart")}
          onClick={() => changeQuantity(1)}
          className="h-11 w-11 shrink-0 rounded-full shadow-xs"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        </Button>

        {error && (
          <div role="alert" aria-live="polite" className="mt-1 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        disabled={availableStock <= 0}
        onClick={() => changeQuantity(1)}
        className={cn("w-full rounded-lg", compactCard && "min-h-11 gap-1.5 px-2.5 text-xs")}
      >
        {availableStock <= 0 ? (
          t("card.outOfStock")
        ) : (
          <>
            <ShoppingBag className={cn("h-4 w-4 shrink-0", compactCard && "h-3.5 w-3.5")} aria-hidden="true" />
            <span className="truncate">{t("product.addToCart")}</span>
          </>
        )}
      </Button>

      {error && (
        <div role="alert" aria-live="polite" className="mt-1 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}
    </div>
  );
}
