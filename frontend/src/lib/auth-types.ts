/**
 * Shared TypeScript DTO contracts matching `/api/v1/*` camelCase responses.
 */

export type UserRole = "CUSTOMER" | "SELLER" | "ADMIN";
export type UserStatus = "ACTIVE" | "SUSPENDED";
export type SellerStatus = "PENDING" | "NEEDS_INFO" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type ProductStatus = "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "PAUSED" | "REJECTED";
export type DocumentKind = "ID" | "BUSINESS_LICENSE" | "OTHER";
export type ProductSortOption =
  | "newest"
  | "price_asc"
  | "price_desc"
  | "title_asc"
  | "top_rated"
  | "best_selling";
export type FeatureType = "PRODUCT" | "ARTISAN" | "BANNER" | "CATEGORY";
export type OrderStatus =
  "PENDING_PAYMENT" | "PAID" | "COMPLETED" | "FAILED" | "EXPIRED" | "CANCELLED";
export type PaymentStatus = "INITIATED" | "PENDING" | "SUCCESS" | "FAILED";
export type ItemStatus =
  "PENDING" | "ACCEPTED" | "PREPARING" | "DISPATCHED" | "DELIVERED" | "CANCELLED" | "REFUNDED";
export type ShipmentStatus =
  "PENDING" | "ACCEPTED" | "PREPARING" | "DISPATCHED" | "DELIVERED" | "CANCELLED";
export type RefundStatus = "REQUESTED" | "APPROVED" | "PROCESSED" | "PENDING_MANUAL" | "REJECTED";
export type PayoutStatus = "PENDING" | "PAID" | "CANCELLED";
export type EnquiryStatus = "OPEN" | "ANSWERED" | "CLOSED";
export type RankPeriod = "WEEK" | "MONTH" | "ALL_TIME";
export type BadgeType = "TOP_SELLER" | "RISING_ARTISAN" | "HIGHLY_RATED" | "TRUSTED_SELLER";
export type ReviewStatus = "VISIBLE" | "HIDDEN";
export type ContentStatus = "DRAFT" | "PUBLISHED";

export interface ContentPageDto {
  slug: string;
  title: string;
  bodyMarkdown: string;
  status: ContentStatus;
  isDraft: boolean;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  emailVerified?: boolean;
  sellerStatus: SellerStatus | null;
  sellerSlug: string | null;
  createdAt: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  position: number;
  isActive: boolean;
  createdAt: string;
}

export interface SellerDocumentSummaryDto {
  id: string;
  kind: string;
  originalFilename?: string | null;
  createdAt: string;
}

export interface SellerProfileDto {
  id: string;
  userId: string;
  shopName: string;
  slug: string;
  bio: string | null;
  city: string;
  region: string | null;
  profileImageUrl: string | null;
  coverImageUrl: string | null;
  contactPreference: string | null;
  ownerFullName?: string | null;
  contactPhone?: string | null;
  workshopAddress?: string | null;
  nationalIdNumber?: string | null;
  businessLicenseNumber?: string | null;
  yearsExperience?: number | null;
  status: SellerStatus;
  statusReason: string | null;
  appliedAt: string;
  approvedAt: string | null;
  verifiedAt: string | null;
  categories: CategoryItem[];
  documentCount: number;
  documents?: SellerDocumentSummaryDto[];
}

export interface MySellerApplicationDto {
  application: SellerProfileDto | null;
}

export interface ProductImageDto {
  id: string;
  url: string;
  alt: string | null;
  position: number;
}

export interface SellerProductDto {
  id: string;
  sellerId: string;
  categoryId: string;
  categoryName: string;
  title: string;
  slug: string;
  description: string;
  materials: string | null;
  dimensions: string | null;
  attributes: Record<string, unknown> | null;
  priceMinor: number;
  basePriceMinor?: number;
  commissionBps?: number;
  commissionMinor?: number;
  listingPriceMinor?: number;
  currency: string;
  stock: number;
  leadTimeDays?: number | null;
  status: ProductStatus;
  statusReason: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  images: ProductImageDto[];
}

