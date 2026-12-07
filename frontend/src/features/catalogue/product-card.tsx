import Link from "next/link";
import { Star } from "lucide-react";

import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { WishlistButton } from "@/features/catalogue/wishlist-button";
import type { PublicProductSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

export function ProductCard({
  product,
  initialWishlisted = false,
  view = "grid",
}: {
  product: PublicProductSummaryDto;
  initialWishlisted?: boolean;
  view?: "grid" | "list";
}) {
  const isList = view === "list";

  return (
    <article
      className={cn(
        "group flex min-w-0 overflow-hidden rounded-2xl border border-[var(--sand-dark)]/80 bg-white transition-all duration-200 hover:border-[var(--sand-dark)] hover:shadow-md",
        isList ? "flex-row" : "flex-col"
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden bg-[var(--sand)]",
          isList ? "aspect-square w-32 sm:w-44" : "aspect-[4/5] w-full"
        )}
      >
        <Link href={`/products/${product.slug}`} className="block h-full w-full">
          {product.primaryImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.primaryImageUrl}
              alt={product.primaryImageAlt ?? product.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none"
            />
          ) : (
            <div className="surface-atelier flex h-full w-full flex-col items-center justify-center p-3 text-center">
              <span className="font-display text-xs font-medium text-[var(--muted)]">
                {product.categoryName}
              </span>
            </div>
          )}
        </Link>

        <div className="absolute top-2 right-2">
          <WishlistButton
            productId={product.id}
            productTitle={product.title}
            initialSaved={initialWishlisted}
            compact
          />
        </div>

        {product.stock === 0 ? (
          <span className="absolute bottom-2 left-2 rounded-full bg-[var(--charcoal)]/92 px-2.5 py-1 text-[11px] font-semibold text-white">
            {t("card.outOfStock")}
          </span>
        ) : product.leadTimeDays ? (
          <span className="absolute bottom-2 left-2 rounded-full bg-[var(--offwhite)]/92 px-2.5 py-0.5 text-[11px] font-medium text-[var(--charcoal)] backdrop-blur-sm">
            ~{product.leadTimeDays}d
          </span>
        ) : null}
      </div>

      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col justify-between",
          isList ? "p-4 sm:p-5" : "p-3 sm:p-4"
        )}
      >
        <div className="min-w-0">
          {product.ratingAvg !== null ? (
            <p className="mb-1 inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[var(--charcoal)]">
              <Star
                className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
                aria-hidden="true"
              />
              <span>{product.ratingAvg.toFixed(1)}</span>
              <span className="font-normal text-[var(--muted)]">({product.ratingCount})</span>
            </p>
          ) : (
            <p className="mb-1 truncate text-[11px] font-medium text-[var(--muted)]">
              {t("card.notEnoughReviews")}
            </p>
          )}

          <Link
            href={`/products/${product.slug}`}
            className="font-display line-clamp-2 block text-[15px] font-semibold leading-snug text-[var(--charcoal)] transition-colors hover:text-[var(--clay-strong)] sm:text-base"
          >
            {product.title}
          </Link>

          <p className="mt-1 truncate text-xs text-[var(--muted)]">
            <Link
              href={`/artisans/${product.sellerSlug}`}
              className="hover:text-[var(--clay-strong)] hover:underline"
            >
              {product.sellerShopName}
            </Link>{" "}
            · {product.sellerCity}
          </p>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-sm font-bold tabular-nums text-[var(--charcoal)] sm:text-base">
            {etb(product.priceMinor)}
          </p>

          <AddToCartButton
            productId={product.id}
            availableStock={product.stock}
            sellerSlug={product.sellerSlug}
            size="sm"
            iconCircle
          />
        </div>
      </div>
    </article>
  );
}
