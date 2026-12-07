import { ServerLoadError } from "@/components/ui/server-load-error";
import { SellerOrdersWorkspace } from "@/features/seller/seller-orders-workspace";
import type { SellerOrderSummaryDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerOrdersPage() {
  let orders: SellerOrderSummaryDto[];
  try {
    orders = await serverApiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders");
  } catch (err) {
    return (
      <ServerLoadError
        surface="seller"
        message={err instanceof Error ? err.message : t("seller.errorFallback")}
      />
    );
  }

  return <SellerOrdersWorkspace initialOrders={orders} />;
}