export interface AdminOverview {
  totalUsers: number;
  totalCategories: number;
  activeCategories: number;
  unconfirmedSettingsCount: number;
  commissionConfigured: boolean;
  staleUnacceptedShipmentsCount?: number;
  pendingRefundsCount?: number;
  pendingManualRefundsCount?: number;
  pendingSellersCount?: number;
  unreadNotificationsCount?: number;
  activeCartsCount?: number;
  pendingProductsCount?: number;
  openEnquiriesCount?: number;
  pendingPayoutsCount?: number;
  totalOrdersCount?: number;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  sellerStatus: SellerStatus | null;
  sellerShopName: string | null;
  ordersCount?: number;
  activeCartItemsCount?: number;
  wishlistCount?: number;
  createdAt: string;
}

export interface AdminNotificationDto {
  id: string;
  kind: string;
  severity: string;
  title: string;
  message: string;
  href?: string | null;
  actorUserId?: string | null;
  actorLabel?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown> | null;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface AdminNotificationListDto {
  items: AdminNotificationDto[];
  total: number;
  unreadCount: number;
  limit: number;
  offset: number;
}

export interface AdminCartItemDto {
  productId: string;
  title: string;
  slug: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  availableStock: number;
  primaryImageUrl?: string | null;
}

export interface AdminActiveCartDto {
  cartId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  totalUnits: number;
  subtotalMinor: number;
  updatedAt: string;
  items: AdminCartItemDto[];
}

export interface AdminActiveCartListDto {
  items: AdminActiveCartDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminUserList {
  items: AdminUserItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminSellerDocumentDto {
  id: string;
  kind: string;
  originalFilename?: string | null;
  fileKey?: string;
  signedUrl: string;
  createdAt: string;
}

export interface AdminSellerDto {
  id: string;
  userId: string;
  applicantName: string;
  applicantEmail: string;
  shopName: string;
  slug: string;
  bio: string | null;
  city: string;
  region: string | null;
  profileImageUrl?: string | null;
  contactPreference: string | null;
  ownerFullName?: string | null;
  contactPhone?: string | null;
  workshopAddress?: string | null;
  nationalIdNumber?: string | null;
  businessLicenseNumber?: string | null;
  yearsExperience?: number | null;
  status: SellerStatus;
  statusReason: string | null;
  appliedAt: string;
  approvedAt: string | null;
  verifiedAt: string | null;
  categories: CategoryItem[];
  documents: AdminSellerDocumentDto[];
  payoutAccountsSummary?: SellerPayoutAccountDto[];
}

export interface AdminSellerListDto {
  items: AdminSellerDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminProductDto extends SellerProductDto {
  sellerShopName: string;
  sellerSlug: string;
  sellerStatus: SellerStatus;
}

export interface AdminProductListDto {
  items: AdminProductDto[];
  total: number;
  limit: number;
  offset: number;
}

export type SettingValueType = "int" | "int_or_null" | "float" | "bool" | "enum" | "int_list";

export interface SettingItem {
  key: string;
  value: number | boolean | string | number[] | null;
  defaultValue: number | boolean | string | number[] | null;
  valueType: SettingValueType;
  options: string[];
  group: string;
  label: string;
  description: string;
  requiresConfirmation: boolean;
  isConfirmed: boolean;
  confirmedAt?: string | null;
  confirmedById?: string | null;
  updatedById: string | null;
  updatedAt: string | null;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  ipAddress?: string | null;
  requestId?: string | null;
  createdAt: string;
}

export interface AuditLogList {
  items: AuditLogItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface PublicProductSummaryDto {
  id: string;
  title: string;
  slug: string;
  priceMinor: number;
  basePriceMinor?: number;
  commissionBps?: number;
  commissionMinor?: number;
  listingPriceMinor?: number;
  currency: string;
  stock: number;
  leadTimeDays?: number | null;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug: string;
  sellerCity: string;
  primaryImageUrl: string | null;
  primaryImageAlt: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  publishedAt: string | null;
}

export interface PublicProductDetailDto extends PublicProductSummaryDto {
  description: string;
  materials: string | null;
  dimensions: string | null;
  attributes: Record<string, unknown> | null;
  images: ProductImageDto[];
  deliveryMode: string;
  serviceCities: string[];
}

export interface PublicProductListDto {
  items: PublicProductSummaryDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface PublicArtisanSummaryDto {
  id: string;
  shopName: string;
  slug: string;
  bio: string | null;
  city: string;
  region: string | null;
  profileImageUrl: string | null;
  coverImageUrl: string | null;
  yearsExperience?: number | null;
  approvedAt: string | null;
  verifiedAt: string | null;
  isNewArtisan: boolean;
  rank?: number | null;
  completedSalesCount: number;
  ratingAvg: number | null;
  ratingCount: number;
  badges?: BadgeType[];
  categories: CategoryItem[];
}

export interface PublicArtisanDetailDto extends PublicArtisanSummaryDto {
  products: PublicProductSummaryDto[];
}

export interface BannerFeatureDto {
  id: string;
  payload: {
    title?: string;
    subtitle?: string;
    ctaLabel?: string;
    ctaHref?: string;
    imageUrl?: string;
  };
  position: number;
}

export interface HomepageFeedDto {
  banners: BannerFeatureDto[];
  categories: CategoryItem[];
  featuredProducts: PublicProductSummaryDto[];
  newArrivals: PublicProductSummaryDto[];
  bestSellingArtisans?: LeaderboardEntryDto[];
  featuredArtisans: PublicArtisanSummaryDto[];
  newArtisans: PublicArtisanSummaryDto[];
}

export interface HomepageFeatureDto {
  id: string;
  type: FeatureType;
  refId: string | null;
  payload: Record<string, unknown> | null;
  position: number;
  isActive: boolean;
  createdAt: string;
}

export interface CartLineDto {
  productId: string;
  title: string;
  slug: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  availableStock: number;
  primaryImageUrl: string | null;
  isAvailable: boolean;
  unavailableReason?: string | null;
}

export interface CartDto {
  items: CartLineDto[];
  subtotalMinor: number;
  currency: string;
  warnings?: string[];
}

export interface CanonicalCityDto {
  slug: string;
  nameEn: string;
  nameAm: string;
  region: string;
  inActiveZone: boolean;
  zoneName: string | null;
  feeMinor: number | null;
}

export interface AddressDto {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  city: string;
  subCity: string | null;
  line1: string;
  notes: string | null;
  isDefault: boolean;
  createdAt: string;
}

export interface DeliveryZoneDto {
  id: string;
  name: string;
  cities: string[];
  feeMinor: number;
  isActive: boolean;
}

export interface CheckoutQuoteShipmentDto {
  sellerId: string;
  shopName: string;
  feeMinor: number;
  method: string;
  estimate: string | null;
}

export interface CheckoutQuoteDto {
  shipments?: CheckoutQuoteShipmentDto[];
  subtotalMinor: number;
  shipmentCount: number;
  feePerShipmentMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  deliveryMode: string;
  zoneName: string;
  warnings?: string[];
}

export interface ShipmentEventDto {
  id: string;
  status: string;
  note: string | null;
  actorId: string | null;
  createdAt: string;
}

export interface OrderEventDto {
  id: string;
  shipmentId?: string | null;
  orderItemId?: string | null;
  type: string;
  fromStatus: string | null;
  toStatus: string | null;
  actorId: string | null;
  actorRole: string | null;
  note: string | null;
  createdAt: string;
}

export interface ShipmentDto {
  id: string;
  sellerId: string;
  method: string;
  feeMinor: number;
  trackingRef: string | null;
  status: ShipmentStatus;
  events: ShipmentEventDto[];
}

export interface OrderItemDto {
  id: string;
  shipmentId?: string | null;
  productId: string;
  sellerId: string;
  sellerShopName: string;
  sellerSlug: string;
  titleSnapshot: string;
  baseUnitPriceMinor?: number | null;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  status: ItemStatus;
  platformFeeMinor: number;
  refundedQuantity: number;
  refundedMinor: number;
  deliveredAt: string | null;
  rankExcludedAt?: string | null;
  rankExcludedReason?: string | null;
  hasReview: boolean;
  reviewId?: string | null;
  reviewProductStars?: number | null;
  reviewSellerStars?: number | null;
  reviewBody?: string | null;
}

export interface OrderSummaryDto {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  itemCount: number;
  placedAt: string;
  reservedUntil: string | null;
}

export interface OrderDetailDto {
  id: string;
  orderNumber: string;
  customerId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  shippingAddress: {
    label?: string | null;
    fullName?: string;
    phone?: string;
    city?: string;
    subCity?: string | null;
    line1?: string;
    notes?: string | null;
    zoneName?: string;
  };
  customerNote: string | null;
  reservedUntil: string | null;
  placedAt: string;
  txRef: string | null;
  paymentProvider?: string | null;
  items: OrderItemDto[];
  shipments: ShipmentDto[];
  events?: OrderEventDto[];
  refunds?: OrderRefundSummaryDto[];
}

export interface OrderRefundSummaryDto {
  id: string;
  orderItemId: string | null;
  amountMinor: number;
  reason: string;
  status: RefundStatus;
  createdAt: string;
  processedAt: string | null;
}

export interface RefundDto {
  id: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string | null;
  itemTitle: string | null;
  paymentId: string | null;
  amountMinor: number;
  reason: string;
  status: RefundStatus;
  decidedById: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface SellerOrderSummaryDto {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  sellerItemCount: number;
  sellerGrossMinor: number;
  sellerRefundedMinor: number;
  sellerFeeMinor: number;
  sellerNetMinor: number;
  shipmentStatus: string | null;
  placedAt: string;
}

export interface SellerOrderDetailDto {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingAddress: {
    label?: string | null;
    fullName?: string;
    phone?: string;
    city?: string;
    subCity?: string | null;
    line1?: string;
    notes?: string | null;
    zoneName?: string;
  };
  customerNote: string | null;
  placedAt: string;
  sellerGrossMinor: number;
  sellerRefundedMinor: number;
  sellerFeeMinor: number;
  sellerDeliveryFeeMinor?: number;
  sellerNetMinor: number;
  items: OrderItemDto[];
  shipment: ShipmentDto | null;
  events?: OrderEventDto[];
  refunds: RefundDto[];
}

export interface LowStockProductDto {
  id: string;
  title: string;
  slug: string;
  stock: number;
  status: ProductStatus;
}

export interface SellerDashboardDto {
  grossDeliveredSalesMinor: number;
  refundedDeliveredMinor: number;
  netDeliveredSalesMinor: number;
  platformFeesMinor: number;
  estimatedNetEarningsMinor: number;
  paidPayoutsMinor: number;
  pendingPayoutsMinor: number;
  availableBalanceMinor: number;
  completedOrdersCount: number;
  pendingItemsCount: number;
  openEnquiriesCount: number;
  lowStockProducts: LowStockProductDto[];
}

export interface PayoutDto {
  id: string;
  sellerId: string;
  sellerShopName: string;
  amountMinor: number;
  method: string | null;
  reference: string | null;
  status: PayoutStatus;
  periodStart: string | null;
  periodEnd: string | null;
  createdById: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface SellerEnquiryDto {
  id: string;
  sellerId: string;
  productId: string | null;
  productTitle: string | null;
  name: string;
  email: string;
  message: string;
  reply: string | null;
  status: EnquiryStatus;
  createdAt: string;
}

export interface AdminEnquiryDto extends SellerEnquiryDto {
  sellerShopName: string;
  sellerSlug: string;
}

export interface AdminEnquiryListDto {
  items: AdminEnquiryDto[];
  total: number;
  limit: number;
  offset: number;
  page?: number;
  pageSize?: number;
}

export interface AdminOrderSummaryDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  refundedMinor: number;
  itemCount: number;
  placedAt: string;
}

export interface AdminOrderListDto {
  items: AdminOrderSummaryDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminOrderDetailDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  shippingAddress: {
    label?: string | null;
    fullName?: string;
    phone?: string;
    city?: string;
    subCity?: string | null;
    line1?: string;
    notes?: string | null;
    zoneName?: string;
  };
  customerNote: string | null;
  placedAt: string;
  items: OrderItemDto[];
  shipments: ShipmentDto[];
  events?: OrderEventDto[];
  refunds: RefundDto[];
}

export interface CategorySalesReportDto {
  categoryId: string;
  categoryName: string;
  deliveredUnits: number;
  netSalesMinor: number;
}

export interface AdminReportsDto {
  grossPaidMerchandiseMinor: number;
  deliveryFeesCollectedMinor: number;
  processedRefundsMinor: number;
  netDeliveredMerchandiseMinor: number;
  platformFeesEarnedMinor: number;
  payoutsPaidMinor: number;
  ordersByStatus: Record<string, number>;
  approvedSellersCount: number;
  publishedProductsCount: number;
  topCategories: CategorySalesReportDto[];
}

export interface AdminAnomalyItemDto {
  kind: string;
  sellerId: string;
  shopName: string;
  detail: string;
}

export interface AdminAnomalyReportDto {
  generatedAt: string;
  items: AdminAnomalyItemDto[];
}

export interface PublicReviewItemDto {
  id: string;
  orderItemId: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  sellerId: string;
  sellerShopName: string;
  authorName: string;
  productStars: number;
  sellerStars: number | null;
  body: string | null;
  sellerResponse: string | null;
  sellerRespondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReviewListDto {
  ratingAvg: number | null;
  ratingCount: number;
  minCountToShowRating: number;
  items: PublicReviewItemDto[];
}

export interface AdminReviewItemDto extends PublicReviewItemDto {
  authorEmail: string;
  status: ReviewStatus;
  hiddenReason: string | null;
}

export interface AdminReviewListDto {
  items: AdminReviewItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface SellerBadgeDto {
  type: BadgeType;
  scope: string;
  awardedAt: string;
}

export interface LeaderboardEntryDto {
  rank: number;
  sellerId: string;
  shopName: string;
  slug: string;
  city: string;
  region: string | null;
  profileImageUrl: string | null;
  categories: CategoryItem[];
  salesDisplayMode: string;
  salesBandLabel: string;
  exactNetSalesMinor: number | null;
  completedOrders: number;
  ratingAvg: number | null;
  ratingCount: number;
  minCountToShowRating: number;
  scoreEnabled: boolean;
  performanceScore: number | null;
  badges: BadgeType[];
}

export interface LeaderboardDto {
  period: RankPeriod;
  scope: string;
  timezone: string;
  weekStartsOn: string;
  periodStartEat: string;
  periodEndEat: string | null;
  salesDisplayMode: string;
  scoreEnabled: boolean;
  minCountToShowRating: number;
  entries: LeaderboardEntryDto[];
}

export interface SellerPeriodPerformanceDto {
  period: RankPeriod;
  periodStartEat: string;
  periodEndEat: string | null;
  rank: number | null;
  netSalesMinor: number;
  salesBandLabel: string;
  completedOrders: number;
  acceptedOrders: number;
  fulfilledOrders: number;
  fulfilmentRatePct: number;
  ratingAvg: number | null;
  ratingCount: number;
  scoreEnabled: boolean;
  score: number | null;
  scoreBreakdown: {
    salesPercentile?: number;
    fulfilmentRate?: number;
    buyerFeedback?: number | null;
    provisional?: boolean;
    computedScore?: number;
  } | null;
}

export interface SellerPerformanceDto {
  timezone: string;
  minCountToShowRating: number;
  scoreEnabled: boolean;
  badges: SellerBadgeDto[];
  periods: SellerPeriodPerformanceDto[];
}

export interface SellerPayoutAccountDto {
  id: string;
  label?: string | null;
  method: string;
  bankOrProvider: string;
  accountName: string;
  maskedAccountNumber: string;
  isDefault: boolean;
  createdAt?: string | null;
}

export interface SellerPayoutMethodDto {
  configured: boolean;
  method: string | null;
  bankOrProvider: string | null;
  accountName: string | null;
  maskedAccountNumber: string | null;
  accounts?: SellerPayoutAccountDto[];
}

export interface CheckoutCreatedDto {
  order: OrderDetailDto;
  checkoutUrl: string;
  txRef: string;
}

export interface PublicSettingsDto {
  timezone: string;
  salesDisplay: "EXACT" | "BAND";
  weekStartsOn: "MON" | "SUN";
  bandsMinor: number[];
  minCountToShowRating: number;
  deliveryMode: "SELLER" | "ADMIN";
  productsRequireReview?: boolean;
  commissionBps?: number;
}
