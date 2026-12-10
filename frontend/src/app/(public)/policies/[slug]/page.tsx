import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { ApiError } from "@/lib/api";
import type { ContentPageDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { publicApiFetch } from "@/lib/server-api";

const FALLBACK_POLICY_PAGES: Record<string, { title: string; bodyMarkdown: string }> = {
  terms: {
    title: "Terms of Use",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nPlaceholder covering marketplace account responsibilities, acceptable conduct, and intellectual property for Ethiopian handmade listings.",
  },
  privacy: {
    title: "Privacy Notice",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nPlaceholder explaining how ENQU MADE collects only necessary account, order, delivery, and verification data, how admin access is logged, and how account deletion anonymises personal info while retaining financial records.",
  },
  returns: {
    title: "Returns & Refunds Policy",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nPlaceholder awaiting owner confirmation on return window, eligible reasons, photo/evidence requirements, and dispute resolution authority.",
  },
  delivery: {
    title: "Delivery Policy",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nPlaceholder awaiting owner confirmation on covered Ethiopian cities, estimated delivery timelines, seller vs. admin coordination, and lost/damaged parcel handling.",
  },
  "seller-terms": {
    title: "Seller Terms",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nPlaceholder awaiting owner confirmation on artisan verification documents, commission rates, payout settlement schedule, handmade authenticity rules, and fulfilment duties.",
  },
  "review-rules": {
    title: "Verified Review Rules",
    bodyMarkdown:
      "DRAFT: owner to confirm\n\nReviews may only be submitted by verified buyers of a DELIVERED order item within the published review window. Sellers may post one public reply and cannot delete reviews. Admins may hide rule-breaking reviews with a logged audit reason.",
  },
};

interface PolicyPageProps {
  params: Promise<{ slug: string }>;
}

const loadPolicyContent = cache(async function loadPolicyContent(
  slug: string
): Promise<{ title: string; bodyMarkdown: string; isDraft: boolean } | null> {
  try {
    const remote = await publicApiFetch<ContentPageDto>(
      `/api/v1/content/${encodeURIComponent(slug)}`,
      60
    );
    return {
      title: remote.title,
      bodyMarkdown: remote.bodyMarkdown,
      isDraft: remote.isDraft,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      const fb404 = FALLBACK_POLICY_PAGES[slug];
      return fb404 ? { ...fb404, isDraft: true } : null;
    }
    const fb = FALLBACK_POLICY_PAGES[slug];
    return fb ? { ...fb, isDraft: true } : null;
  }
});

export async function generateMetadata({ params }: PolicyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await loadPolicyContent(slug);
  if (!entry) return { title: `Not Found — ${t("brand.name")}` };
  return {
    title: `${entry.title}${entry.isDraft ? " (Draft)" : ""} — ${t("brand.name")}`,
  };
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { slug } = await params;
  const entry = await loadPolicyContent(slug);
  if (!entry) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14 space-y-6">
      {entry.isDraft && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-[var(--gold)] bg-[var(--gold)]/25 p-4 text-sm font-semibold text-[var(--charcoal)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t("policy.draftBanner")}</span>
        </div>
      )}

      <h1 className="font-display text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
        {entry.title}
      </h1>

      <div className="rounded-3xl border border-[var(--sand-dark)]/85 bg-white p-6 sm:p-8 space-y-3">
        {entry.isDraft && (
          <p className="font-mono text-xs uppercase text-[var(--clay-strong)]">
            DRAFT: owner to confirm
          </p>
        )}
        <div className="whitespace-pre-line text-base text-[var(--charcoal)]/90">
          {entry.bodyMarkdown}
        </div>
      </div>
    </div>
  );
}
