"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";

import { useCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const primaryLinks = [
  { href: "/shop", labelKey: "nav.shop" as const },
  { href: "/artisans", labelKey: "nav.artisans" as const },
  { href: "/leaderboard", labelKey: "nav.leaderboard" as const },
  { href: "/become-a-seller", labelKey: "nav.becomeSeller" as const },
];

function EnkuMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12 2L21 12L12 22L3 12L12 2Z" fill="var(--clay)" />
      <path
        d="M12 6.2L17.8 12L12 17.8L6.2 12L12 6.2Z"
        stroke="var(--offwhite)"
        strokeWidth="1.5"
      />
      <circle cx="12" cy="12" r="2.2" fill="var(--gold)" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [pendingNavHref, setPendingNavHref] = useState<string | null>(null);
  const { ready, isAuthenticated, user, totalUnits } = useCartSnapshot();

  useEffect(() => {
    setPendingNavHref(null);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen && !mobileSearchOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, mobileSearchOpen]);

  const accountHref = !ready || isAuthenticated ? "/account" : "/login";
  const accountLabel = !ready || isAuthenticated ? t("nav.account") : t("nav.signIn");

  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/seller" ||
    pathname.startsWith("/seller/")
  ) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--sand-dark)]/85 bg-[var(--offwhite)]/95 backdrop-blur-md">
      {/* Truthful marketplace trust bar + Ethiopian tibeb hairline */}
      <div className="bg-[var(--forest)] px-3 py-1.5 text-center text-[11px] font-medium tracking-wide text-white/95 sm:px-4 sm:text-xs">
        <p className="mx-auto max-w-6xl truncate">
          <span className="sm:hidden">{t("header.announcementMobile")}</span>
          <span className="hidden sm:inline">{t("header.announcement")}</span>
        </p>
      </div>
      <div className="tibeb-rule" aria-hidden="true" />

      <div className="mx-auto max-w-6xl px-4">
        {/* Top utility row: Brand | Search | Wishlist, Account, Cart */}
        <div className="flex items-center justify-between gap-2 py-2.5 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--charcoal)] hover:bg-[var(--sand)] md:hidden"
              aria-label={menuOpen ? t("nav.menuClose") : t("nav.menuOpen")}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setMobileSearchOpen(false);
              }}
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <Link
              href="/"
              className="flex items-center gap-2 rounded-sm text-lg font-bold tracking-tight text-[var(--charcoal)]"
            >
              <EnkuMark />
              <span className="font-display text-lg font-semibold tracking-tight sm:text-xl">
                {t("brand.name")}
              </span>
            </Link>
          </div>

          <form
            action="/shop"
            method="get"
            role="search"
            className="hidden max-w-md flex-1 items-center md:flex"
          >
            <label htmlFor="header-search-desktop" className="sr-only">
              {t("search.placeholder")}
            </label>
            <div className="relative flex w-full items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                id="header-search-desktop"
                name="q"
                type="search"
                placeholder={t("search.placeholder")}
                className="h-10 w-full rounded-full border border-[var(--sand-dark)] bg-white/95 py-2 pr-4 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 transition-colors focus:border-[var(--forest)] focus:bg-white"
              />
            </div>
          </form>

          <div className="flex items-center gap-0.5 sm:gap-1.5">
            <button
              type="button"
              aria-label={t("nav.searchToggle")}
              aria-expanded={mobileSearchOpen}
              aria-controls="mobile-search-panel"
              onClick={() => {
                setMobileSearchOpen((prev) => !prev);
                setMenuOpen(false);
              }}
              className={cn(
                "inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--charcoal)] hover:bg-[var(--sand)] md:hidden",
                mobileSearchOpen && "bg-[var(--sand)] text-[var(--forest)]"
              )}
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>

            {user?.role === "SELLER" && (
              <Link
                href="/seller"
                className="hidden h-10 items-center rounded-full bg-[var(--sand)] px-3 text-xs font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand-dark)] md:inline-flex"
              >
                {t("nav.sellerDashboard")}
              </Link>
            )}

            <Link
              href="/account/wishlist"
              className="hidden h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)] md:inline-flex"
            >
              <Heart className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <span>{t("nav.wishlist")}</span>
            </Link>

            <Link
              href={accountHref}
              className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)] sm:px-3"
              aria-label={accountLabel}
            >
              <User className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">{accountLabel}</span>
            </Link>

            <Link
              href="/cart"
              className="relative inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)] sm:px-3"
              aria-label={
                totalUnits > 0 ? t("nav.cartCountAria", { count: totalUnits }) : t("nav.cart")
              }
            >
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("nav.cart")}</span>
              {totalUnits > 0 && (
                <span
                  aria-live="polite"
                  className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--clay)] px-1.5 py-0.5 text-xs font-bold leading-none text-white tabular-nums"
                >
                  {totalUnits > 99 ? "99+" : totalUnits}
                </span>
              )}
            </Link>
          </div>
        </div>

        {/* Centered editorial category/discovery nav row on desktop */}
        <nav
          aria-label={t("nav.primaryAria")}
          className="hidden items-center justify-center gap-7 border-t border-[var(--sand)]/80 py-2 md:flex"
        >
          {primaryLinks.map((item) => {
            const activePath = pendingNavHref ?? pathname;
            const isActive = activePath === item.href || activePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setPendingNavHref(item.href)}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "text-sm font-bold text-[var(--forest)] underline decoration-2 underline-offset-8"
                    : "text-sm font-medium text-[var(--charcoal)] transition-colors hover:text-[var(--forest)]"
                }
              >
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* On-demand mobile search panel */}
      {mobileSearchOpen && (
        <div
          id="mobile-search-panel"
          className="border-t border-[var(--sand)] bg-[var(--offwhite)] px-4 py-2.5 md:hidden"
        >
          <form
            action="/shop"
            method="get"
            role="search"
            onSubmit={() => setMobileSearchOpen(false)}
            className="flex items-center gap-2"
          >
            <label htmlFor="header-search-mobile" className="sr-only">
              {t("search.placeholder")}
            </label>
            <div className="relative flex flex-1 items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                id="header-search-mobile"
                name="q"
                type="search"
                autoFocus
                placeholder={t("search.placeholder")}
                className="h-11 w-full rounded-full border border-[var(--sand-dark)] bg-white py-2 pr-4 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]"
              />
            </div>
          </form>
        </div>
      )}

      {/* Accessible mobile menu */}
      {menuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label={t("nav.mobileDrawerAria")}
          className="border-t border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-4 md:hidden"
        >
          <div className="space-y-4">
            <div>
              <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                {t("nav.exploreLabel")}
              </p>
              <ul className="mt-1 flex flex-col gap-0.5">
                {primaryLinks
                  .filter((item) => !(user?.role === "SELLER" && item.href === "/become-a-seller"))
                  .map((item) => {
                    const isActive =
                      pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMenuOpen(false)}
                          aria-current={isActive ? "page" : undefined}
                          className={cn(
                            "flex min-h-11 items-center rounded-lg px-3 text-base font-medium transition-colors",
                            isActive
                              ? "bg-[var(--sand)] font-semibold text-[var(--forest)]"
                              : "text-[var(--charcoal)] hover:bg-[var(--sand)]"
                          )}
                        >
                          {t(item.labelKey)}
                        </Link>
                      </li>
                    );
                  })}
                <li>
                  <Link
                    href="/how-rankings-work"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    {t("footer.howRankingsWork")}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="border-t border-[var(--sand-dark)]/70 pt-3">
              <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                {isAuthenticated ? t("nav.account") : "Account & Help"}
              </p>
              <ul className="mt-1 flex flex-col gap-0.5">
                <li>
                  <Link
                    href={accountHref}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    {accountLabel}
                  </Link>
                </li>
                {isAuthenticated && (
                  <li>
                    <Link
                      href="/account/orders"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                    >
                      {t("orders.title")}
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    href="/account/wishlist"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    {t("nav.wishlist")}
                  </Link>
                </li>
                {user?.role === "SELLER" && (
                  <li>
                    <Link
                      href="/seller"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-11 items-center rounded-lg px-3 text-base font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand)]"
                    >
                      {t("nav.sellerDashboard")}
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    href="/help"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    {t("footer.help")}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/about"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    {t("footer.about")}
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
