# Data model

The source of truth is the SQLAlchemy 2.0 ORM definitions in `backend/app/models/` and the Alembic migrations in `backend/alembic/versions/`. Generate the full ER diagram into `docs/er-diagram.md` (Mermaid) after the first migration. The overview below is a starting point.

> Status: **v2 (enhanced)**. Items marked **(v2)** are new or changed. See [ANALYSIS.md](./ANALYSIS.md).

```mermaid
erDiagram
  users ||--o| seller_profiles : "owns shop"
  users ||--o{ orders : places
  users ||--o{ addresses : saves
  seller_profiles ||--o{ products : lists
  categories ||--o{ products : groups
  products ||--o{ product_images : has
  orders ||--|{ order_items : contains
  orders ||--o{ payments : "paid by"
  orders ||--o{ shipments : "split into"
  shipments ||--|{ order_items : groups
  products ||--o{ order_items : "snapshotted as"
  seller_profiles ||--o{ shipments : fulfils
  order_items ||--o| reviews : "reviewed by"
  order_items ||--o{ refunds : "refunded by"
  orders ||--o{ order_events : logs
  seller_profiles ||--o{ sales_summaries : ranked
  seller_profiles ||--o{ seller_badges : earns
  seller_profiles ||--o{ payouts : receives
  payouts ||--o{ payout_items : settles
```

## Naming conventions
- **PostgreSQL & Python (SQLAlchemy):** `snake_case`, plural tables (`order_items`, `sales_summaries`) and columns (`price_minor`, `seller_id`, `delivered_at`).
- **JSON API & TypeScript:** `camelCase` (`priceMinor`, `sellerId`, `deliveredAt`) via Pydantic v2 alias generation.
- **Primary keys (v2):** native PostgreSQL `UUID`, generated in Python with `uuid.uuid4()`. Human-facing identifiers are separate (`slug`, `order_number`). Exception: `settings.key` (text) and composite join-table keys.
- **Money:** integers in santim, column names end in `_minor`. `price_minor`, `unit_price_minor`, `fee_minor`, `amount_minor` use `Integer`; **all aggregates and ledgers (`net_sales_minor`, payout amounts, `subtotal_minor`, `total_minor`) use `BigInteger`**. Never `FLOAT`/`DOUBLE`/`NUMERIC` with decimals for money.
- **Timestamps:** `TIMESTAMPTZ`, stored in UTC; displayed in `Africa/Addis_Ababa`.
- **Reserved names (v2):** never name an ORM attribute `metadata` (reserved by SQLAlchemy). `audit_logs` uses `details`.
- **Enums:** PostgreSQL native enums or `VARCHAR` + `CHECK`; choose one in Phase 0C and use it everywhere. Prefer `VARCHAR` + `CHECK` (easier to migrate).
- **Constraint names:** use the naming convention in `db/base.py` so Alembic autogenerate is stable.

