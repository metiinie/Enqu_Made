# Data model

The source of truth is the SQLAlchemy 2.0 ORM definitions in `backend/app/models/` and Alembic migrations in `backend/alembic/versions/`. Create an ER diagram in `docs/er-diagram.md` (using Mermaid) after the first migration.

## Naming conventions
- **PostgreSQL & Python (SQLAlchemy):** `snake_case` tables (plural, e.g. `order_items`, `sales_summaries`) and columns (`price_minor`, `seller_id`, `delivered_at`).
- **JSON API & Frontend TypeScript:** `camelCase` (`priceMinor`, `sellerId`, `deliveredAt`) via Pydantic v2 alias generation.
- **Primary keys:** string UUID/CUID (`String(36)`, default UUIDv4 or CUID2 generated in Python).
- **Money:** integer santim (`BigInteger` or `Integer`, ending in `_minor`; 1 ETB = 100 santim). Never `FLOAT`/`DOUBLE` for money.
- **Timestamps:** `TIMESTAMPTZ` stored in UTC; displayed in `Africa/Addis_Ababa`.

## Enums
- `Role`: `CUSTOMER`, `SELLER`, `ADMIN`
- `UserStatus`: `ACTIVE`, `SUSPENDED`
- `SellerStatus`: `PENDING`, `NEEDS_INFO`, `APPROVED`, `REJECTED`, `SUSPENDED`
- `ProductStatus`: `DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `PAUSED`, `REJECTED`
- `OrderStatus`: `PENDING_PAYMENT`, `PAID`, `COMPLETED`, `FAILED`, `EXPIRED`, `CANCELLED`
- `PaymentStatus`: `INITIATED`, `PENDING`, `SUCCESS`, `FAILED`
- `ItemStatus`: `PENDING`, `ACCEPTED`, `PREPARING`, `DISPATCHED`, `DELIVERED`, `CANCELLED`, `REFUNDED`
- `RefundStatus`: `REQUESTED`, `APPROVED`, `PROCESSED`, `PENDING_MANUAL`, `REJECTED`
- `ShipmentStatus`: `PENDING`, `READY`, `DISPATCHED`, `DELIVERED`, `FAILED`
- `ReviewStatus`: `VISIBLE`, `HIDDEN`
- `RankPeriod`: `WEEK`, `MONTH`, `ALL_TIME`
- `BadgeType`: `TOP_SELLER`, `RISING_ARTISAN`, `HIGHLY_RATED`, `TRUSTED_SELLER`
- `PayoutStatus`: `PENDING`, `PAID`, `CANCELLED`
- `EnquiryStatus`: `OPEN`, `ANSWERED`, `CLOSED`
- `FeatureType`: `PRODUCT`, `ARTISAN`, `BANNER`, `CATEGORY`

## Entities
| Table / Model | Purpose | Key columns & constraints |
|---|---|---|
| `users` (`User`) | Account credentials, role and status | `id`, `name`, `email` (unique), `phone` (unique, nullable), `password_hash`, `role` (`CUSTOMER`), `status` (`ACTIVE`), `email_verified_at`, `created_at`, `updated_at` |
| `user_sessions` (`UserSession`) | Server-side cookie auth sessions | `id`, `user_id` (FK `users`, cascade), `token_hash` (unique), `expires_at`, `revoked_at`, `user_agent`, `ip_address`, `created_at` |
| `password_reset_tokens` (`PasswordResetToken`) | Single-use password reset tokens | `id`, `user_id` (FK `users`, cascade), `token_hash` (unique), `expires_at`, `used_at`, `created_at` |
| `seller_profiles` (`SellerProfile`) | Artisan shop profile, verification & payout info | `id`, `user_id` (unique FK `users`), `shop_name`, `slug` (unique), `bio`, `city`, `region`, `profile_image_url`, `cover_image_url`, `contact_preference`, `status` (`PENDING`), `status_reason`, `payout_info` (JSONB, encrypted at rest, never public), `applied_at`, `approved_at`, `verified_at`, `created_at`, `updated_at` |
| `seller_documents` (`SellerDocument`) | Private verification files for admin review | `id`, `seller_id` (FK `seller_profiles`), `kind` (`ID`, `BUSINESS_LICENSE`, `OTHER`), `file_key` (private storage key), `created_at` |
| `categories` (`Category`) | Configurable ordered craft categories (optional parent) | `id`, `name`, `slug` (unique), `parent_id` (self-FK), `position`, `is_active`, `created_at` |
| `seller_categories` | Many-to-many join between `seller_profiles` and `categories` | `(seller_id, category_id)` composite PK |
| `products` (`Product`) | Product listings with price, stock, attributes & moderation | `id`, `seller_id` (FK), `category_id` (FK), `title`, `slug` (unique), `description`, `materials`, `dimensions`, `attributes` (JSONB), `price_minor`, `currency` (`ETB`), `stock` (`CHECK (stock >= 0)`), `status` (`DRAFT`), `status_reason`, `published_at`, `deleted_at`, `created_at`, `updated_at` |
| `product_images` (`ProductImage`) | Ordered product photos with alt text | `id`, `product_id` (FK, cascade), `url`, `alt`, `position` |
| `addresses` (`Address`) | Customer delivery addresses | `id`, `user_id` (FK, cascade), `label`, `full_name`, `phone`, `city`, `sub_city`, `line1`, `notes`, `is_default`, `created_at` |
| `carts` (`Cart`) / `cart_items` (`CartItem`) | Logged-in cart (guest cart merges on login) | `carts.user_id` (unique FK); `cart_items`: `cart_id`, `product_id`, `quantity`, `UNIQUE(cart_id, product_id)` |
| `wishlist_items` (`WishlistItem`) | Customer saved products | `id`, `user_id`, `product_id`, `created_at`, `UNIQUE(user_id, product_id)` |
| `delivery_zones` (`DeliveryZone`) | Configurable service areas and shipment fees | `id`, `name`, `cities` (`TEXT[]`), `fee_minor`, `is_active`, `created_at` |
| `orders` (`Order`) | Order header: totals, payment status, address snapshot, reservation | `id`, `order_number` (unique), `customer_id` (FK), `status`, `payment_status`, `subtotal_minor`, `delivery_fee_minor`, `discount_minor`, `total_minor`, `currency` (`ETB`), `shipping_address` (JSONB snapshot), `customer_note`, `idempotency_key`, `reserved_until`, `placed_at`, `created_at`, `updated_at`, `UNIQUE(customer_id, idempotency_key)` |
| `order_items` (`OrderItem`) | Per-seller line items with price/fee snapshots & fulfilment status | `id`, `order_id` (FK), `product_id` (FK), `seller_id` (FK), `title_snapshot`, `unit_price_minor`, `quantity`, `status`, `platform_fee_minor`, `refunded_quantity`, `refunded_minor`, `delivered_at`, `created_at`, `updated_at` |
| `payments` (`Payment`) | Provider checkout & verification records | `id`, `order_id` (FK), `provider`, `tx_ref` (unique), `provider_ref`, `amount_minor`, `currency`, `status`, `raw_payload` (JSONB), `verified_at`, `created_at`, `updated_at`, `UNIQUE(provider, provider_ref)` |
| `refunds` (`Refund`) | Refund requests, decisions & manual/API processing | `id`, `order_id` (FK), `order_item_id` (FK, nullable), `payment_id` (FK, nullable), `amount_minor`, `reason`, `status`, `decided_by_id`, `created_at`, `processed_at` |
| `shipments` (`Shipment`) / `shipment_events` (`ShipmentEvent`) | Per-seller-per-order delivery record & immutable history | `shipments`: `order_id`, `seller_id`, `method`, `fee_minor`, `tracking_ref`, `status`, `UNIQUE(order_id, seller_id)`. `shipment_events`: `shipment_id` (cascade), `status`, `note`, `actor_id`, `created_at` |
| `reviews` (`Review`) | Verified-buyer review tied to one `OrderItem` | `id`, `order_item_id` (unique FK), `customer_id`, `product_id`, `seller_id`, `product_stars` (1-5), `seller_stars` (1-5, nullable), `body`, `status` (`VISIBLE`/`HIDDEN`), `hidden_reason`, `seller_response`, `seller_responded_at`, `created_at`, `updated_at` |
| `sales_summaries` (`SalesSummary`) | Precomputed leaderboard & performance snapshots | `id`, `seller_id`, `period`, `period_start`, `period_end`, `scope` (`"all"` or `category_id`), `net_sales_minor`, `completed_orders`, `accepted_orders`, `fulfilled_orders`, `rating_avg`, `rating_count`, `score`, `score_breakdown` (JSONB), `rank`, `computed_at`, `UNIQUE(seller_id, period, period_start, scope)` |
| `seller_badges` (`SellerBadge`) | Awarded configurable badges | `id`, `seller_id`, `type`, `scope`, `awarded_at`, `UNIQUE(seller_id, type, scope)` |
| `payouts` (`Payout`) | Manual seller settlement records | `id`, `seller_id`, `amount_minor`, `method`, `reference`, `status`, `period_start`, `period_end`, `created_by_id`, `paid_at`, `created_at` |
| `enquiries` (`Enquiry`) | Customer message to an artisan | `id`, `seller_id`, `product_id` (nullable), `customer_id` (nullable), `name`, `email`, `message`, `reply`, `status`, `created_at` |
| `homepage_features` (`HomepageFeature`) | Admin-curated homepage items (product, artisan, banner, category) | `id`, `type`, `ref_id`, `payload` (JSONB), `position`, `is_active`, `created_at` |
| `settings` (`Setting`) | Typed key/value platform configuration | `key` (PK), `value` (JSONB), `updated_by_id`, `updated_at` |
| `audit_logs` (`AuditLog`) | Immutable audit trail of sensitive admin actions | `id`, `actor_id` (FK `users`), `action`, `entity_type`, `entity_id`, `metadata` (JSONB), `created_at` |

## Invariants (enforce in services and, where possible, in PostgreSQL)
- `CHECK (stock >= 0)` on `products` (enforced via Alembic migration).
- `CHECK (refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity)` on `order_items`.
- `CHECK (product_stars BETWEEN 1 AND 5)` and `CHECK (seller_stars IS NULL OR seller_stars BETWEEN 1 AND 5)` on `reviews`.
- One review per `OrderItem` (`UNIQUE(order_item_id)`).
- One payment confirmation per provider reference (`UNIQUE(provider, provider_ref)`); `tx_ref` unique.
- `orders.idempotency_key` unique per customer (`UNIQUE(customer_id, idempotency_key)`).
- `order_items.seller_id` must equal `products.seller_id` at creation.
- Unique slugs (`seller_profiles.slug`, `products.slug`, `categories.slug`).
- Money fields end in `_minor` (DB/Python) / `Minor` (JSON/TS) and are integers. Timestamps are UTC in DB; displayed in `Africa/Addis_Ababa`.
- Use soft status changes (`status`, `deleted_at`) instead of deleting rows referenced by orders.

## Indexes (define in SQLAlchemy models & Alembic migrations; add more only with evidence)
- `seller_profiles(status)`
- `products(status, category_id)`, `products(seller_id)`, plus full-text search on `title`/`description` (PostgreSQL `tsvector` GIN index via Alembic migration; fall back to `ILIKE` if needed)
- `order_items(seller_id, status)`, `order_items(delivered_at)`, `order_items(order_id)`
- `orders(customer_id, created_at)`, `orders(status, reserved_until)`
- `reviews(product_id, status)`, `reviews(seller_id, status)`
- `sales_summaries(period, scope, period_start, rank)`
- `audit_logs(entity_type, entity_id)`, `audit_logs(actor_id, created_at)`
- `user_sessions(user_id)`, `user_sessions(expires_at)`

## Seed data (`python -m app.db.seed`)
1 admin, 6 categories (clothing and textiles, baskets, pottery, jewellery, leather goods, paintings), 3 approved sellers + 1 pending, ~20 products with placeholder images, 2 delivery zones, default `Settings`, sample orders in different states (paid, delivered, refunded), sample reviews, and sample draft policy pages.
