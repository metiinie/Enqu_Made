import Link from "next/link";
import { Star } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { AddToCartButton } from "@/features/cart/add-to-cart-button";
import { WishlistButton } from "@/features/catalogue/wishlist-button";
import type { PublicProductSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

export function ProductCard({
  product,
  initialWishlisted = false,
}: {
  product: PublicProductSummaryDto;
  initialWishlisted?: boolean;
}) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--sand)]">
        <Link href={`/products/${product.slug}`} className="block h-full w-full">
          {product.primaryImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.primaryImageUrl}
              alt={product.primaryImageAlt ?? product.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-[var(--charcoal)]/60">
              {product.categoryName}
            </div>
          )}
        </Link>

        <div className="absolute top-2.5 right-2.5">
          <WishlistButton
            productId={product.id}
            productTitle={product.title}
            initialSaved={initialWishlisted}
            compact
          />
        </div>

        {product.stock === 0 && (
          <span className="absolute bottom-2.5 left-2.5 rounded-md bg-[var(--charcoal)] px-2.5 py-1 text-xs font-semibold text-white">
            {t("card.outOfStock")}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <Link
            href={`/products/${product.slug}`}
            className="line-clamp-2 text-base font-semibold text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
          >
            {product.title}
          </Link>

          <p className="mt-1 text-xs text-[var(--muted)]">
            <Link href={`/artisans/${product.sellerSlug}`} className="hover:underline">
              {product.sellerShopName}
            </Link>{" "}
            · {product.sellerCity}
          </p>

          {product.leadTimeDays ? (
            <p className="mt-1.5 inline-block rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-medium text-[var(--charcoal)]">
              {t("product.leadTimeBadge", { days: product.leadTimeDays })}
            </p>
          ) : null}
        </div>

        <div className="mt-3 space-y-3 border-t border-[var(--sand)] pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-bold text-[var(--charcoal)]">{etb(product.priceMinor)}</p>

            {product.ratingAvg !== null ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--charcoal)]">
                <Star
                  className="h-3.5 w-3.5 fill-[var(--gold)] text-[var(--gold)]"
                  aria-hidden="true"
                />
                {product.ratingAvg.toFixed(1)} ({product.ratingCount})
              </span>
            ) : (
              <span className="text-xs text-[var(--charcoal)]/65">
                {t("card.notEnoughReviews")}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-start gap-2">
            <AddToCartButton
              productId={product.id}
              availableStock={product.stock}
              sellerSlug={product.sellerSlug}
              size="sm"
              className="flex-1"
            />
            <Link
              href={`/products/${product.slug}`}
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            >
              {t("card.viewProduct")}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
