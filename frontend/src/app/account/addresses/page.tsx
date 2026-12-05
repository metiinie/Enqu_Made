import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { AddressesManager } from "@/features/orders/addresses-manager";
import { t } from "@/lib/i18n";
import { getServerSessionUser } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AccountAddressesPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Faccount%2Faddresses");
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("nav.account")}
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
            {t("addresses.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("addresses.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/checkout" className={cn(buttonVariants({ variant: "primary", size: "sm" }))}>
            {t("addresses.backToCheckout")}
          </Link>
          <Link
            href="/account"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            {t("nav.account")}
          </Link>
        </div>
      </div>

      <AddressesManager />
    </div>
  );
}
