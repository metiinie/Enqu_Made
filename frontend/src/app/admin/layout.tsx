import { redirect } from "next/navigation";

import { AdminShell } from "@/features/admin/admin-shell";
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
    <AdminShell
      user={{
        name: user.name,
        email: user.email,
        role: user.role,
      }}
    >
      {children}
    </AdminShell>
  );
}