## Enums
- `Role`: `CUSTOMER`, `SELLER`, `ADMIN`
- `UserStatus`: `ACTIVE`, `SUSPENDED`
- `SellerStatus`: `PENDING`, `NEEDS_INFO`, `APPROVED`, `REJECTED`, `SUSPENDED`
- `DocumentKind`: `ID`, `BUSINESS_LICENSE`, `OTHER`
- `ProductStatus`: `DRAFT`, `PENDING_REVIEW`, `PUBLISHED`, `PAUSED`, `REJECTED`
- `OrderStatus`: `PENDING_PAYMENT`, `PAID`, `COMPLETED`, `FAILED`, `EXPIRED`, `CANCELLED`
- `PaymentStatus`: `INITIATED`, `PENDING`, `SUCCESS`, `FAILED`
- `ItemStatus` (v2): `PENDING`, `ACCEPTED`, `PREPARING`, `DISPATCHED`, `DELIVERED`, `CANCELLED`, `REFUNDED`
- `ShipmentStatus` (v2): `PENDING`, `ACCEPTED`, `PREPARING`, `DISPATCHED`, `DELIVERED`, `CANCELLED`
- `RefundStatus`: `REQUESTED`, `APPROVED`, `PROCESSED`, `PENDING_MANUAL`, `REJECTED`
- `RefundKind` (v2): `ITEM`, `DELIVERY_FEE`
- `RefundReason` (v2): `CANCELLED_BEFORE_DISPATCH`, `SELLER_CANCELLED`, `SLA_EXPIRED`, `DAMAGED`, `NOT_AS_DESCRIBED`, `NOT_DELIVERED`, `OTHER`
- `OrderEventType` (v2): `ORDER_PLACED`, `PAYMENT_SUCCEEDED`, `PAYMENT_FAILED`, `ORDER_EXPIRED`, `ORDER_CANCELLED`, `SHIPMENT_STATUS_CHANGED`, `ITEM_CANCELLED`, `REFUND_REQUESTED`, `REFUND_DECIDED`, `REFUND_PROCESSED`, `RANK_EXCLUSION_CHANGED`, `NOTE_ADDED`
- `ReviewStatus`: `VISIBLE`, `HIDDEN`
- `RankPeriod`: `WEEK`, `MONTH`, `ALL_TIME`
- `BadgeType`: `TOP_SELLER`, `RISING_ARTISAN`, `HIGHLY_RATED`, `TRUSTED_SELLER`
- `PayoutStatus`: `PENDING`, `PAID`, `CANCELLED`
- `PayoutItemKind` (v2): `SALE`, `ADJUSTMENT`
- `EnquiryStatus`: `OPEN`, `ANSWERED`, `CLOSED`
- `FeatureType`: `PRODUCT`, `ARTISAN`, `BANNER`, `CATEGORY`
- `ContentStatus` (v2): `DRAFT`, `PUBLISHED`
- `OutboxStatus` (v2): `PENDING`, `SENT`, `FAILED`

