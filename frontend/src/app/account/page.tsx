import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { AccountProfileForm } from "@/features/auth/account-profile-form";
import { DeleteAccountPanel } from "@/features/auth/delete-account-panel";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { t } from "@/lib/i18n";
import { getServerSessionUser } from "@/lib/server-api";
import { cn } from "@/lib/utils";

interface AccountPageProps {
  searchParams: Promise<{ forbidden?: string }>;
}

export default async function AccountPage({ searchParams }: AccountPageProps) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Faccount");
  }
  if (user.role === "ADMIN") {
    redirect("/admin");
  }

  const params = await searchParams;
  const forbiddenNotice =
    params.forbidden === "admin"
      ? t("account.forbiddenAdmin")
      : params.forbidden === "seller"
        ? t("account.forbiddenSeller")
        : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      {forbiddenNotice && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-sm font-medium text-[var(--danger)]"
        >
          {forbiddenNotice}
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-[var(--sand-dark)]/85 bg-white shadow-xs">
        <div className="tibeb-rule" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
                {t("brand.name")}
              </p>
              <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
                {t("account.title")}
              </h1>
              <p className="mt-1 text-base font-medium text-[var(--charcoal)]">{user.name}</p>
            </div>
            <SignOutButton />
          </div>

          <dl className="mt-6 grid gap-4 border-t border-[var(--sand)] pt-6 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                {t("account.emailLabel")}
              </dt>
              <dd className="mt-1 text-sm text-[var(--charcoal)]">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                {t("account.phoneLabel")}
              </dt>
              <dd className="mt-1 text-sm text-[var(--charcoal)]">
                {user.phone ?? t("account.phoneEmpty")}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                {t("account.roleLabel")}
              </dt>
              <dd className="mt-1 inline-flex rounded-full bg-[var(--sand)] px-3 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                {user.role}
              </dd>
            </div>
          </dl>

          <AccountProfileForm initialName={user.name} initialPhone={user.phone ?? ""} />

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/account/orders" className={cn(buttonVariants({ variant: "primary" }))}>
              {t("orders.title")}
            </Link>
            <Link href="/cart" className={cn(buttonVariants({ variant: "secondary" }))}>
              {t("nav.cart")}
            </Link>
            <Link
              href="/account/addresses"
              className={cn(buttonVariants({ variant: "secondary" }))}
            >
              {t("addresses.title")}
            </Link>
            <Link href="/account/wishlist" className={cn(buttonVariants({ variant: "secondary" }))}>
              {t("wishlist.title")}
            </Link>
            {user.role === "SELLER" ? (
              <Link href="/seller" className={cn(buttonVariants({ variant: "primary" }))}>
                {t("nav.sellerDashboard")}
              </Link>
            ) : (
              <Link
                href="/become-a-seller"
                className={cn(buttonVariants({ variant: "secondary" }))}
              >
                {user.sellerStatus
                  ? t("account.sellerApplicationStatus", { status: user.sellerStatus })
                  : t("nav.becomeSeller")}
              </Link>
            )}
          </div>
        </div>
      </div>

      <DeleteAccountPanel />
    </div>
  );
}
