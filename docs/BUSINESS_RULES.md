# Business rules

Anything marked **[CONFIRM]** is a proposal from the brief that the owner must approve. Build it as a Setting with the proposed default, show a warning in `/admin/settings` while unconfirmed, and never hard-code it.

## 1. Money
- Currency ETB only at launch. Store integer santim (`price_minor` in PostgreSQL/Python; serialized as `priceMinor` in JSON/TypeScript). Helpers in `backend/app/core/money.py` and `frontend/src/lib/money.ts`: `etb(minor)` formats as "ETB 1,250" (omit decimals when zero).
- Order totals, delivery fees, platform fees and refunds are always computed on the Python backend.
- OrderItems snapshot title, unit price and seller at purchase time; later product edits never change past orders.

## 2. Statuses
**Product:** `DRAFT → PENDING_REVIEW → PUBLISHED ⇄ PAUSED`, or `REJECTED` (with reason). Publishing requires an APPROVED seller. Review mode is a setting: `moderation.productsRequireReview` (true = admin reviews every new listing before publication) **[CONFIRM]**.

**Seller:** `PENDING → APPROVED | REJECTED | NEEDS_INFO`; `APPROVED → SUSPENDED`. Only APPROVED shops are public. Suspension hides the shop and products but keeps order history.

**Order:** `PENDING_PAYMENT → PAID → COMPLETED`; alternatives `PENDING_PAYMENT → FAILED | EXPIRED | CANCELLED`. `COMPLETED` when every item is `DELIVERED`, `CANCELLED` or `REFUNDED`.

**Payment:** `INITIATED → SUCCESS | FAILED | PENDING`. **Refund:** `REQUESTED → APPROVED → PROCESSED | PENDING_MANUAL`, or `REJECTED`.

**OrderItem (fulfilment, per seller):** `PENDING → ACCEPTED → PREPARING → DISPATCHED → DELIVERED`; or `CANCELLED` (before dispatch), `REFUNDED`. Items only move forward; every change writes a `ShipmentEvent`/status history row with actor and time. Customer, seller and admin always see the same status.

## 3. Stock
- Checkout start creates the order `PENDING_PAYMENT` and **reserves stock** in one DB transaction using a conditional update (`UPDATE products SET stock = stock - :qty WHERE id = :id AND stock >= :qty`); if any line fails, the whole checkout rolls back with a clear message.
- Reservation expires after `checkout.reservationMinutes` (default 30) if unpaid: a scheduled backend job marks the order `EXPIRED` and restocks.
- Payment failure or order cancellation before dispatch restocks. Full refund after delivery does not restock automatically (admin chooses).
- DB constraint `CHECK (stock >= 0)` enforced in an Alembic migration.

## 4. Checkout and payment flow
1. Customer submits checkout (`POST /api/v1/checkout`) with an `idempotencyKey` (a retry returns the same order).
2. Backend re-prices lines from the DB, groups items by seller, computes delivery fee per seller shipment (section 6), creates `Order` + `OrderItem`s + `Payment(INITIATED)`, and reserves stock in one transaction.
3. Backend returns the provider checkout URL; frontend redirects the customer there.
4. Webhook (`POST /api/v1/payments/webhook/{provider}`) and return page (`POST /api/v1/checkout/verify`) both call `payments_service.confirm_payment(tx_ref)` (see `docs/ARCHITECTURE.md` section 5). On success: Order `PAID`, OrderItems `PENDING`, platform fee snapshot stored per item, notify customer and sellers.
5. Seller works the order; customer sees status updates.

## 5. Commission and earnings **[CONFIRM]**
- Setting `fees.commissionBps` (basis points; 1000 = 10%) and optional `fees.commissionFixedMinor`. **Default: unset (`null`).** While unset, platform fee = 0 and the admin dashboard shows "Commission not configured".
- `OrderItem.platform_fee_minor` (`platformFeeMinor`) is snapshotted when payment is confirmed. Refunds reduce the fee proportionally.
- Seller estimated earnings = delivered net item sales − platform fees. Settlement is manual in MVP: admin creates a `Payout` (method, reference) and marks it `PAID`; sellers see payout status. Settlement schedule: Setting `payouts.cycleDays` **[CONFIRM]**.

## 6. Delivery **[CONFIRM]**
- MVP: seller-managed delivery or admin-coordinated delivery. Setting `delivery.mode` = `SELLER` | `ADMIN`.
- `DeliveryZone` rows (name, cities, `fee_minor`, `is_active`) define service areas and fees. Fee is per seller shipment, chosen by the customer's delivery city. Customers outside active zones cannot check out; the UI says why.
- Product page and checkout show delivery method, estimated timing and who is responsible before the customer confirms.
- Lost/damaged handling and return window are policy decisions (section 12); until confirmed, admin handles via refunds/disputes.

## 7. Reviews
- A review attaches to one `OrderItem` (unique). Allowed only when the item is `DELIVERED` and the author is the order's customer.
- Product stars 1-5 required; seller-experience stars 1-5 optional; written text optional (max 2000 chars).
- Editing: allowed within `reviews.editWindowDays` (default 7) **[CONFIRM]**; one review per order item otherwise.
- Seller: one public reply per review; cannot review themselves, cannot delete reviews.
- Admin: can hide a review that breaks the published review rules, with a reason; the review row stays (status `HIDDEN`) and an `AuditLog` entry is written.
- Display average stars + number of verified reviews + recent text. If a seller or product has fewer than `reviews.minCountToShowRating` (default 3) reviews, show "Not enough reviews yet" instead of an average.

