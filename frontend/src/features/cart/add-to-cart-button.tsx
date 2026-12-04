"use client";

import { useState } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingBag } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  setSnapshotProductQuantityOptimistic,
  useCartSnapshot,
} from "@/features/cart/use-cart-snapshot";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AddToCartButton({
  productId,
  availableStock,
  sellerSlug,
  size = "default",
  className,
}: {
  productId: string;
  availableStock: number;
  sellerSlug?: string;
  size?: "default" | "sm";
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
  }

  if (isOwnShopProduct) {
    return (
      <div className={className}>
        <Button type="button" size={size} variant="secondary" disabled className="w-full">
          {t("product.ownShopItem")}
        </Button>
      </div>
    );
  }

  if (qtyInCart > 0) {
    return (
      <div className={cn("space-y-1.5", className)}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex min-h-11 items-center rounded-md border border-[var(--clay)] bg-[var(--offwhite)]">
            <button
              type="button"
              aria-label="Decrease cart quantity"
              onClick={() => changeQuantity(qtyInCart - 1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-l-md text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)]"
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
              onClick={() => changeQuantity(qtyInCart + 1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-r-md text-[var(--charcoal)] hover:bg-[var(--sand)] active:bg-[var(--sand-dark)] disabled:opacity-40"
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

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        disabled={availableStock <= 0}
        onClick={() => changeQuantity(1)}
        className="w-full"
      >
        {availableStock <= 0 ? (
          t("card.outOfStock")
        ) : (
          <>
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{t("product.addToCart")}</span>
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
