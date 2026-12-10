import type { Metadata } from "next";
import Link from "next/link";

import type { ContentPageDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { publicApiFetch } from "@/lib/server-api";

export const metadata: Metadata = {
  title: `Help & FAQ — ${t("brand.name")}`,
};

const faqs = [
  {
    q: "Do I need an account to browse?",
    a: "No. Guests can browse products, search categories, and read maker stories freely. An account is only needed for wishlists, checkout, order tracking, and verified reviews.",
  },
  {
    q: "What currency does ENQU MADE use?",
    a: "All prices, delivery fees, and order totals are shown and settled in Ethiopian Birr (ETB).",
  },
  {
    q: "Who can leave a product review?",
    a: "Only verified buyers whose order item has been marked DELIVERED can submit a review.",
  },
  {
    q: "How do I apply to sell handmade crafts?",
    a: "Create an account, visit Become a Seller, share your maker story and craft categories, and upload your private verification document for admin review.",
  },
];

export default async function HelpPage() {
  let remote: ContentPageDto | null = null;
  try {
    remote = await publicApiFetch<ContentPageDto>("/api/v1/content/help", 60);
  } catch {
    remote = null;
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14 space-y-8">
      <header className="surface-atelier rounded-3xl border border-[var(--sand-dark)]/80 p-6 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
          {t("brand.name")}
        </p>
        <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
          {remote?.title ?? t("footer.help")}
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Plain-language answers for buyers and Ethiopian artisans. See also{" "}
          <Link
            href="/how-rankings-work"
            className="font-semibold text-[var(--clay-strong)] hover:underline"
          >
            {t("footer.howRankingsWork")}
          </Link>
          .
        </p>
      </header>

      {remote && !remote.isDraft && (
        <div className="whitespace-pre-line rounded-2xl border border-[var(--sand-dark)] bg-white p-6 text-sm text-[var(--charcoal)]">
          {remote.bodyMarkdown}
        </div>
      )}

      <dl className="space-y-4">
        {faqs.map((item) => (
          <div
            key={item.q}
            className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-2"
          >
            <dt className="text-base font-bold text-[var(--charcoal)]">{item.q}</dt>
            <dd className="text-sm text-[var(--charcoal)]/85">{item.a}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