## 8. Best-selling Artisans leaderboard
**Eligible sale:** an `OrderItem` where item status = `DELIVERED` and the order's payment status = `SUCCESS`. Cancelled, unpaid, failed and fully refunded items never count.
**Net sales (santim):** Σ over eligible items of `unit_price_minor × quantity − refunded_minor`. The sale is attributed to the period containing `delivered_at`. A later refund reduces the net of the period of the original delivery and triggers a recompute.

**Periods** (all in `Africa/Addis_Ababa`, which is UTC+3 with no DST): `WEEK` (Monday 00:00 to Sunday 23:59:59), `MONTH` (calendar month, Gregorian), `ALL_TIME`. Show the time zone and period dates on the page. **[CONFIRM week start and calendar]**

**Sorting:** net sales desc → completed order count desc → verified rating average desc (only counted if the minimum review count is met) → `seller_id` asc (deterministic).

**Filters:** all artisans, category (by items sold in that category), region/city of the seller.

**Seller card:** rank, shop name, photo, location, craft category, sales total or sales band, customer rating (or "Not enough reviews yet"), "View shop". Setting `leaderboard.salesDisplay` = `EXACT` | `BAND` (default `BAND`) **[CONFIRM privacy of sales totals]**. Bands e.g. under 10k, 10k-50k, 50k-100k, 100k+ ETB (stored in settings).

**Updates:** recompute the affected seller's summaries (`SalesSummary`) in the same transaction as: item marked `DELIVERED`, refund processed, adjustment. A nightly job rebuilds all summaries and rank snapshots as a safety net. Never rely only on manual admin updates. Public pages read `SalesSummary`, not raw order tables.

**New Artisans:** sellers approved within `leaderboard.newArtisanDays` (default 60) or with fewer than `leaderboard.minOrdersToRank` (default 1) eligible sales appear in a "New Artisans" area (no rank, no low-rating label).

**Transparency:** `/how-rankings-work` explains the rules above in plain language and links from the leaderboard and homepage section.

## 9. Sales Performance Score (optional, after enough data) **[CONFIRM]**
Label it "Seller Performance" or "Marketplace Score". Never call it a 5-star quality rating. Computed on the backend per seller per period; show the component breakdown to the seller and admin.

| Component | Weight | Calculation |
|---|---|---|
| Sales performance | 70% | Percentile of the seller's net sales among eligible artisans in the same period: `(# sellers with lower net sales) / (N − 1)`, scaled 0-100; if N = 1 use 100 |
| Order fulfilment | 20% | `completed / accepted` orders for the period, excluding customer cancellations and events outside seller control per policy; scaled 0-100 |
| Verified buyer feedback | 10% | `(average stars − 1) / 4 × 100`, only when review count ≥ `reviews.minCountToShowRating`; otherwise omit this component and renormalise the other weights, and mark the score "Provisional" |

`score = Σ weight × component`. Launch with the simple leaderboard first; turn the score on via `ranking.scoreEnabled` (default false).

## 10. Badges (configurable)
| Badge | Rule (defaults, editable in settings) |
|---|---|
| Top Seller | Top `badges.topSellerRank` (default 10) by net sales for the selected period or category |
| Rising Artisan | Approved within `leaderboard.newArtisanDays`, has early eligible sales, no serious policy issue |
| Highly Rated | Review average ≥ `badges.highlyRatedMin` (default 4.5) with ≥ `badges.highlyRatedMinCount` (default 10) verified reviews |
| Trusted Seller | Verification passed by admin AND fulfilment rate ≥ `badges.trustedFulfilmentMin` (default 90%) AND no open policy violation |

Badges never count fake, cancelled, unpaid or refunded transactions. Badge criteria are shown on `/how-rankings-work`. Awards are stored in `SellerBadge` with `awarded_at` and recalculated with the rankings.

## 11. Settings table (keys and defaults)
| Key | Type | Default |
|---|---|---|
| `fees.commissionBps` | int \| null | null **[CONFIRM]** |
| `fees.commissionFixedMinor` | int \| null | null **[CONFIRM]** |
| `payouts.cycleDays` | int \| null | null **[CONFIRM]** |
| `checkout.reservationMinutes` | int | 30 |
| `delivery.mode` | SELLER \| ADMIN | ADMIN **[CONFIRM]** |
| `moderation.productsRequireReview` | bool | true **[CONFIRM]** |
| `reviews.minCountToShowRating` | int | 3 |
| `reviews.editWindowDays` | int | 7 |
| `leaderboard.salesDisplay` | EXACT \| BAND | BAND |
| `leaderboard.bandsMinor` | int[] | [1000000, 5000000, 10000000] |
| `leaderboard.newArtisanDays` | int | 60 |
| `leaderboard.minOrdersToRank` | int | 1 |
| `leaderboard.weekStartsOn` | MON \| SUN | MON **[CONFIRM]** |
| `ranking.scoreEnabled` | bool | false |
| `badges.topSellerRank` | int | 10 |
| `badges.highlyRatedMin` | float | 4.5 |
| `badges.highlyRatedMinCount` | int | 10 |
| `badges.trustedFulfilmentMin` | int | 90 |
| `uploads.maxImageMb` / `uploads.maxImagesPerProduct` | int | 5 / 8 |

## 12. Policy content to draft with the owner (placeholders OK, never invent legal terms)
Terms of use, privacy notice, returns and refunds (window, reasons, evidence, who decides), delivery policy (area, timing, responsibility, lost/damaged), seller terms (verification, fees, prohibited items, fulfilment duties), review rules (what can be hidden). Seed pages with clearly marked `DRAFT: owner to confirm` placeholders.