## Entities
| Table / Model | Purpose | Key columns & constraints |
|---|---|---|
| `users` (`User`) | Account credentials, role and status | `id`, `name`, `email` (unique, stored lower-case), `phone` (E.164, unique, nullable), `password_hash`, `role` (`CUSTOMER`), `status` (`ACTIVE`), `email_verified_at`, `deleted_at` (v2, anonymisation), `created_at`, `updated_at` |
| `user_sessions` (`UserSession`) | Server-side cookie sessions | `id`, `user_id` (FK, cascade), `token_hash` (unique), `expires_at`, `revoked_at`, `user_agent`, `ip_address`, `created_at` |
| `password_reset_tokens` | Single-use reset tokens | `id`, `user_id` (FK, cascade), `token_hash` (unique), `expires_at`, `used_at`, `created_at` |
| `email_verification_tokens` (v2) | Single-use email verification | `id`, `user_id` (FK, cascade), `token_hash` (unique), `expires_at`, `used_at`, `created_at` |
| `seller_profiles` (`SellerProfile`) | Shop profile, verification and payout info | `id`, `user_id` (unique FK), `shop_name`, `slug` (unique), `bio`, `city` (canonical slug), `region`, `profile_image_url`, `cover_image_url`, `contact_preference`, `owner_full_name`, `contact_phone`, `workshop_address`, `national_id_number`, `business_license_number`, `years_experience`, `status` (`PENDING`), `status_reason`, `payout_info` (encrypted JSON/bytea, never public), `applied_at`, `approved_at`, `verified_at`, `created_at`, `updated_at` |
| `seller_documents` | Private verification files | `id`, `seller_id` (FK), `kind`, `file_key` (private storage key), `original_filename`, `created_at` |
| `categories` | Ordered craft categories (optional parent) | `id`, `name`, `slug` (unique), `parent_id` (self-FK), `position`, `is_active`, `created_at` |
| `seller_categories` | Seller ↔ category (M:N) | `(seller_id, category_id)` composite PK |
| `products` (`Product`) | Listings with seller base price, stock, attributes, moderation | `id`, `seller_id` (FK), `category_id` (FK), `title`, `slug` (unique), `description`, `materials`, `dimensions`, `attributes` (JSONB), `price_minor` (seller base price, `CHECK > 0`), `currency` (`ETB`), `stock` (`CHECK (stock >= 0)`), `lead_time_days` (v2, nullable, `CHECK >= 0`), `status` (`DRAFT`), `status_reason`, `published_at`, `deleted_at`, `search_vector` (v2, generated `tsvector`), `created_at`, `updated_at` |
| `product_images` | Ordered photos with alt text | `id`, `product_id` (FK, cascade), `url`, `alt`, `position` |
| `addresses` | Customer delivery addresses | `id`, `user_id` (FK, cascade), `label`, `full_name`, `phone`, `city` (canonical slug), `sub_city`, `line1`, `notes`, `is_default`, `created_at` |
| `carts` / `cart_items` | Logged-in cart (guest cart merges on login) | `carts.user_id` (unique FK); `cart_items`: `cart_id`, `product_id`, `quantity` (`CHECK > 0`), `UNIQUE(cart_id, product_id)` |
| `wishlist_items` | Saved products | `id`, `user_id`, `product_id`, `created_at`, `UNIQUE(user_id, product_id)` |
| `delivery_zones` | Service areas and shipment fees | `id`, `name`, `cities` (`TEXT[]` of canonical city slugs), `fee_minor`, `is_active`, `created_at` |
| `orders` (`Order`) | Header: totals, payment status, address snapshot, reservation | `id`, `order_number` (unique), `customer_id` (FK), `status`, `payment_status`, `subtotal_minor`, `delivery_fee_minor`, `discount_minor` (always 0 in MVP), `total_minor`, `currency`, `shipping_address` (JSONB snapshot), `customer_note`, `idempotency_key`, `idempotency_hash` (v2), `reserved_until`, `placed_at`, `cancelled_at` (v2), `cancel_reason` (v2), `created_at`, `updated_at`, `UNIQUE(customer_id, idempotency_key)`, `CHECK (total_minor = subtotal_minor + delivery_fee_minor - discount_minor)` (v2) |
| `shipments` (`Shipment`) (v2 changed) | Per seller per order: the fulfilment unit | `id`, `order_id` (FK), `seller_id` (FK), `method` (`SELLER`/`ADMIN`), `fee_minor`, `tracking_ref`, `status` (`ShipmentStatus`), `accepted_at`, `dispatched_at`, `delivered_at`, `cancelled_at`, `created_at`, `updated_at`, `UNIQUE(order_id, seller_id)` |
| `order_items` (`OrderItem`) | Line items with price/fee snapshots | `id`, `order_id` (FK), `shipment_id` (FK, v2), `product_id` (FK), `seller_id` (FK), `title_snapshot`, `base_unit_price_minor` (nullable for legacy rows), `unit_price_minor` (buyer unit price incl. commission), `quantity` (`CHECK > 0`), `status` (`ItemStatus`), `initial_platform_fee_minor`, `platform_fee_minor`, `refunded_quantity`, `refunded_minor`, `delivered_at`, `rank_excluded_at` (v2), `rank_excluded_reason` (v2), `created_at`, `updated_at` |
| `order_events` (v2, replaces `shipment_events`) | **Immutable** timeline visible identically to customer, seller, admin | `id`, `order_id` (FK), `shipment_id` (nullable), `order_item_id` (nullable), `type` (`OrderEventType`), `from_status`, `to_status`, `actor_id` (nullable = system), `actor_role`, `note`, `created_at` |
| `payments` (`Payment`) | Provider checkout and verification records | `id`, `order_id` (FK), `provider`, `tx_ref` (unique), `provider_ref` (nullable), `amount_minor`, `currency`, `status`, `raw_payload` (JSONB, never returned by API), `verified_at`, `created_at`, `updated_at`, `UNIQUE(provider, provider_ref)` (NULLs allowed, many rows may be NULL until verified) |
| `refunds` (`Refund`) | Requests, decisions, processing | `id`, `order_id` (FK), `order_item_id` (FK, nullable), `payment_id` (FK, nullable), `kind` (v2), `amount_minor` (`CHECK > 0`), `reason_code` (v2), `customer_note` (v2), `admin_note` (v2), `status`, `requested_by_id` (v2), `decided_by_id`, `provider_refund_ref` (v2), `created_at`, `decided_at` (v2), `processed_at` |
| `reviews` (`Review`) | Verified-buyer review tied to one `OrderItem` | `id`, `order_item_id` (unique FK), `customer_id`, `product_id`, `seller_id`, `product_stars` (1-5), `seller_stars` (1-5, nullable), `body`, `status`, `hidden_reason`, `seller_response`, `seller_responded_at`, `created_at`, `updated_at` |
| `sales_summaries` | Precomputed leaderboard and performance snapshots | `id`, `seller_id`, `period`, `period_start`, `period_end`, `scope` (`"all"` or a `category_id`), `net_sales_minor` (`BigInteger`), `completed_orders`, `accepted_orders`, `fulfilled_orders`, `rating_avg`, `rating_count`, `score`, `score_breakdown` (JSONB), `rank`, `computed_at`, `UNIQUE(seller_id, period, period_start, scope)` |
| `seller_badges` | Awarded badges | `id`, `seller_id`, `type`, `scope`, `awarded_at`, `UNIQUE(seller_id, type, scope)` |
| `payouts` (`Payout`) | Manual seller settlement records | `id`, `seller_id`, `amount_minor` (`BigInteger`), `method`, `reference`, `status`, `period_start`, `period_end`, `created_by_id`, `paid_at`, `created_at` |
| `payout_items` (v2) | Ledger lines: which items/adjustments a payout settles | `id`, `payout_id` (FK), `order_item_id` (FK, nullable), `kind` (`SALE`/`ADJUSTMENT`), `amount_minor` (signed `BigInteger`), `note`; partial unique index `UNIQUE(order_item_id) WHERE kind = 'SALE'` so an item is settled once |
| `enquiries` | Customer message to an artisan | `id`, `seller_id`, `product_id` (nullable), `customer_id` (nullable), `name`, `email`, `message`, `reply`, `status`, `created_at` |
| `homepage_features` | Curated homepage items | `id`, `type`, `ref_id`, `payload` (JSONB), `position`, `is_active`, `created_at` |
| `settings` (`Setting`) | Typed overrides of the code registry | `key` (PK), `value` (JSONB), `confirmed_at` (v2), `confirmed_by_id` (v2), `updated_by_id`, `updated_at` |
| `audit_logs` (`AuditLog`) | Immutable trail of sensitive actions | `id`, `actor_id` (FK), `action`, `entity_type`, `entity_id`, `details` (JSONB, v2 renamed from `metadata`), `ip_address`, `request_id`, `created_at` |
| `content_pages` (v2) | Policy and static pages (terms, privacy, returns, delivery, seller terms, review rules, about, help) | `id`, `slug` (unique), `title`, `body_markdown`, `status` (`DRAFT`), `updated_by_id`, `updated_at` |
| `email_outbox` (v2) | Transactional outbox for emails | `id`, `to_email`, `template`, `payload` (JSONB), `status`, `attempts`, `next_attempt_at`, `last_error`, `created_at`, `sent_at`; index `(status, next_attempt_at)` |
| `admin_notifications` | Immediate admin notifications across cart additions and customer/seller activity | `id`, `kind`, `severity`, `title`, `message`, `href`, `actor_user_id` (nullable FK), `actor_label`, `entity_type`, `entity_id`, `details` (JSONB), `is_read`, `read_at`, `created_at` |
| `stored_media_blobs` | Durable database backing for local storage uploads (`products`, `sellers`, `seller-docs`) | `file_key` (PK), `bucket` (`public`/`private`), `content_type`, `data` (`BYTEA`/`BLOB`), `created_at` |
| `rate_limit_counters` (v2) | PostgreSQL-backed rate limiting | `key`, `window_start`, `count`, PK `(key, window_start)` |

