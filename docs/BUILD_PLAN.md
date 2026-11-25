# Build plan

Work one phase at a time. At the end of each phase: backend (`ruff`, `mypy`, `pytest`) + frontend (`lint`, `typecheck`, `test`) green, short summary to the owner, then wait for "continue". Commit per phase.

## Phase 0: Scaffold
- **Backend (`backend/`):** create Python 3.12+ FastAPI project (`pyproject.toml`, `ruff`, `mypy`, `pytest`), SQLAlchemy 2.0 + Alembic + PostgreSQL (`psycopg`), folder structure from `docs/ARCHITECTURE.md`, `backend/.env.example`, health endpoint (`/api/v1/health`).
- **Database schema & migration:** implement all SQLAlchemy 2.0 models from `docs/DATA_MODEL.md`, generate and run the initial Alembic migration including raw SQL constraints (`CHECK (stock >= 0)`, `CHECK (refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity)`, star bounds) and indexes; create `docs/er-diagram.md` (Mermaid).
- **Backend core helpers:** `backend/app/core/money.py`, `backend/app/core/dates.py` (`Africa/Addis_Ababa` week/month boundaries), `backend/app/core/slug.py`, `backend/app/core/errors.py`, with pytest unit tests (including week/month boundaries around midnight EAT).
- **Frontend (`frontend/`):** create Next.js (App Router) + TypeScript (strict) project, Tailwind CSS, shadcn/ui, ESLint, Prettier, Vitest, Playwright, `frontend/.env.example`, typed API client (`frontend/src/lib/api.ts`), `frontend/src/lib/money.ts`, `frontend/src/lib/dates.ts`, `frontend/src/lib/i18n.ts`, design tokens from `docs/DESIGN.md`, and base layout (header, footer, mobile menu).
- **Root:** `README.md` (setup, commands for frontend & backend) and `.github/workflows/ci.yml` (backend ruff/mypy/pytest + frontend lint/typecheck/test).
- **Done when:** backend and frontend both boot, DB migrates cleanly (with `CHECK (stock >= 0)` verified), CI workflow is valid, and money/date helpers have passing unit tests on both backend and frontend (including week/month boundaries around midnight EAT).

## Phase 1: Auth, roles, admin base, categories, settings
- **Backend:** register/login/logout/forgot-password endpoints (`/api/v1/auth/*`), Argon2id password hashing, DB-backed `HttpOnly` session cookies + CSRF protection, role/ownership guards (`backend/app/auth/guards.py`), rate limits; **AuditLog** service; **Categories CRUD** (`/api/v1/admin/categories`, public read `/api/v1/categories`); **Settings** service & admin endpoints with typed keys and `[CONFIRM]` metadata; admin user list.
- **Seed script (`backend/app/db/seed.py`):** admin account, 6 default categories, default settings, 2 delivery zones.
- **Frontend:** `/login`, `/register`, `/forgot-password`, Next.js auth middleware for `/account`, `/seller`, `/admin`, Admin shell, users list, categories CRUD UI, Settings UI showing `[CONFIRM]` warnings.
- **Done when:** all three roles can sign in with correct access; a seller cannot reach `/admin` (verified in both frontend middleware and backend API tests); category and settings changes write audit entries.

## Phase 2: Seller onboarding and products
- **Backend:** seller application (`POST /api/v1/sellers/apply`), signed uploads (`POST /api/v1/uploads/sign`) with `StorageAdapter` (public product images + private verification documents with expiring admin URLs), admin seller review queue (approve / reject / needs info / suspend) with `Mailer` notifications & audit logs; seller shop profile editor; product CRUD with multi-image support, stock, attributes, pause/soft-delete; admin product moderation (per `moderation.productsRequireReview`).
- **Frontend:** `/become-a-seller`, `/admin/sellers`, `/seller/shop`, `/seller/products`, `/seller/products/new`, `/seller/products/[id]`, `/admin/products`.
- **Done when:** unapproved seller cannot publish or appear publicly; approved seller publishes a product; admin can approve/reject listings; seller cannot read or edit another seller's product (automated test).

## Phase 3: Discovery
- **Backend:** public catalogue API (keyword search, category/price/location/availability filters, sorting, pagination), product detail API, artisan directory & public shop API, "New Artisans" and "New arrivals" queries, homepage curation CRUD (admin) + public homepage feed, wishlist API (auth required).
- **Frontend:** SSR pages for `/`, `/shop`, `/products/[slug]`, `/artisans`, `/artisans/[slug]`, `/about`, `/help`, `/policies/[slug]` (with `DRAFT: owner to confirm` placeholders), SEO metadata + sitemap + product JSON-LD, `/account/wishlist`, `/admin/homepage`.
- **Done when:** a guest can find a product by keyword and category in under 3 taps on mobile; public pages are server-rendered; no horizontal overflow on 360px width.

