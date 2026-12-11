# API contract

The backend exposes a versioned REST API under `/api/v1`. FastAPI generates the live OpenAPI schema at `/api/v1/openapi.json` (disabled or protected in production). This document is the human-readable contract; if code and this document disagree, fix one of them in the same PR.

> Status: **v2, new document.** v1 scattered endpoints across other docs. This is the single catalogue.

## 1. Conventions
| Topic | Rule |
|---|---|
| Base path | `/api/v1`. The browser calls it on the frontend origin (Next.js rewrite); SSR calls `API_INTERNAL_URL`. |
| Format | JSON, UTF-8, `camelCase` keys. Money as integer santim in `...Minor` fields. Dates as ISO 8601 UTC with `Z`. IDs are UUID strings. |
| Auth | Session cookie `enku_session` (`HttpOnly`). Public endpoints need none. |
| CSRF | Unsafe methods require `Origin` matching `FRONTEND_URL` and header `X-CSRF-Token` equal to cookie `enku_csrf` (obtain via `GET /auth/csrf`). Webhooks and cron are exempt. |
| Request ID | Every response carries `X-Request-ID`; it also appears in error bodies. |
| Pagination | `?page=1&pageSize=24` (max 50). Response: `{ "items": [...], "page": 1, "pageSize": 24, "total": 120 }`. |
| Sorting / filtering | Explicit allow-listed query parameters only; unknown ones are ignored. |
| Idempotency | `POST /checkout` requires `idempotencyKey` (UUID) in the body. |
| Rate limiting | `429` with `Retry-After` seconds; applied per section 4 of ARCHITECTURE. |
| Caching | Public GETs may send `Cache-Control` and `ETag`; authenticated responses are `private, no-store`. |
| Cross-tenant access | Returns `404`, not `403`. |

### Error envelope
```json
{
  "error": {
    "code": "STOCK_INSUFFICIENT",
    "message": "Only 1 of \"Woven basket\" is left.",
    "fields": { "items.0.quantity": ["Maximum available is 1"] },
    "requestId": "9f1c2e34-..."
  }
}
```
`message` is safe to show users (English, localisable later by `code`); `fields` is present only for validation errors.

### Error codes
| HTTP | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed JSON or parameters |
| 401 | `UNAUTHENTICATED` | Missing/expired session; invalid webhook signature |
| 401 | `INVALID_CREDENTIALS` | Login failed (generic) |
| 403 | `FORBIDDEN` | Role not allowed, suspended user, CSRF failure (`CSRF_FAILED`), seller not approved (`SELLER_NOT_APPROVED`), unverified email (`EMAIL_NOT_VERIFIED`) |
| 404 | `NOT_FOUND` | Missing or not owned by caller |
| 409 | `STOCK_INSUFFICIENT` | Not enough stock at checkout |
| 409 | `PRODUCT_UNAVAILABLE` | Product not published, seller not approved |
| 409 | `DELIVERY_NOT_AVAILABLE` | City not in an active zone |
| 409 | `SELF_PURCHASE_BLOCKED` | Buying from own shop |
| 409 | `INVALID_STATE_TRANSITION` | Illegal status change |
| 409 | `IDEMPOTENCY_CONFLICT` | Same key, different payload |
| 409 | `ALREADY_EXISTS` | Duplicate review, slug or email |
| 422 | `VALIDATION_ERROR` | Schema or rule validation (see `fields`) |
| 422 | `UPLOAD_REJECTED` | Wrong type, too large, too many images |
| 422 | `PAYMENT_AMOUNT_MISMATCH` | Provider amount differs from order total |
| 429 | `RATE_LIMITED` | Too many requests |
| 502 | `PROVIDER_ERROR` | Payment/storage provider failed |
| 500 | `INTERNAL_ERROR` | Unexpected; details only in logs |

## 2. Endpoint catalogue
Legend: **Auth** = `public`, `user` (any signed-in), `customer`, `seller` (approved), `admin`. **Phase** refers to `docs/BUILD_PLAN.md`.

