import { redirect } from "next/navigation";

import { SignOutButton } from "@/features/auth/sign-out-button";
import { SellerNav } from "@/features/seller/seller-nav";
import { t } from "@/lib/i18n";
import { getServerSessionUser } from "@/lib/server-api";

export default async function SellerLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Fseller");
  }
  if (user.role !== "SELLER") {
    redirect(user.role === "ADMIN" ? "/admin" : "/account?forbidden=seller");
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--clay-strong)]">
            {t("seller.title")}
          </p>
          <p className="text-sm text-[var(--charcoal)]/80">{user.name}</p>
        </div>
        <SignOutButton />
      </div>

      <SellerNav />

      <div className="mt-6">{children}</div>
    </div>
  );
}
