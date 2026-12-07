import { redirect } from "next/navigation";

import { SellerShell } from "@/features/seller/seller-shell";
import type { SellerDashboardDto, SellerProfileDto } from "@/lib/auth-types";
import { getServerSessionUser, serverApiFetch } from "@/lib/server-api";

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

  const [shop, dash] = await Promise.all([
    serverApiFetch<SellerProfileDto>("/api/v1/seller/shop").catch(() => null),
    serverApiFetch<SellerDashboardDto>("/api/v1/seller/dashboard").catch(() => null),
  ]);

  return (
    <SellerShell
      user={{
        name: user.name,
        email: user.email,
        sellerSlug: user.sellerSlug,
      }}
      shop={
        shop
          ? {
              shopName: shop.shopName,
              city: shop.city,
              status: shop.status,
              slug: shop.slug,
            }
          : null
      }
      counts={{
        pendingOrders: dash?.pendingItemsCount ?? 0,
        openEnquiries: dash?.openEnquiriesCount ?? 0,
      }}
    >
      {children}
    </SellerShell>
  );
}