### Platform
| Method & path | Auth | Phase | Notes |
|---|---|---|---|
| `GET /health` | public | 0 | Liveness |
| `GET /health/ready` | public | 0 | DB reachable, migrations at head |
| `GET /settings/public` | public | 1 | Non-sensitive settings the UI needs (leaderboard display mode, week start, bands, review count threshold, delivery mode, `productsRequireReview`, `commissionBps`) |

### Auth and account
| Method & path | Auth | Phase | Notes |
|---|---|---|---|
| `GET /auth/csrf` | public | 1 | Sets/refreshes `enku_csrf` |
| `POST /auth/register` | public | 1 | Rate limited; sends verification email |
| `POST /auth/login` | public | 1 | Rate limited; rotates session |
| `POST /auth/logout` | user | 1 | Revokes current session |
| `GET /auth/me` | user | 1 | Profile + role + seller status |
| `POST /auth/forgot-password` | public | 1 | Always 200 |
| `POST /auth/reset-password` | public | 1 | Revokes all sessions |
| `POST /auth/verify-email` · `POST /auth/resend-verification` | public / user | 1 | |
| `POST /auth/change-password` | user | 1 | Revokes other sessions |
| `GET/PATCH /account/profile` | user | 4 | Name, phone |
| `DELETE /account` | user | 7 | Anonymises (BUSINESS_RULES section 15) |
| `GET /account/addresses` · `POST /account/addresses` · `PATCH/DELETE /account/addresses/{id}` | customer | 4 | City from canonical list |
| `GET /cities` · `GET /delivery-zones` | public | 4 | Canonical Ethiopian cities with active delivery zone flags and fees |

### Discovery (public)
| Method & path | Phase | Notes |
|---|---|---|
| `GET /categories` | 1 | Active, ordered |
| `GET /products` | 3 | Params: `q`, `category`, `minPrice`, `maxPrice`, `city`, `region`, `inStock`, `sort` (`newest`, `priceAsc`, `priceDesc`, `topRated`, `bestSelling`), `page`, `pageSize` |
| `GET /products/{slug}` | 3 | Includes images, seller summary, delivery info, lead time, rating or "not enough reviews" |
| `GET /products/{slug}/reviews` | 6 | Visible reviews, paginated |
| `GET /artisans` · `GET /artisans/{slug}` · `GET /artisans/{slug}/products` | 3 | Only APPROVED shops |
| `GET /leaderboard` | 6 | Params: `period` (`week`/`month`/`allTime`), `category`, `region`, `city`, `page`; returns period start/end and time zone; sales as band or exact per setting |
| `GET /leaderboard/new-artisans` | 6 | No ranks |
| `GET /homepage` | 3 | Curated sections + best-selling + new artisans + new arrivals |
| `GET /content/{slug}` | 3 | Policy/static page (`DRAFT` flagged) |

### Wishlist, cart, checkout, orders
| Method & path | Auth | Phase | Notes |
|---|---|---|---|
| `GET /wishlist` · `PUT/DELETE /wishlist/{productId}` | customer | 3 | |
| `GET /cart` · `PUT /cart/items/{productId}` · `DELETE /cart/items/{productId}` · `DELETE /cart` | user | 4 | `PUT` sets quantity; returns `warnings` and per-line `unavailableReason` |
| `POST /cart/quote` | public | 4 | Server-side quote for browser guest cart (`{items: [{productId, quantity}]}`) |
| `POST /cart/events/add` | public | 4 | Records guest add-to-cart activity so Admin is notified immediately (CSRF + rate-limited) |
| `POST /cart/merge` | user | 4 | Merges guest cart on login/register (`{items: [...]}`); returns `warnings` |
| `POST /checkout/quote` | customer | 4 | Breakdown without side effects |
| `POST /checkout` | customer | 4 | Body: `addressId`, `idempotencyKey`, `customerNote?`; returns `{ orderId, checkoutUrl }` |
| `POST /checkout/verify` | customer | 4 | Body: `txRef`; calls `confirm_payment`; returns order status |
| `POST /payments/webhook/{provider}` | signature | 4 | Verifies signature; 200 on duplicates |
| `GET /account/orders` · `GET /account/orders/{id}` | customer | 4 | Includes `events` timeline |
| `POST /account/orders/{id}/cancel` | customer | 5 | Only while shipments are `PENDING` |
| `POST /account/orders/{id}/items/{itemId}/refund-request` | customer | 5 | `reasonCode`, `note?` |
| `POST /reviews` · `PATCH /reviews/{id}` | customer | 6 | `POST` body: `orderItemId`, stars, `body?` |
| `GET /account/reviews` | customer | 6 | |
| `POST /enquiries` | public (rate limited) | 5 | To an artisan, optional product |

