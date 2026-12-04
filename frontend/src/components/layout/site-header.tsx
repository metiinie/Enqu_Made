"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, ShoppingBag, User, X } from "lucide-react";

import { useCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { t } from "@/lib/i18n";

const primaryLinks = [
  { href: "/shop", labelKey: "nav.shop" as const },
  { href: "/artisans", labelKey: "nav.artisans" as const },
  { href: "/leaderboard", labelKey: "nav.leaderboard" as const },
  { href: "/become-a-seller", labelKey: "nav.becomeSeller" as const },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingNavHref, setPendingNavHref] = useState<string | null>(null);
  const { ready, isAuthenticated, user, totalUnits } = useCartSnapshot();

  useEffect(() => {
    setPendingNavHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const accountHref = !ready || isAuthenticated ? "/account" : "/login";
  const accountLabel = !ready || isAuthenticated ? t("nav.account") : t("nav.signIn");

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--charcoal)] hover:bg-[var(--sand)] md:hidden"
            aria-label={menuOpen ? t("nav.menuClose") : t("nav.menuOpen")}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMenuOpen((prev) => !prev)}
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
            <span
              className="inline-block h-3 w-3 rounded-full bg-[var(--clay)]"
              aria-hidden="true"
            />
            <span>{t("brand.name")}</span>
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
              className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--charcoal)]/60"
              aria-hidden="true"
            />
            <input
              id="header-search-desktop"
              name="q"
              type="search"
              placeholder={t("search.placeholder")}
              className="h-11 w-full rounded-md border border-[var(--charcoal)]/20 bg-white py-2 pr-3 pl-9 text-sm text-[var(--charcoal)] placeholder:text-[var(--charcoal)]/55 focus:border-[var(--clay)]"
            />
          </div>
        </form>

        <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex">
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
                    ? "text-sm font-bold text-[var(--clay-strong)] underline underline-offset-8"
                    : "text-sm font-medium text-[var(--charcoal)] hover:text-[var(--clay-strong)]"
                }
              >
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1">
          {user?.role === "SELLER" && (
            <Link
              href="/seller"
              className="hidden h-11 items-center rounded-md px-2.5 text-xs font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand)] xl:inline-flex"
            >
              {t("nav.sellerDashboard")}
            </Link>
          )}
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className="hidden h-11 items-center rounded-md px-2.5 text-xs font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand)] xl:inline-flex"
            >
              {t("nav.adminDashboard")}
            </Link>
          )}
          <Link
            href={accountHref}
            className="inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
            aria-label={accountLabel}
          >
            <User className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">{accountLabel}</span>
          </Link>
          <Link
            href="/cart"
            className="relative inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
            aria-label={
              totalUnits > 0 ? t("nav.cartCountAria", { count: totalUnits }) : t("nav.cart")
            }
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">{t("nav.cart")}</span>
            {totalUnits > 0 && (
              <span
                aria-live="polite"
                className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--clay)] px-1.5 py-0.5 text-xs font-bold leading-none text-white"
              >
                {totalUnits > 99 ? "99+" : totalUnits}
              </span>
            )}
          </Link>
        </div>
      </div>

      {/* Mobile-reachable search bar */}
      <div className="border-t border-[var(--sand)] px-4 py-2 md:hidden">
        <form action="/shop" method="get" role="search" className="flex items-center gap-2">
          <label htmlFor="header-search-mobile" className="sr-only">
            {t("search.placeholder")}
          </label>
          <div className="relative flex flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--charcoal)]/60"
              aria-hidden="true"
            />
            <input
              id="header-search-mobile"
              name="q"
              type="search"
              placeholder={t("search.placeholder")}
              className="h-11 w-full rounded-md border border-[var(--charcoal)]/20 bg-white py-2 pr-3 pl-9 text-sm text-[var(--charcoal)] placeholder:text-[var(--charcoal)]/55"
            />
          </div>
        </form>
      </div>

      {/* Accessible mobile menu */}
      {menuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="border-t border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-3 md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {primaryLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
            {user?.role === "SELLER" && (
              <li>
                <Link
                  href="/seller"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md px-3 text-base font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand)]"
                >
                  {t("nav.sellerDashboard")}
                </Link>
              </li>
            )}
            {user?.role === "ADMIN" && (
              <li>
                <Link
                  href="/admin"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md px-3 text-base font-semibold text-[var(--clay-strong)] hover:bg-[var(--sand)]"
                >
                  {t("nav.adminDashboard")}
                </Link>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}