## Invariants (enforce in services and, where possible, in PostgreSQL)
- `CHECK (stock >= 0)` on `products` (Alembic migration).
- `CHECK (refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity)` on `order_items`.
- `CHECK (product_stars BETWEEN 1 AND 5)` and `CHECK (seller_stars IS NULL OR seller_stars BETWEEN 1 AND 5)` on `reviews`.
- `CHECK (total_minor = subtotal_minor + delivery_fee_minor - discount_minor)` on `orders` (v2).
- One review per `OrderItem` (`UNIQUE(order_item_id)`).
- One payment confirmation per provider reference (`UNIQUE(provider, provider_ref)`); `tx_ref` unique.
- `orders.idempotency_key` unique per customer (`UNIQUE(customer_id, idempotency_key)`).
- `order_items.seller_id` must equal `products.seller_id` at creation and equal its shipment's `seller_id`.
- Items of one shipment share one seller (`order_items.shipment_id` → `shipments.seller_id` must match; enforce in service and test).
- Sum of `refunds.amount_minor` with status in (`APPROVED`, `PROCESSED`, `PENDING_MANUAL`) per order ≤ the successful payment amount (service-level, tested).
- An `order_item` appears in at most one `SALE` payout line (partial unique index).
- `order_events` and `audit_logs` are append-only (no UPDATE/DELETE from application code; optionally revoke privileges or add a trigger that raises).
- Unique slugs (`seller_profiles.slug`, `products.slug`, `categories.slug`, `content_pages.slug`).
- Money fields end in `_minor` and are integers. Timestamps are UTC in the DB.
- Use soft status changes (`status`, `deleted_at`) instead of deleting rows referenced by orders.

