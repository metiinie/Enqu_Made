"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Menu, Plus, Sparkles, User, X } from "lucide-react";

import { SignOutButton } from "@/features/auth/sign-out-button";
import { isSellerNavActive, SELLER_NAV_ITEMS, SellerNav } from "@/features/seller/seller-nav";
import { t } from "@/lib/i18n";

interface SellerShellProps {
  user: {
    name: string;
    email: string;
    sellerSlug?: string | null;
  };
  shop?: {
    shopName: string;
    city: string;
    status: string;
    slug: string;
  } | null;
  children: React.ReactNode;
}

function getCurrentSectionLabel(pathname: string): string {
  for (const item of SELLER_NAV_ITEMS) {
    if (isSellerNavActive(item.href, pathname)) {
      return t(item.labelKey);
    }
  }
  return t("seller.title");
}

function StudioBrand({ shopName }: { shopName?: string | null }) {
  return (
    <Link
      href="/seller"
      className="flex items-center gap-3 rounded-2xl focus-visible:outline-2 focus-visible:outline-[var(--seller-ink)]"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--seller-ink)] text-[var(--seller-accent)] shadow-xs">
        <Sparkles className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold tracking-tight text-[var(--seller-ink)]">
          {shopName || t("seller.title")}
        </p>
        <p className="truncate text-[11px] font-medium text-[var(--seller-muted)]">
          {t("brand.name")} · Studio
        </p>
      </div>
    </Link>
  );
}

export function SellerShell({ user, shop, children }: SellerShellProps) {
  const pathname = usePathname() ?? "/seller";
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const currentSection = getCurrentSectionLabel(pathname);
  const publicShopSlug = shop?.slug || user.sellerSlug;

  return (
    <div className="min-h-screen bg-[var(--seller-bg)] text-[var(--seller-ink)] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {/* Desktop Persistent Pinterest-style Studio Rail */}
      <aside
        aria-label="Seller Studio navigation"
        className="hidden border-r border-[var(--seller-border)] bg-[var(--seller-surface)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col"
      >
        <div className="border-b border-[var(--seller-border)] px-5 py-4">
          <StudioBrand shopName={shop?.shopName} />
          {shop && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)]">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--seller-ink)]"
                  aria-hidden="true"
                />
                {shop.status}
              </span>
              <span className="truncate rounded-full bg-[var(--seller-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--seller-muted-text)]">
                {shop.city}
              </span>
            </div>
          )}
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto px-3.5 py-5">
          <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--seller-muted)]">
            Workspace
          </p>
          <SellerNav variant="sidebar" />
        </div>

        <div className="space-y-3 border-t border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="truncate font-semibold text-[var(--seller-ink)]">{user.name}</p>
              <p className="truncate text-[11px] text-[var(--seller-muted-text)]">{user.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href={publicShopSlug ? `/artisans/${publicShopSlug}` : "/shop"}
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-2.5 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
            >
              <span className="truncate">{publicShopSlug ? t("seller.publicShopLink") : t("seller.marketplaceLink")}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--seller-muted)]" aria-hidden="true" />
            </Link>
            <Link
              href="/account"
              className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-2.5 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-bg)]"
            >
              <User className="h-3.5 w-3.5 shrink-0 text-[var(--seller-muted)]" aria-hidden="true" />
              <span className="truncate">{t("seller.customerAccountLink")}</span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-over Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Seller Studio navigation"
        >
          <div
            className="fixed inset-0 bg-[var(--seller-ink)]/45 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-76 max-w-[85vw] flex-col border-r border-[var(--seller-border)] bg-[var(--seller-surface)] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--seller-border)] px-4 py-3.5">
              <StudioBrand shopName={shop?.shopName} />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close Seller Studio navigation"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="no-scrollbar flex-1 overflow-y-auto px-3 py-4">
              <SellerNav variant="sidebar" onNavigate={() => setDrawerOpen(false)} />
            </div>

            <div className="space-y-3 border-t border-[var(--seller-border)] bg-[var(--seller-bg)]/60 p-4 text-xs">
              <div>
                <p className="font-semibold text-[var(--seller-ink)]">{user.name}</p>
                <p className="truncate text-[var(--seller-muted-text)]">{user.email}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href={publicShopSlug ? `/artisans/${publicShopSlug}` : "/shop"}
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-2.5 font-semibold text-[var(--seller-ink)]"
                >
                  <span className="truncate">{publicShopSlug ? t("seller.publicShopLink") : t("seller.marketplaceLink")}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/account"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-2.5 font-semibold text-[var(--seller-ink)]"
                >
                  <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t("seller.customerAccountLink")}</span>
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Studio Content Column */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--seller-border)] bg-[var(--seller-surface)]/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open Seller Studio navigation"
                aria-expanded={drawerOpen}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--seller-border)] bg-[var(--seller-bg)] text-[var(--seller-ink)] hover:bg-[var(--seller-border)]/40 lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seller-accent)] px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-[var(--seller-ink)]">
                    {t("seller.title")}
                  </span>
                  <span className="truncate text-sm font-bold text-[var(--seller-ink)]">
                    {currentSection}
                  </span>
                  <span className="hidden rounded-full bg-[var(--seller-info)]/20 px-2 py-0.5 text-[11px] font-semibold text-[var(--seller-ink)] md:inline-flex">
                    EAT · ETB
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/account"
                aria-label={t("seller.customerAccountLink")}
                title={t("seller.customerAccountLink")}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-[var(--seller-border)] bg-[var(--seller-bg)] px-2.5 text-xs font-semibold text-[var(--seller-ink)] transition-colors hover:bg-[var(--seller-border)]/50 md:px-3.5"
              >
                <User className="h-4 w-4 shrink-0 text-[var(--seller-ink)]" aria-hidden="true" />
                <span className="hidden md:inline">{t("seller.customerAccountLink")}</span>
              </Link>
              <Link
                href="/seller/products/new"
                className="hidden min-h-11 items-center gap-1.5 rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 sm:inline-flex"
              >
                <Plus className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
                <span>{t("seller.navNewProduct")}</span>
              </Link>
              <SignOutButton />
            </div>
          </div>

          {/* Mobile / Tablet Quick Pill Strip for 8 Nav Items */}
          <div className="border-t border-[var(--seller-border)]/80 bg-[var(--seller-surface)] px-4 py-2 lg:hidden">
            <SellerNav variant="pills" />
          </div>
        </header>

        <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </div>
      </div>
    </div>
  );
}
