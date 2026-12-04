import { redirect } from "next/navigation";

import { AdminNav } from "@/features/admin/admin-nav";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { t } from "@/lib/i18n";
import { getServerSessionUser } from "@/lib/server-api";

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
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <p className="text-sm text-[var(--charcoal)]/80">{user.email}</p>
        </div>
        <SignOutButton />
      </div>

      <AdminNav />

      <div className="mt-6">{children}</div>
    </div>
  );
}
