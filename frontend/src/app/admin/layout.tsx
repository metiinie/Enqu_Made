import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { AdminNav } from "@/features/admin/admin-nav";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { t } from "@/lib/i18n";
import { getServerSessionUser } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Fadmin");
  }
  if (user.role !== "ADMIN") {
    redirect("/account?forbidden=admin");
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <header className="surface-atelier overflow-hidden rounded-2xl border border-[var(--sand-dark)] shadow-sm">
        <div className="tibeb-rule h-1 w-full" aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--forest-deep)] text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-[var(--forest)]/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--forest)]">
                  {t("admin.shellTitle")}
                </span>
                <span className="text-xs text-[var(--muted)]">EAT · Africa/Addis_Ababa</span>
              </div>
              <p className="mt-0.5 text-sm font-medium text-[var(--charcoal)]">
                {user.name} <span className="text-[var(--muted)]">({user.email})</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5")}
            >
              <span>View storefront</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <SignOutButton />
          </div>
        </div>

        <div className="border-t border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/75 px-4 py-3 sm:px-6">
          <AdminNav />
        </div>
      </header>

      <div className="mt-6 sm:mt-8">{children}</div>
    </div>
  );
}
