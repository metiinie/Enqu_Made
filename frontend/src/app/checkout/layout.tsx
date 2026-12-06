import { redirect } from "next/navigation";

import { getServerSessionUser } from "@/lib/server-api";

export default async function CheckoutLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();
  if (user?.role === "ADMIN") {
    redirect("/admin");
  }
  return children;
}