## Indexes (define in models and Alembic migrations; add more only with evidence)
- `seller_profiles(status)`
- `products(status, category_id)`, `products(seller_id)`, full-text `GIN(search_vector)` (use the `simple` text-search configuration so transliterated names are not mangled by stemming) and `GIN(title gin_trgm_ops)` via `pg_trgm` for typo-tolerant and partial matching (v2)
- `order_items(seller_id, status)`, `order_items(delivered_at)`, `order_items(order_id)`, `order_items(shipment_id)`
- `shipments(seller_id, status)`, `shipments(status, created_at)` (SLA job)
- `orders(customer_id, created_at)`, `orders(status, reserved_until)`
- `payments(status, created_at)` (reconciliation job)
- `reviews(product_id, status)`, `reviews(seller_id, status)`
- `sales_summaries(period, scope, period_start, rank)`
- `order_events(order_id, created_at)`
- `audit_logs(entity_type, entity_id)`, `audit_logs(actor_id, created_at)`
- `user_sessions(user_id)`, `user_sessions(expires_at)`
- `email_outbox(status, next_attempt_at)`

## Required PostgreSQL extensions (v2)
`pg_trgm`, `pgcrypto` (optional), and none other. Enable in the first migration.

## Seed data (`python -m app.db.seed`)
- Always (all environments): default categories (clothing and textiles, baskets, pottery, jewellery, leather goods, paintings), default settings registry values, 2 delivery zones, draft policy pages in `content_pages`, and the admin account from `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` (refuses default credentials in production).
- Demo only (`--demo`, never in production): 3 approved sellers + 1 pending, ~20 products with placeholder images, sample customers, sample orders in several states (paid, delivered, refunded, cancelled), sample reviews.
