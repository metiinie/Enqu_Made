import { redirect } from "next/navigation";

import { AccountNav } from "@/features/auth/account-nav";
import { getServerSessionUser } from "@/lib/server-api";

export default async function AccountLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();
  if (user?.role === "ADMIN") {
    redirect("/admin");
  }
  return (
    <>
      {user && <AccountNav isSeller={user.role === "SELLER"} />}
      {children}
    </>
  );
}