### Seller
| Method & path | Auth | Phase | Notes |
|---|---|---|---|
| `POST /sellers/apply` · `GET /seller/application` | user | 2 | Application with seller photo (`profileImageUrl`), maker/workshop fields, and separate verification documents (`ID`, `BUSINESS_LICENSE`, `OTHER`) |
| `GET/PATCH /seller/shop` | seller | 2 | Shop profile; payout info write-only (masked on read) |
| `POST /uploads/sign` | user / seller | 2 | Body: `purpose` (`product-image`, `shop-image`, `seller-photo`, `verification-doc`), `contentType`, `size` |
| `GET/POST /seller/products` · `GET/PATCH/DELETE /seller/products/{id}` | seller | 2 | `DELETE` = soft delete |
| `POST /seller/products/{id}/submit` · `/publish` · `/pause` · `/resume` | seller | 2 | Per moderation setting |
| `GET /seller/dashboard` | seller | 5 | Sales, earnings, low stock, awaiting-acceptance |
| `GET /seller/orders` · `GET /seller/orders/{shipmentId}` | seller | 5 | Own shipments; limited customer data |
| `POST /seller/orders/{shipmentId}/transition` | seller | 5 | Body: `to`, `note?`, `trackingRef?` |
| `GET /seller/payouts` | seller | 5 | Ledger and status |
| `GET/PUT /seller/payout-method` | seller | 5 | Encrypted default payout method (masked on read) |
| `GET/POST /seller/payout-accounts` · `POST /seller/payout-accounts/{id}/default` · `DELETE /seller/payout-accounts/{id}` | seller | 5 | Multi-account encrypted payout destinations |
| `GET /seller/enquiries` · `POST /seller/enquiries/{id}/reply` | seller | 5 | |
| `POST /seller/reviews/{id}/reply` | seller | 6 | One reply |
| `GET /seller/performance` | seller | 6 | Rank, sales, rating, badges, score breakdown |

