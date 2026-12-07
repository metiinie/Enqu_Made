import type {
  ItemStatus,
  OrderStatus,
  PaymentStatus,
  ShipmentStatus,
} from "@/lib/auth-types";

export const ORDER_LIFECYCLE_STEPS = [
  "Order Placed",
  "Payment Verified",
  "Accepted",
  "Preparing",
  "Dispatched",
  "Delivered",
] as const;

export const SHIPMENT_STAGE_RANK: Record<ShipmentStatus, number> = {
  PENDING: 1,
  ACCEPTED: 2,
  PREPARING: 3,
  DISPATCHED: 4,
  DELIVERED: 5,
  CANCELLED: 0,
};

const ITEM_STAGE_RANK: Record<ItemStatus, number> = {
  PENDING: 1,
  ACCEPTED: 2,
  PREPARING: 3,
  DISPATCHED: 4,
  DELIVERED: 5,
  CANCELLED: 0,
  REFUNDED: 0,
};

export interface OrderProgressShipmentInput {
  id: string;
  sellerId: string;
  status: ShipmentStatus;
  method?: string;
  trackingRef?: string | null;
}

export interface OrderProgressItemInput {
  id: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug?: string;
  status: ItemStatus;
}

export interface OrderProgressInput {
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  shipments: OrderProgressShipmentInput[];
  items: OrderProgressItemInput[];
}

export interface ShipmentProgressSummary {
  shipmentId: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug: string | null;
  status: ShipmentStatus;
  statusLabel: string;
  trackingRef: string | null;
  stageRank: number;
  isCancelled: boolean;
  isDelivered: boolean;
}

export interface ComputedOrderProgress {
  activeStepIdx: number;
  allActiveDelivered: boolean;
  isMultiSeller: boolean;
  activeShipmentsCount: number;
  deliveredShipmentsCount: number;
  progressedShipmentsCount: number;
  allActiveAcceptedOrBeyond: boolean;
  anyActiveAcceptedOrBeyond: boolean;
  hasSplitProgress: boolean;
  shipments: ShipmentProgressSummary[];
}

export function humanizeShipmentStatus(status: ShipmentStatus): string {
  switch (status) {
    case "PENDING":
      return "Awaiting acceptance";
    case "ACCEPTED":
      return "Accepted";
    case "PREPARING":
      return "Preparing";
    case "DISPATCHED":
      return "Dispatched";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
  }
}

export function computeOrderProgress(order: OrderProgressInput): ComputedOrderProgress {
  const sellerLookup = new Map<string, { shopName: string; slug: string | null }>();
  for (const item of order.items) {
    if (!sellerLookup.has(item.sellerId)) {
      sellerLookup.set(item.sellerId, {
        shopName: item.sellerShopName,
        slug: item.sellerSlug ?? null,
      });
    }
  }

  const shipments: ShipmentProgressSummary[] = order.shipments.map((sh, index) => {
    const seller = sellerLookup.get(sh.sellerId);
    const stageRank = SHIPMENT_STAGE_RANK[sh.status] ?? 1;
    return {
      shipmentId: sh.id,
      sellerId: sh.sellerId,
      sellerShopName: seller?.shopName ?? `Artisan Shipment ${index + 1}`,
      sellerSlug: seller?.slug ?? null,
      status: sh.status,
      statusLabel: humanizeShipmentStatus(sh.status),
      trackingRef: sh.trackingRef ?? null,
      stageRank,
      isCancelled: sh.status === "CANCELLED",
      isDelivered: sh.status === "DELIVERED",
    };
  });

  const activeShipments = shipments.filter((sh) => !sh.isCancelled);
  const activeShipmentsCount = activeShipments.length;
  const deliveredShipmentsCount = activeShipments.filter((sh) => sh.isDelivered).length;
  const progressedShipmentsCount = activeShipments.filter((sh) => sh.stageRank >= 2).length;
  const isMultiSeller = shipments.length > 1;

  const isTerminalNegative =
    order.status === "CANCELLED" || order.status === "FAILED" || order.status === "EXPIRED";

  if (isTerminalNegative) {
    return {
      activeStepIdx: -1,
      allActiveDelivered: false,
      isMultiSeller,
      activeShipmentsCount,
      deliveredShipmentsCount,
      progressedShipmentsCount,
      allActiveAcceptedOrBeyond: false,
      anyActiveAcceptedOrBeyond: false,
      hasSplitProgress: false,
      shipments,
    };
  }

  if (order.status === "PENDING_PAYMENT") {
    return {
      activeStepIdx: 0,
      allActiveDelivered: false,
      isMultiSeller,
      activeShipmentsCount,
      deliveredShipmentsCount,
      progressedShipmentsCount,
      allActiveAcceptedOrBeyond: false,
      anyActiveAcceptedOrBeyond: false,
      hasSplitProgress: false,
      shipments,
    };
  }

  if (order.status === "COMPLETED") {
    return {
      activeStepIdx: 5,
      allActiveDelivered: true,
      isMultiSeller,
      activeShipmentsCount,
      deliveredShipmentsCount,
      progressedShipmentsCount,
      allActiveAcceptedOrBeyond: true,
      anyActiveAcceptedOrBeyond: true,
      hasSplitProgress: false,
      shipments,
    };
  }

  if (order.status !== "PAID") {
    return {
      activeStepIdx: -1,
      allActiveDelivered: false,
      isMultiSeller,
      activeShipmentsCount,
      deliveredShipmentsCount,
      progressedShipmentsCount,
      allActiveAcceptedOrBeyond: false,
      anyActiveAcceptedOrBeyond: false,
      hasSplitProgress: false,
      shipments,
    };
  }

  // Order is PAID: overall milestone is the minimum stage reached by EVERY active shipment
  let ranks: number[] = activeShipments.map((sh) => sh.stageRank);
  if (ranks.length === 0) {
    const activeItems = order.items.filter(
      (it) => it.status !== "CANCELLED" && it.status !== "REFUNDED"
    );
    ranks = activeItems.map((it) => ITEM_STAGE_RANK[it.status] ?? 1);
  }

  if (ranks.length === 0) {
    return {
      activeStepIdx: 1,
      allActiveDelivered: false,
      isMultiSeller,
      activeShipmentsCount,
      deliveredShipmentsCount,
      progressedShipmentsCount,
      allActiveAcceptedOrBeyond: false,
      anyActiveAcceptedOrBeyond: false,
      hasSplitProgress: false,
      shipments,
    };
  }

  const minRank = Math.min(...ranks);
  const maxRank = Math.max(...ranks);
  const allActiveDelivered = minRank >= 5;

  return {
    activeStepIdx: minRank,
    allActiveDelivered,
    isMultiSeller,
    activeShipmentsCount,
    deliveredShipmentsCount,
    progressedShipmentsCount,
    allActiveAcceptedOrBeyond: minRank >= 2,
    anyActiveAcceptedOrBeyond: maxRank >= 2,
    hasSplitProgress: minRank !== maxRank,
    shipments,
  };
}
