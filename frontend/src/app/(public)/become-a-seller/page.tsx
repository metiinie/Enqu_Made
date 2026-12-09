import Link from "next/link";

import { SellerOnboardingStage } from "@/components/stageshow/SellerOnboardingStage";
import { buttonVariants } from "@/components/ui/button";
import { SellerApplicationForm } from "@/features/seller/seller-application-form";
import type { CategoryItem } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { getServerSessionUser, publicApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function BecomeASellerPage() {
  const user = await getServerSessionUser();
  let categories: CategoryItem[] = [];
  try {
    categories = await publicApiFetch<CategoryItem[]>("/api/v1/categories", 0);
  } catch {
    categories = [];
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
        {t("home.sellCtaEyebrow")}
      </p>
      <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
        {t("sellerApply.title")}
      </h1>
      <p className="mt-2 text-base text-[var(--muted)]">{t("sellerApply.subtitle")}</p>

      <div className="mt-6">
        <SellerOnboardingStage />
      </div>

      <div className="mt-8">
        {!user ? (
          <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8 space-y-4">
            <p className="text-sm text-[var(--charcoal)]">{t("sellerApply.signInPrompt")}</p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/login?next=%2Fbecome-a-seller"
                className={cn(buttonVariants({ variant: "primary" }))}
              >
                {t("nav.signIn")}
              </Link>
              <Link
                href="/register?next=%2Fbecome-a-seller"
                className={cn(buttonVariants({ variant: "secondary" }))}
              >
                {t("auth.createAccountLink")}
              </Link>
            </div>
          </div>
        ) : user.role === "ADMIN" ? (
          <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8 space-y-4">
            <p className="text-sm text-[var(--charcoal)]">{t("sellerApply.adminNotice")}</p>
            <Link href="/admin/sellers" className={cn(buttonVariants({ variant: "primary" }))}>
              {t("sellerApply.adminReviewLink")}
            </Link>
          </div>
        ) : user.role === "SELLER" ? (
          <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8 space-y-4">
            <p className="text-sm font-medium text-[var(--green-strong)]">
              {t("sellerApply.alreadyApproved")}
            </p>
            <Link href="/seller" className={cn(buttonVariants({ variant: "primary" }))}>
              {t("nav.sellerDashboard")}
            </Link>
          </div>
        ) : (
          <SellerApplicationForm categories={categories} />
        )}
      </div>
    </div>
  );
}
