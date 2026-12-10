# Business rules

Anything marked **[CONFIRM]** is a proposal that the owner must approve. Build it as a Setting with the proposed default, show a warning in `/admin/settings` while it is unconfirmed (`settings.confirmed_at IS NULL`), and never hard-code it.

> Status: **v2 (enhanced)**. Sections 1-12 keep their v1 numbers. Rules that are new or changed in v2 are tagged **(v2)**. Sections 13-17 are new. Rationale for every change is in [ANALYSIS.md](./ANALYSIS.md).

## 1. Money
- Currency ETB only at launch. Store integer santim (`price_minor` in PostgreSQL/Python; `priceMinor` in JSON/TypeScript). 1 ETB = 100 santim. Helpers: `backend/app/core/money.py`, `frontend/src/lib/money.ts`; `etb(minor)` formats as "ETB 1,250" (omit decimals when zero, otherwise two: "ETB 1,250.50").
- Order totals, delivery fees, platform fees and refunds are always computed on the Python backend.
- OrderItems snapshot title, unit price and seller at purchase time; later product edits never change past orders.
- **(v2) Rounding:** all percentage maths uses integer arithmetic with half-up rounding: `round_half_up(amount * bps / 10000)` implemented as `(amount * bps + 5000) // 10000`. Aggregates (`net_sales_minor`, payouts, totals) use `BigInteger`.

