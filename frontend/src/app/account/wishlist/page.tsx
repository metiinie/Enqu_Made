import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { ProductCard } from "@/features/catalogue/product-card";
import type { PublicProductSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { getServerSessionUser, serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AccountWishlistPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Faccount%2Fwishlist");
  }

  let items: PublicProductSummaryDto[] = [];
  let loadError: string | null = null;
  try {
    items = await serverApiFetch<PublicProductSummaryDto[]>("/api/v1/account/wishlist");
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Failed to load wishlist.";
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("nav.account")}
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
            {t("wishlist.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("wishlist.subtitle")}</p>
        </div>
        <Link href="/account" className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
          {t("nav.account")}
        </Link>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 text-sm text-[var(--danger)]"
        >
          {t("common.errorPrefix")} {loadError}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
          <p className="text-sm text-[var(--charcoal)]/75">{t("wishlist.empty")}</p>
          <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("home.exploreShop")}
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <ProductCard key={item.id} product={item} initialWishlisted />
          ))}
        </div>
      )}
    </div>
  );
}
