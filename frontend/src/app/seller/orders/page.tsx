import { SellerOrdersWorkspace } from "@/features/seller/seller-orders-workspace";
import type { SellerOrderSummaryDto } from "@/lib/auth-types";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerOrdersPage() {
  const orders = await serverApiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders");

  return <SellerOrdersWorkspace initialOrders={orders} />;
}