## Phase 4: Cart, checkout, payments, orders
- **Backend:** account cart CRUD + guest cart merge endpoint; customer addresses CRUD; delivery zone fee calculation per seller shipment; checkout endpoint with `idempotencyKey`, server-side re-pricing, atomic stock reservation (`UPDATE ... WHERE stock >= qty`); reservation expiry job (`/api/v1/cron/expire-reservations` & CLI); `PaymentProvider` Protocol with `mock` adapter first (then owner-approved real provider); idempotent webhook (`/api/v1/payments/webhook/{provider}`) + return-page `confirm_payment`; order confirmation emails; customer orders list & detail.
- **Frontend:** `/cart` (guest browser cart + merge on login), `/checkout`, `/checkout/result`, `/account/addresses`, `/account/orders`, `/account/orders/[id]`.
- **Done when:** (mock provider) a test customer places an order; failed or unverified payment does not create a paid order; a verified payment is recorded exactly once even if the webhook fires twice; over-ordering and concurrent last-unit checkout are blocked; unpaid orders expire and restock.

## Phase 5: Fulfilment, seller dashboard, refunds
- **Backend:** seller order inbox and forward-only fulfilment transitions (`PENDING → ACCEPTED → PREPARING → DISPATCHED → DELIVERED` + `ShipmentEvent` log); seller dashboard stats (sales overview, earnings, low-stock alerts); admin orders, refunds (request/approve/process with `PENDING_MANUAL` fallback), manual `Payout` records, reports API, enquiries inbox API.
- **Frontend:** `/seller`, `/seller/orders`, `/seller/orders/[id]`, `/seller/payouts`, `/seller/enquiries`, `/admin/orders`, `/admin/refunds`, `/admin/reports`, `/admin/audit-log`.
- **Done when:** order status and history are identical for customer, seller and admin; a refund updates item/order status and earnings; admin actions appear in the audit log.

## Phase 6: Trust and rankings
- **Backend:** verified-buyer reviews service & API (eligibility on `DELIVERED` items only, edit window, single seller reply, admin hide with reason + audit log, `reviews.minCountToShowRating` threshold); `rankings` service (eligible net sales, refund deductions, EAT periods, tie-breakers) writing `SalesSummary` in the same transaction on `DELIVERED` and refund; nightly rebuild cron (`/api/v1/cron/rebuild-rankings` & CLI); `badges` service (config-driven); optional Sales Performance Score behind `ranking.scoreEnabled`.
- **Frontend:** review form & display with "Not enough reviews yet" rule, `/leaderboard`, homepage Best-selling Artisans & New Artisans sections, `/how-rankings-work`, `/seller/performance`, `/admin/reviews`.
- **Done when:** a test order updates sales totals correctly; cancelled, unpaid and fully refunded orders do not inflate rankings; weekly/monthly/all-time boundaries in EAT are right; sales rank and ratings are displayed separately.

## Phase 7: QA, hardening, launch
- Security review against `docs/ARCHITECTURE.md` section 8; accessibility pass; real-device tests (low-end Android, slow 3G throttling); load/seed realistic content; Postgres backup + restore test; structured logging & error monitoring; policy pages finalised with owner; launch checklist; admin/seller guides.
- **Done when:** all acceptance tests below pass and the owner signs off.

---

## Acceptance tests (convert to automated tests as you go)
| Area | Expected result |
|---|---|
| Seller approval | Unapproved seller cannot publish products or have a public shop. Admin can approve/reject. |
| Product and stock | Customer cannot order more than available. Stock adjusts safely on order confirmation; concurrent checkouts for the last unit: one succeeds. |
| Checkout | Total, delivery fee and any platform charges visible before confirmation. Retrying checkout does not create a second order. |
| Payment | Failed/unverified payment creates no paid order. Verified success recorded once. Redirect params alone never mark an order paid. Amount mismatch is rejected. |
| Order status | Customer, seller and admin see consistent status and history. |
| Sales ranking | Only eligible completed sales count. Cancellation/refund reduces totals. Tie-breakers behave as specified. |
| Leaderboard periods | Weekly, monthly, all-time use correct boundaries in Africa/Addis_Ababa and sort order. |
| Reviews | Only a verified buyer with a delivered order can review the item. No duplicates. Seller cannot delete a review. Hidden reviews keep an audit record. |
| Permissions | A seller cannot read or edit another seller's products, orders or payout info. A customer cannot read another customer's orders. |
| Responsive | Key pages work on phone, tablet and desktop with no horizontal overflow. |
| Admin audit | Sensitive seller, order, refund, review and settings actions are attributable to an admin account. |
| Security | Rate limits active; file uploads reject wrong type/size; no secrets in client bundle. |

## Open decisions to ask the owner (do not guess)
1. Launch geography: Ethiopia only, or international from day one?
2. Interface languages for MVP; ETB only for checkout?
3. Seller verification: which documents, who reviews, renewal frequency?
4. Commission % or fixed fee; payout schedule and method; who bears refund cost.
5. Payment provider(s) approved for merchant/API use, and settlement timing.
6. Delivery: who delivers, which cities, who sets fees, lost/damaged handling.
7. Returns and disputes: window, reasons, evidence, decision authority.
8. Ranking policy: week start day, eligible sales definition, sales shown exact or banded, badge thresholds, score launch timing.
9. Customer support channel, response time, dispute ownership.
10. Whether every new product listing is reviewed by an admin before publishing.

## Later releases (not in MVP)
See [docs/PRD.md](./PRD.md) section 3 ("Later releases").