## 2. Statuses
**Product:** `DRAFT → PENDING_REVIEW → PUBLISHED ⇄ PAUSED`, or `REJECTED` (with reason; seller edits return it to `DRAFT`). Publishing requires an APPROVED seller. Review mode is a setting: `moderation.productsRequireReview` (true = admin reviews every new listing; when false, a seller's `DRAFT → PUBLISHED` is direct) **[CONFIRM]**. Deleting is a soft delete (`deleted_at`) and never alters past orders.

**Seller:** `PENDING → APPROVED | REJECTED | NEEDS_INFO`; `NEEDS_INFO → PENDING` (seller resubmits); `APPROVED ⇄ SUSPENDED`. Only APPROVED shops are public. Suspension hides the shop and products, blocks new orders, but keeps order history and lets the seller finish open shipments.

**Order:** `PENDING_PAYMENT → PAID → COMPLETED`; alternatives `PENDING_PAYMENT → FAILED | EXPIRED | CANCELLED`.
- **(v2) Derivation after `PAID`:** the order status is derived whenever an item or shipment changes. When every item is terminal (`DELIVERED`, `CANCELLED`, `REFUNDED`): if at least one item has `delivered_at` set the order is `COMPLETED`; otherwise it is `CANCELLED`. A fully refunded delivered order stays `COMPLETED` (history shows the refund).

**Payment:** `INITIATED → SUCCESS | FAILED | PENDING` (`PENDING → SUCCESS | FAILED` via verification). **Refund:** `REQUESTED → APPROVED → PROCESSED | PENDING_MANUAL`, or `REJECTED`; `PENDING_MANUAL → PROCESSED`.

**Shipment and OrderItem (fulfilment) (v2):** fulfilment is tracked **per seller per order** on the `Shipment`. Forward-only: `PENDING → ACCEPTED → PREPARING → DISPATCHED → DELIVERED`; or `CANCELLED` (before dispatch). Items mirror their shipment's status in the same transaction. An individual item may additionally be `CANCELLED` (before dispatch) or `REFUNDED` (full refund). A partial refund keeps the item `DELIVERED` with `refunded_minor > 0`. Every change writes an `order_events` row (actor, time, from/to, note). Customer, seller and admin always see the same status and history.

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> ACCEPTED: seller accepts
  ACCEPTED --> PREPARING
  PREPARING --> DISPATCHED
  DISPATCHED --> DELIVERED
  PENDING --> CANCELLED: customer, seller, admin or SLA
  ACCEPTED --> CANCELLED: seller or admin
  PREPARING --> CANCELLED: seller or admin
  DELIVERED --> [*]
  CANCELLED --> [*]
```

**(v2) Who may perform each transition**
| Transition | Actor | Condition |
|---|---|---|
| Product submit / publish | Seller | Approved seller; passes validation (title, ≥1 image, price > 0, category) |
| Product approve / reject | Admin | Reject requires a reason; audit logged |
| Seller approve / reject / needs info / suspend | Admin | Reason required for all but approve; audit logged; email sent |
| Shipment accept → preparing → dispatched | Seller (owner) | Forward only; no skipping |
| Shipment delivered | Seller (owner) or Admin (override with note) | **[CONFIRM]** whether customer confirmation is also required (see section 14) |
| Shipment / item cancel | Customer (only while `PENDING`), Seller (until `DISPATCHED`, reason required), Admin (until `DELIVERED`), System (SLA) | Restocks; triggers refund (section 13) |
| Review hide | Admin | Reason required; audit logged |

## 3. Stock
- Checkout start creates the order `PENDING_PAYMENT` and **reserves stock** in one DB transaction using a conditional update (`UPDATE products SET stock = stock - :qty WHERE id = :id AND stock >= :qty`); if any line fails, the whole checkout rolls back with `STOCK_INSUFFICIENT` naming the product.
- **(v2) Deadlock avoidance:** update product rows in ascending `product_id` order.
- Reservation expires after `checkout.reservationMinutes` (default 30) if unpaid: the `expire_reservations` job marks the order `EXPIRED` and restocks.
- **(v2) Anti-hoarding:** a customer may hold at most `checkout.maxPendingOrders` (default 3) unpaid orders at once. Unique/one-of-a-kind items make hoarding visible, so this limit matters.
- Payment failure or order cancellation before dispatch restocks. A refund after delivery does not restock automatically (admin chooses per refund).
- Restocking must be idempotent: an order's stock is returned at most once (guard with the order/item status change in the same transaction).
- DB constraint `CHECK (stock >= 0)` is enforced in an Alembic migration.
- **(v2) Made-to-order:** `products.lead_time_days` (nullable). `NULL` = ready to ship. When set, the product page and checkout show "Made to order, ready in about N days" and the ETA includes it. `stock` then means the quantity the artisan can currently accept.

## 4. Checkout and payment flow
**(v2) Eligibility checks** (re-validated server-side at quote and at checkout): every product is `PUBLISHED` and not soft-deleted; every seller is `APPROVED`; a customer cannot buy their own shop's product (`SELF_PURCHASE_BLOCKED`); quantity ≤ stock and ≥ 1; the delivery city is in an active `DeliveryZone`; email verified if `auth.requireVerifiedEmailForCheckout`.

1. **(v2)** `POST /api/v1/checkout/quote` returns the full breakdown (items, delivery fee per seller shipment, delivery estimates, total) without creating anything, so the customer sees price + delivery + total before confirming. Customer-visible lines are: items subtotal (using each product's commission-inclusive listing price), delivery fees, total. Platform commission is automatically added onto each product's seller base price when computing the buyer listing price.
2. Customer submits checkout (`POST /api/v1/checkout`) with an `idempotencyKey`. A retry with the same key and same payload returns the same order; the same key with a different payload returns `IDEMPOTENCY_CONFLICT` (store `orders.idempotency_hash`).
3. Backend re-prices lines from the DB, groups items by seller into shipments, computes the delivery fee per shipment (section 6), creates `Order` + `Shipment`s + `OrderItem`s + `Payment(INITIATED)`, and reserves stock, all in one transaction.
4. Backend returns the provider checkout URL; the frontend redirects the customer.
5. The webhook (`POST /api/v1/payments/webhook/{provider}`) and the return page (`POST /api/v1/checkout/verify`) both call `payments_service.confirm_payment(tx_ref)` (see `docs/ARCHITECTURE.md` section 5). On success: Order `PAID`, shipments/items `PENDING`, platform fee snapshot stored per item, customer and sellers notified.
6. Seller works the order; the customer sees status updates.

## 5. Commission and earnings **[CONFIRM]**
- Setting `fees.commissionBps` (basis points; `500` = 5%) and optional `fees.commissionFixedMinor`. **Default: `500` (5%) [CONFIRM].** When set (`> 0`), the platform automatically adds `round_half_up(base_price_minor × bps / 10000)` onto the seller's base listing price (`Product.price_minor`) so buyers see and pay the single commission-inclusive price (`listing_price_minor = base_price_minor + commission_minor`), while the seller receives 100% of their base price (`base_price_minor`) upon delivery/settlement (minus any optional seller-side fixed fee or refunds). When `0` or `null`, commission markup is 0.
- `OrderItem` snapshots both `base_unit_price_minor` (seller's base unit price) and `unit_price_minor` (buyer's commission-inclusive unit price) at checkout. On payment confirmation (`confirm_payment`), `OrderItem.platform_fee_minor` snapshots `(unit_price_minor − base_unit_price_minor) × quantity + fixed`, where optional `fixed` applies once per item line (legacy rows with `base_unit_price_minor IS NULL` apply `round_half_up(line_total × bps / 10000) + fixed`).
- Sellers see the full breakdown (`basePriceMinor`, `commissionBps`, `commissionMinor`, `listingPriceMinor`) in seller product management and order details; buyers see the single inclusive listing price (`ETB 1,050`) across catalog, product detail, cart, and checkout.
- **(v2) Refund proportionality:** the retained fee is always recomputed from the *cumulative* refund, never from increments, to avoid rounding drift: `fee_retained = round_half_up(initial_platform_fee_minor × (line_total − refunded_minor) / line_total)`.
- **(v2) Delivery fee ownership:** when `delivery.mode = SELLER` the shipment's delivery fee is seller revenue (not subject to commission); when `ADMIN` it belongs to the platform. **[CONFIRM]**
- Seller estimated earnings = delivered net item sales (− platform fees, i.e. seller net base proceeds) + delivery fees owed to the seller.
- **(v2) Payouts (manual in MVP):** admin creates a `Payout` (method, reference) whose `payout_items` link the exact `order_items` being settled (each item can be settled once) and signed adjustments (for example a refund processed after the item was paid out becomes a negative line carried into the next payout). Admin marks the payout `PAID`; sellers see status and history. Only items delivered at least `payouts.holdDays` ago are payable. Settlement schedule: `payouts.cycleDays` **[CONFIRM]**. Seller balance = payable earnings − paid payouts, always derivable from the ledger.

## 6. Delivery **[CONFIRM]**
- MVP: seller-managed delivery or admin-coordinated delivery. Setting `delivery.mode` = `SELLER` | `ADMIN`.
- `DeliveryZone` rows (name, `cities`, `fee_minor`, `is_active`) define service areas and fees. Fee is per seller shipment, chosen by the customer's delivery city. **(v2)** Cities are canonical slugs from `backend/app/core/geo.py`; addresses and zones both select from that list (no free-text matching). Customers outside active zones cannot check out; the UI says why and suggests contacting support.
- Product page and checkout show delivery method, estimated timing and who is responsible before the customer confirms.
- Lost/damaged handling and return window are policy decisions (section 12); until confirmed, admin handles them through refunds/disputes (section 13).

## 7. Reviews
- A review attaches to one `OrderItem` (unique). Allowed only when the item is `DELIVERED` (not refunded in full) and the author is the order's customer.
- **(v2)** Allowed within `reviews.windowDays` (default 60) of `delivered_at`.
- Product stars 1-5 required; seller-experience stars 1-5 optional; written text optional (max 2000 chars, plain text).
- Editing: allowed within `reviews.editWindowDays` (default 7) **[CONFIRM]**; one review per order item.
- Seller: one public reply per review (max 1000 chars); cannot review themselves; cannot delete reviews.
- Admin: can hide a review that breaks the published review rules, with a reason; the row stays (status `HIDDEN`) and an `AuditLog` entry is written. Hidden reviews are excluded from averages.
- Display average stars + number of verified reviews + recent text. If a seller or product has fewer than `reviews.minCountToShowRating` (default 3) reviews, show "Not enough reviews yet" instead of an average.

## 8. Best-selling Artisans leaderboard
**Eligible sale:** an `OrderItem` where item status = `DELIVERED`, the order's payment status = `SUCCESS`, the item is **not** excluded (`rank_excluded_at IS NULL`, section 14), and **(v2)** `delivered_at <= now() − ranking.holdDays`. Cancelled, unpaid, failed and fully refunded items never count.

**Net sales (santim):** Σ over eligible items of `max(0, (unit_price_minor × quantity − refunded_minor) − platform_fee_minor)` (ranking by seller net/base proceeds minus refunds, excluding platform commission). The sale is attributed to the period containing `delivered_at`. A later refund reduces the net of the period of the original delivery and triggers a recompute.

**Periods** (all in `Africa/Addis_Ababa`, UTC+3, no DST): `WEEK` (Monday 00:00:00 to Sunday 23:59:59), `MONTH` (calendar month, Gregorian), `ALL_TIME`. Show the time zone and period dates on the page. **[CONFIRM week start and calendar]** (setting `leaderboard.weekStartsOn`).

**Sorting:** net sales desc → completed order count desc → verified rating average desc (counted only if the minimum review count is met; otherwise treated as lowest, i.e. `NULLS LAST`) → `seller_id` asc (deterministic).

**Filters:** all artisans, category (by items sold in that category), region/city of the seller. **(v2)** Category scope is precomputed in `sales_summaries.scope`. Region/city filters are applied at query time over the precomputed summaries and **re-rank within the filtered set**; the card shows that filtered rank, and the page says which filter is active.

**Seller card:** rank, shop name, photo, location, craft category, sales total or sales band, customer rating (or "Not enough reviews yet"), "View shop". Setting `leaderboard.salesDisplay` = `EXACT` | `BAND` (default `BAND`) **[CONFIRM privacy of sales totals]**. Bands (in `leaderboard.bandsMinor`): under ETB 10,000, 10,000-50,000, 50,000-100,000, 100,000+. The API never returns exact totals to the public when the display is `BAND`.

**Updates:** recompute the affected seller's summaries in the same transaction as: item marked `DELIVERED` (when `holdDays = 0`), refund processed, admin exclusion/inclusion, adjustment. The `rebuild_rankings` job (nightly; hourly when `holdDays > 0`) rebuilds all summaries, ranks and badges as a safety net. Never rely only on manual admin updates. Public pages read `SalesSummary`, not raw order tables.

**New Artisans:** sellers approved within `leaderboard.newArtisanDays` (default 60) **or** with fewer than `leaderboard.minOrdersToRank` (default 1) eligible sales appear in a "New Artisans" area (no rank, no low-rating label).

**Transparency:** `/how-rankings-work` explains the rules above in plain language and is linked from the leaderboard and the homepage section.

## 9. Sales Performance Score (optional, after enough data) **[CONFIRM]**
Label it "Seller Performance" or "Marketplace Score". Never call it a 5-star quality rating. Computed on the backend per seller per period; show the component breakdown to the seller and admin.

| Component | Weight | Calculation |
|---|---|---|
| Sales performance | 70% | Percentile of the seller's net sales among eligible artisans in the same period: `(# sellers with lower net sales) / (N − 1)`, scaled 0-100; if N = 1 use 100 |
| Order fulfilment | 20% | `completed / accepted` shipments for the period, excluding customer cancellations and events outside seller control per policy; scaled 0-100 |
| Verified buyer feedback | 10% | `(average stars − 1) / 4 × 100`, only when review count ≥ `reviews.minCountToShowRating`; otherwise omit the component, renormalise the other weights, and mark the score "Provisional" |

`score = Σ weight × component`. Launch with the simple leaderboard first; enable the score via `ranking.scoreEnabled` (default false).

## 10. Badges (configurable)
| Badge | Rule (defaults, editable in settings) |
|---|---|
| Top Seller | Top `badges.topSellerRank` (default 10) by net sales for the selected period or category |
| Rising Artisan | Approved within `leaderboard.newArtisanDays`, has early eligible sales, no serious policy issue |
| Highly Rated | Review average ≥ `badges.highlyRatedMin` (default 4.5) with ≥ `badges.highlyRatedMinCount` (default 10) verified reviews |
| Trusted Seller | Verification passed by admin AND fulfilment rate ≥ `badges.trustedFulfilmentMin` (default 90%) AND no open policy violation |

Badges never count fake, cancelled, unpaid, excluded or refunded transactions. Criteria are shown on `/how-rankings-work`. Awards are stored in `SellerBadge` with `awarded_at` and recalculated with the rankings.

## 11. Settings table (keys and defaults)
Defined once in a code registry (`SETTINGS_REGISTRY`: key, type, default, validator, `requires_confirm`, description). The `settings` table stores overrides plus `confirmed_at` / `confirmed_by_id`. A `requires_confirm` key shows a warning in `/admin/settings` until an admin explicitly confirms it (even when keeping the default). Every change writes an `AuditLog` entry.

| Key | Type | Default |
|---|---|---|
| `fees.commissionBps` | int \| null | 500 **[CONFIRM]** |
| `fees.commissionFixedMinor` | int \| null | null **[CONFIRM]** |
| `payouts.cycleDays` | int \| null | null **[CONFIRM]** |
| `payouts.holdDays` (v2) | int | 0 **[CONFIRM]** |
| `checkout.reservationMinutes` | int | 30 |
| `checkout.maxPendingOrders` (v2) | int | 3 |
| `delivery.mode` | SELLER \| ADMIN | ADMIN **[CONFIRM]** |
| `fulfilment.acceptWithinHours` (v2) | int \| null | 48 **[CONFIRM]** |
| `refunds.requestWindowDays` (v2) | int \| null | null **[CONFIRM]** |
| `moderation.productsRequireReview` | bool | true **[CONFIRM]** |
| `auth.requireVerifiedEmailForCheckout` (v2) | bool | false **[CONFIRM]** |
| `reviews.minCountToShowRating` | int | 3 |
| `reviews.editWindowDays` | int | 7 **[CONFIRM]** |
| `reviews.windowDays` (v2) | int | 60 |
| `leaderboard.salesDisplay` | EXACT \| BAND | BAND **[CONFIRM]** |
| `leaderboard.bandsMinor` | int[] | [1000000, 5000000, 10000000] |
| `leaderboard.newArtisanDays` | int | 60 |
| `leaderboard.minOrdersToRank` | int | 1 |
| `leaderboard.weekStartsOn` | MON \| SUN | MON **[CONFIRM]** |
| `ranking.holdDays` (v2) | int | 0 **[CONFIRM]** (recommend 3 at launch) |
| `ranking.scoreEnabled` | bool | false |
| `badges.topSellerRank` | int | 10 |
| `badges.highlyRatedMin` | float | 4.5 |
| `badges.highlyRatedMinCount` | int | 10 |
| `badges.trustedFulfilmentMin` | int | 90 |
| `uploads.maxImageMb` / `uploads.maxImagesPerProduct` | int | 5 / 8 |
| `notifications.adminCartEmailEnabled` | bool | false **[CONFIRM]** (queue immediate admin email in addition to live in-app alert when a product is added to cart) |

## 12. Policy content to draft with the owner (placeholders OK, never invent legal terms)
Terms of use, privacy notice, returns and refunds (window, reasons, evidence, who decides), delivery policy (area, timing, responsibility, lost/damaged), seller terms (verification, fees, prohibited items, fulfilment duties), review rules (what can be hidden). **(v2)** Pages live in `content_pages` (slug, title, Markdown body, `DRAFT`/`PUBLISHED`), are editable by admins, and are seeded with clearly marked `DRAFT: owner to confirm` placeholders. A `DRAFT` page renders the placeholder banner to the public; the launch checklist fails while any required policy page is still `DRAFT`.

## 13. Cancellations, returns, refunds and disputes (v2) **[CONFIRM]**
- **Customer cancellation:** while the shipment is `PENDING` (seller has not accepted), the customer can cancel the shipment or order. After `ACCEPTED` the customer must contact the seller/admin.
- **Seller decline/cancel:** allowed until `DISPATCHED` with a required reason (out of stock, cannot fulfil). Frequent seller cancellations lower the fulfilment rate.
- **Seller SLA:** a shipment still `PENDING` after `fulfilment.acceptWithinHours` is cancelled by the `expire_unaccepted` job, the customer is refunded in full, and both parties are notified.
- **Refund creation:** a refund is created automatically for cancelled paid shipments (`kind = ITEM` for each item plus `kind = DELIVERY_FEE` for the shipment's fee). Customers can request a refund after delivery within `refunds.requestWindowDays` using a reason code (`DAMAGED`, `NOT_AS_DESCRIBED`, `NOT_DELIVERED`, `OTHER`) and an optional note. Admin decides (approve full / partial / reject, with an admin note).
- **Amounts:** an item refund ≤ remaining item value; the sum of all refunds on an order ≤ the amount paid. The delivery fee is refunded when the shipment is cancelled before delivery or fails; after delivery it is refunded only if the admin marks it as seller/platform fault.
- **Processing:** if the provider supports refunds, call `PaymentProvider.refund`; otherwise `PENDING_MANUAL`. Processing a refund updates `refunded_minor`/`refunded_quantity`, the item status (`REFUNDED` when fully refunded), earnings, rankings and writes `order_events` and `AuditLog`.
- **Disputes (MVP):** handled as refund requests plus the admin's note; there is no separate dispute entity yet. Decision authority, evidence requirements and timelines are open decision 7.

## 14. Ranking integrity and anti-abuse (v2)
Rankings drive visibility and money, so they must resist gaming.
- **Self-purchase is blocked** at quote and checkout (the buyer's user must not own the seller shop of any line).
- **Admin exclusion:** an admin can exclude an order item from rankings with a reason (`rank_excluded_at`, `rank_excluded_reason`); it triggers a recompute and an audit entry. Excluded items still count for accounting and payouts.
- **Hold period:** `ranking.holdDays` delays eligibility so sales cannot be inflated and then refunded or disputed quickly. **[CONFIRM]**
- **Delivery confirmation:** sellers mark shipments `DELIVERED`. **[CONFIRM]** whether to also require a customer confirmation (or an automatic confirmation after N days) before a delivery counts toward rankings or payouts.
- **Anomaly report** (admin reports): sellers where one buyer accounts for more than 40% of eligible sales, repeat purchases by the same buyer within 7 days, buyers sharing a phone or address with the seller, and sudden spikes. Reports are advisory; humans decide.
- Verified-buyer reviews only; one review per delivered item; admin can hide abusive or fake reviews with an audit trail.

## 15. Accounts, privacy and data visibility (v2)
- **Registration:** name, email, password (min 8 characters, checked against a short common-password list), optional phone. Phone numbers are normalised to E.164 and validated for Ethiopian mobiles (`+2519XXXXXXXX` / `+2517XXXXXXXX`); input like `0911...` is accepted and normalised.
- **Seller ↔ customer data:** a seller sees only the data needed to fulfil their own shipments (recipient name, phone, delivery address, order note). A seller never sees the customer's email, other orders or payment details. Customers see seller shop info, never payout or verification data.
- **Account deletion:** anonymise the user (name → "Deleted user", email/phone nulled or tombstoned, sessions revoked, addresses deleted, wishlist/cart deleted) while retaining order, payment and refund records. Blocked while the user has open orders or an active seller shop with unpaid balance.
- **Public profile data:** only shop name, bio, city/region, images, categories, ratings. No exact workshop address unless the artisan chooses to publish it.
- **Retention:** sessions and tokens purged after expiry; audit logs and financial records retained per the policy agreed with the owner/counsel.

## 16. Notifications (v2)
All emails go through `email_outbox` (ARCHITECTURE section 11). SMS is a later channel.
| Event | Customer | Seller | Admin |
|---|---|---|---|
| Registered | Verify email | - | - |
| Order placed + payment confirmed | Confirmation | New order | - |
| Payment failed / order expired | Notice | - | - |
| Shipment accepted / dispatched / delivered | Status email | - | - |
| Shipment cancelled / SLA expiry | Notice + refund info | Notice | Queue entry |
| Refund requested / decided / processed | Updates | Notice if their item | Queue entry |
| Seller application submitted / decided | - | Decision email | Queue entry |
| Product approved / rejected | - | Decision email (with reason) | - |
| Review posted / seller reply | Reply notice | New review | - |
| Payout marked paid | - | Notice | - |
| Enquiry received / answered | Reply | New enquiry | - |

## 17. Identifiers and formats (v2)
- **Order number:** `EM-YYMMDD-XXXXXX` (EAT date + 6 characters of Crockford base32, no ambiguous letters), unique, generated server-side with collision retry. Shown to customers and sellers; internal ids stay UUIDs.
- **Slugs:** lower-case ASCII, hyphen-separated, unique; transliterate or fall back to `shop-<short id>` when a name is entirely Ethiopic script. Slugs for published shops/products are stable; renames keep a redirect from the old slug.
- **Dates:** stored UTC (`TIMESTAMPTZ`), serialised as ISO 8601 with `Z`, displayed in `Africa/Addis_Ababa`. Gregorian calendar for all rules; an Ethiopian-calendar display option is a later release.
- **Currency:** "ETB 1,250"; no other currency at MVP.
