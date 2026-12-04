"use client";

import { usePathname, useRouter } from "next/navigation";
import { Heart } from "lucide-react";

import { toggleSnapshotWishlist, useCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface WishlistButtonProps {
  productId: string;
  productTitle: string;
  initialSaved?: boolean;
  compact?: boolean;
}

export function WishlistButton({
  productId,
  productTitle,
  initialSaved = false,
  compact = false,
}: WishlistButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { ready, isAuthenticated, wishlistedIds } = useCartSnapshot();

  const saved = ready && isAuthenticated ? wishlistedIds.has(productId) : initialSaved;

  async function toggle() {
    const result = await toggleSnapshotWishlist(productId);
    if (result.unauthenticated) {
      router.push(`/login?next=${encodeURIComponent(pathname || "/shop")}`);
      return;
    }
    if (pathname === "/account/wishlist") {
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={
        saved
          ? t("wishlist.removeAria", { title: productTitle })
          : t("wishlist.saveAria", { title: productTitle })
      }
      onClick={() => void toggle()}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-[var(--charcoal)]/20 bg-white px-3 text-xs font-semibold text-[var(--charcoal)] transition-colors hover:bg-[var(--sand)] active:bg-[var(--sand-dark)]",
        compact && "h-11 w-11 p-0"
      )}
    >
      <Heart
        className={cn("h-4 w-4", saved && "fill-[var(--clay)] text-[var(--clay)]")}
        aria-hidden="true"
      />
      {!compact && <span>{saved ? t("wishlist.saved") : t("wishlist.save")}</span>}
    </button>
  );
}