### Admin (all `admin`, all mutations audit logged)
| Method & path | Phase | Notes |
|---|---|---|
| `GET /admin/users` · `PATCH /admin/users/{id}` | 1 | Suspend/reactivate |
| `GET/POST /admin/categories` · `PATCH/DELETE /admin/categories/{id}` | 1 | |
| `GET /admin/settings` · `PUT /admin/settings/{key}` · `POST /admin/settings/{key}/confirm` | 1 | Shows `requiresConfirm` and `confirmedAt` |
| `GET /admin/sellers` · `GET /admin/sellers/{id}` · `POST /admin/sellers/{id}/decision` | 2 | `decision`: `approve`, `reject`, `needsInfo`, `suspend`, `reinstate`; reason required except approve |
| `GET /admin/sellers/{id}/documents/{docId}/url` | 2 | Expiring signed URL; logs access |
| `GET /admin/sellers/{id}/documents/{docId}/content` | 2 | Streams private verification document inline for admin preview |
| `GET /admin/products` · `POST /admin/products/{id}/decision` | 2 | `approve`/`reject` + reason |
| `GET/POST /admin/homepage` · `PATCH/DELETE /admin/homepage/{id}` | 3 | Features |
| `GET/PUT /admin/content/{slug}` | 3 | Policy pages |
| `GET /admin/orders` · `GET /admin/orders/{id}` | 5 | |
| `POST /admin/orders/{id}/shipments/{shipmentId}/transition` | 5 | Override with required note |
| `GET /admin/refunds` · `POST /admin/refunds/{id}/decision` · `POST /admin/refunds/{id}/process` | 5 | `PENDING_MANUAL` fallback; optional `restock` |
| `GET/POST /admin/payouts` · `POST /admin/payouts/{id}/mark-paid` | 5 | Builds `payout_items` |
| `GET /admin/reports/sales` · `/orders` · `/anomalies` | 5 | |
| `GET /admin/enquiries` · `PATCH /admin/enquiries/{id}` | 5 | View & update status or support response |
| `GET /admin/notifications` · `POST /admin/notifications/{id}/read` · `/read-all` | 5 | Immediate live admin alerts (cart adds, orders, sellers, products, refunds, enquiries, reviews) |
| `GET /admin/carts` | 5 | Active customer shopping carts & recent cart activity |
| `GET /admin/reviews` · `POST /admin/reviews/{id}/hide` · `/unhide` | 6 | Reason required |
| `POST /admin/order-items/{id}/rank-exclusion` · `DELETE ...` | 6 | Reason required |
| `GET /admin/audit-log` | 5 | Filter by actor, entity, date |

### Cron (header `X-Cron-Secret`, constant-time comparison; not in OpenAPI for browsers)
`POST /cron/expire-reservations` · `/cron/expire-unaccepted` · `/cron/reconcile-payments` · `/cron/send-emails` · `/cron/rebuild-rankings` · `/cron/purge-sessions`. All return `{ "processed": n }`, are idempotent, and take an advisory lock.

## 3. Key payload shapes
```jsonc
// POST /checkout/quote  ->  200
{
  "lines": [{ "productId": "…", "title": "Woven basket", "unitPriceMinor": 125000, "quantity": 2, "sellerId": "…" }],
  "shipments": [{ "sellerId": "…", "shopName": "Abeba Weaves", "feeMinor": 15000, "method": "ADMIN", "estimate": "3-5 days" }],
  "subtotalMinor": 250000,
  "deliveryFeeMinor": 15000,
  "totalMinor": 265000,
  "currency": "ETB",
  "warnings": []
}

// GET /account/orders/{id}  ->  200 (abridged)
{
  "id": "…", "orderNumber": "EM-261125-7K3QX2", "status": "PAID", "paymentStatus": "SUCCESS",
  "totalMinor": 265000,
  "shipments": [{ "id": "…", "status": "ACCEPTED", "items": [{ "id": "…", "title": "Woven basket", "quantity": 2, "status": "ACCEPTED" }] }],
  "events": [{ "type": "SHIPMENT_STATUS_CHANGED", "fromStatus": "PENDING", "toStatus": "ACCEPTED", "actorRole": "SELLER", "createdAt": "2026-11-25T08:10:00Z" }]
}

// GET /leaderboard?period=week  ->  200 (abridged)
{
  "period": "WEEK", "periodStart": "2026-11-23T00:00:00+03:00", "periodEnd": "2026-11-29T23:59:59+03:00",
  "timeZone": "Africa/Addis_Ababa", "salesDisplay": "BAND",
  "items": [{ "rank": 1, "sellerId": "…", "shopName": "…", "city": "…", "salesBand": "100k+", "rating": null, "ratingLabel": "Not enough reviews yet" }],
  "page": 1, "pageSize": 20, "total": 37
}
```
(Period boundaries in responses are given with the `+03:00` offset for readability; the stored values are UTC.)

## 4. Versioning and change policy
- Breaking changes require `/api/v2`. Additive changes (new optional fields, new endpoints) are allowed in `v1`.
- Generate the TypeScript types for `frontend/src/lib/api.ts` from the OpenAPI schema (for example `openapi-typescript`) in CI and fail the build if the committed types are stale.
