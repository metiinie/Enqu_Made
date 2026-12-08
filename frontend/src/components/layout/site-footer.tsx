"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { EnquLogo } from "@/components/brand/enqu-logo";
import { t } from "@/lib/i18n";

const marketplaceLinks = [
  { href: "/shop", labelKey: "nav.shop" as const },
  { href: "/artisans", labelKey: "nav.artisans" as const },
  { href: "/leaderboard", labelKey: "nav.leaderboard" as const },
  { href: "/how-rankings-work", labelKey: "footer.howRankingsWork" as const },
  { href: "/become-a-seller", labelKey: "nav.becomeSeller" as const },
];

const policyLinks = [
  { href: "/about", labelKey: "footer.about" as const },
  { href: "/help", labelKey: "footer.help" as const },
  { href: "/policies/terms", labelKey: "footer.terms" as const },
  { href: "/policies/privacy", labelKey: "footer.privacy" as const },
  { href: "/policies/returns", labelKey: "footer.returns" as const },
  { href: "/policies/delivery", labelKey: "footer.delivery" as const },
  { href: "/policies/seller-terms", labelKey: "footer.sellerTerms" as const },
  { href: "/policies/review-rules", labelKey: "footer.reviewRules" as const },
];

export function SiteFooter() {
  const pathname = usePathname() ?? "/";
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/seller" ||
    pathname.startsWith("/seller/")
  ) {
    return null;
  }

  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 bg-[var(--forest-deep)] pb-16 text-white md:pb-0">
      <div className="tibeb-rule" aria-hidden="true" />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="flex items-center gap-3">
            <EnquLogo size={44} className="h-11 w-11 ring-white/25" />
            <p className="font-display text-2xl font-semibold tracking-tight text-white">
              {t("brand.name")}
            </p>
          </div>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/75">
            {t("brand.tagline")} — {t("home.trustSubtitle")}
          </p>
          <p className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[var(--gold)]">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--clay-strong)]" />
            {t("home.heroPhotoCaption")}
          </p>
        </div>

        <div className="lg:col-span-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-white/60">
            Marketplace
          </h2>
          <ul className="mt-3.5 space-y-2.5 text-sm text-white/85">
            {marketplaceLinks.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="transition-colors hover:text-white hover:underline">
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-4">
          <h2 className="text-xs font-bold uppercase tracking-widest text-white/60">
            Policies & Help
          </h2>
          <ul className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm text-white/85">
            {policyLinks.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="transition-colors hover:text-white hover:underline">
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10 px-4 py-4">
        <p className="mx-auto max-w-6xl text-xs text-white/70">
          {t("footer.copyright", { year })}
        </p>
      </div>
    </footer>
  );
}
