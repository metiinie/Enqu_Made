import Link from "next/link";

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
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--charcoal)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-lg font-bold">{t("brand.name")}</p>
          <p className="mt-2 max-w-xs text-sm text-[var(--charcoal)]/80">{t("brand.tagline")}</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--charcoal)]/75">
            Marketplace
          </h2>
          <ul className="mt-3 space-y-2 text-sm">
            {marketplaceLinks.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="hover:text-[var(--clay-strong)] hover:underline">
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--charcoal)]/75">
            Policies & Help
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {policyLinks.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="hover:text-[var(--clay-strong)] hover:underline">
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--charcoal)]/10 px-4 py-4">
        <p className="mx-auto max-w-6xl text-xs text-[var(--charcoal)]/75">
          {t("footer.copyright", { year })}
        </p>
      </div>
    </footer>
  );
}
