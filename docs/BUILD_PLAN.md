# Build plan

Work one phase (or sub-phase) at a time. At the end of each: backend (`ruff`, `mypy`, `pytest`) and frontend (`lint`, `typecheck`, `test`) are green, you give the owner a short summary, then **wait for "continue"**. One commit (Conventional Commits) per sub-phase at minimum.

> Status: **v2 (enhanced)**. Phase numbers 0-7 are unchanged. Phase 0 is split into 0A-0D so each AI-IDE session stays small and verifiable. Every phase now lists dependencies, tests and out-of-scope items. See [ANALYSIS.md](./ANALYSIS.md).

## Working rules (apply to every phase)
- Read `AGENTS.md`, then the docs relevant to the phase, before writing code.
- Never hard-code a `[CONFIRM]` value; read it through `services/settings.py`.
- Every task includes its tests. A task is not done until lint, types and tests pass.
- Every admin mutation writes an `AuditLog` entry; every status change writes an `order_events` row.
- Every list UI has loading, empty and error states; all strings use `t()`.
- If a document is ambiguous or contradicts another, stop and ask the owner instead of guessing. Record the answer in the relevant doc in the same commit.
- Definition of done per task: code + tests + types + lint + docs updated + no secrets + accessible at 360 px.

## Phase map
| Phase | Theme | Depends on |
|---|---|---|
| 0A-0D | Scaffold, database, helpers, frontend shell | - |
| 1 | Auth, roles, admin base, categories, settings | 0 |
| 2 | Seller onboarding and products | 1 |
| 3 | Discovery | 2 |
| 4 | Cart, checkout, payments, orders | 3 |
| 5 | Fulfilment, seller dashboard, refunds, payouts | 4 |
| 6 | Trust and rankings | 5 |
| 7 | QA, hardening, launch | 6 |

---

## Phase 0: Scaffold
### 0A. Repository and tooling
- Root: `README.md`, `AGENTS.md`, `docker-compose.yml` (PostgreSQL 16, optional Mailpit), `Makefile` (`dev`, `check`, `migrate`, `seed`), `.gitignore`, `.editorconfig`, `.github/workflows/ci.yml` (backend ruff/mypy/pytest/pip-audit with a PostgreSQL service + frontend lint/typecheck/test/audit), Dependabot or Renovate config.
- **Done when:** `docker compose up -d` starts PostgreSQL and CI parses and runs (even with placeholder tests).

### 0B. Backend scaffold and core helpers
- Python 3.12+ FastAPI project with `uv` (`pyproject.toml`, `ruff`, `mypy` strict, `pytest`), folder structure from `docs/ARCHITECTURE.md`, `backend/.env.example`, `core/config.py`, request-ID + error middleware, security headers, `/api/v1/health` and `/api/v1/health/ready`.
- `core/money.py` (integer helpers, half-up percent), `core/dates.py` (`Africa/Addis_Ababa` week/month boundaries, `weekStartsOn`), `core/slug.py`, `core/phone.py`, `core/geo.py`, `core/errors.py` (error hierarchy mapped to `docs/API.md` codes), `core/security.py`, `core/crypto.py`, `core/ratelimit.py` interface.
- **Tests:** money (rounding, formatting), dates (including 23:59:59 Sunday and 00:00 Monday EAT, month ends, year boundary), phone normalisation, slug uniqueness, error mapping.
- **Done when:** backend boots, `/api/v1/health/ready` reports DB OK, unit tests pass.

### 0C. Database schema and migration
- Implement **all** SQLAlchemy 2.0 models from `docs/DATA_MODEL.md`; generate and run the initial Alembic migration including raw SQL: `CREATE EXTENSION pg_trgm`, `CHECK (stock >= 0)`, `CHECK (refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity)`, star bounds, `CHECK (total_minor = …)`, partial unique index on `payout_items`, GIN/trigram indexes, and all listed indexes. Append-only protection for `order_events` and `audit_logs` (trigger or revoked privileges).
- Create `docs/er-diagram.md` (Mermaid) from the models.
- **Tests:** migration up/down on a clean database; constraints reject bad data (negative stock, over-refund, duplicate review, duplicate `idempotency_key`).
- **Done when:** DB migrates cleanly, constraints verified by tests, ER diagram committed.

### 0D. Frontend scaffold
- Next.js (App Router) + TypeScript strict, Tailwind CSS, shadcn/ui, ESLint (+ jsx-a11y), Prettier, Vitest, Playwright, `frontend/.env.example`, `next.config.ts` rewrite of `/api/v1/*`, typed API client `src/lib/api.ts` (generated types from OpenAPI), `src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/i18n.ts`, design tokens from `docs/DESIGN.md` (including the contrast test), base layout (header, footer, mobile menu), error and not-found pages.
- **Tests:** money formatter, EAT date formatting, i18n helper, contrast test, one Playwright smoke test.
- **Done when:** frontend boots against the backend, no horizontal overflow at 360 px, CI green end to end.

---

## Phase 1: Auth, roles, admin base, categories, settings
- **Backend:** register/login/logout/forgot/reset/verify-email/change-password (`/api/v1/auth/*`), Argon2id, DB-backed `HttpOnly` sessions with rotation and revocation, CSRF (Origin + double-submit), role/ownership guards (`auth/guards.py`), PostgreSQL-backed rate limits; **AuditLog** service; **Categories CRUD** (admin) + public read; **Settings** registry + service + admin endpoints with typed validation and `[CONFIRM]` confirmation (`confirmed_at`); admin user list and suspend/reactivate; email outbox service + `send_emails` job with console mailer.
- **Seed (`app.db.seed`):** admin from env, 6 default categories, default settings, 2 delivery zones, draft policy pages.
- **Frontend:** `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, Next.js middleware for `/account`, `/seller`, `/admin`, admin shell, users list, categories CRUD UI, Settings UI with `[CONFIRM]` warnings and confirm action.
- **Tests:** login/logout/session revocation, CSRF rejection, rate-limit 429, enumeration-safe responses, guards (seller cannot reach `/admin` in middleware **and** API), settings validation and audit entries.
- **Done when:** all three roles sign in with correct access; a seller cannot reach `/admin`; category and settings changes write audit entries; unconfirmed settings show warnings.
- **Out of scope:** phone OTP, social login.

## Phase 2: Seller onboarding and products
- **Backend:** seller application (`POST /sellers/apply`), `POST /uploads/sign` with `StorageAdapter` (public product images; private verification documents with expiring admin URLs; magic-byte validation; EXIF stripping), admin seller review queue (approve / reject / needs info / suspend / reinstate) with `Mailer` notifications and audit logs; seller shop profile editor; product CRUD with multi-image, stock, attributes, `lead_time_days`, pause/soft-delete; admin product moderation per `moderation.productsRequireReview`.
- **Frontend:** `/become-a-seller`, `/admin/sellers`, `/seller/shop`, `/seller/products`, `/seller/products/new`, `/seller/products/[id]`, `/admin/products`.
- **Tests:** state transitions, upload rejection (type, size, count, spoofed type), cross-seller access returns 404, private document URL expiry and access logging.
- **Done when:** an unapproved seller cannot publish or appear publicly; an approved seller publishes a product; admin can approve/reject listings; a seller cannot read or edit another seller's product (automated test).
- **Out of scope:** product variants, bulk import.

## Phase 3: Discovery
- **Backend:** public catalogue API (search with `tsvector` + trigram fallback, category/price/location/availability filters, sorting, pagination), product detail, artisan directory and public shop API, "New Artisans" and "New arrivals" queries, homepage curation CRUD (admin) + public homepage feed, wishlist API, `content_pages` public read + admin edit, `/settings/public`.
- **Frontend:** SSR pages for `/`, `/shop`, `/products/[slug]`, `/artisans`, `/artisans/[slug]`, `/about`, `/help`, `/policies/[slug]` (with `DRAFT: owner to confirm` banners), SEO metadata + sitemap + `robots.txt` + product JSON-LD, `/account/wishlist`, `/admin/homepage`, `/admin/content`.
- **Tests:** search relevance fixtures (including transliterated names and typos), filter combinations, only APPROVED shops/PUBLISHED products visible, query-count assertions on list endpoints.
- **Done when:** a guest can find a product by keyword and category in under 3 taps on mobile; public pages are server-rendered; no horizontal overflow at 360 px; Lighthouse mobile performance ≥ 85 on `/` and a product page with throttling.
- **Out of scope:** recommendations, saved searches.

## Phase 4: Cart, checkout, payments, orders
- **Backend:** account cart CRUD + guest cart merge; addresses CRUD (canonical cities); delivery fee per seller shipment; `POST /checkout/quote`; checkout with `idempotencyKey` + payload hash, server-side re-pricing, eligibility checks (including self-purchase block), atomic stock reservation in ascending product order (`UPDATE … WHERE stock >= qty`), shipments and `order_events`; `expire_reservations` job; `PaymentProvider` Protocol with the **mock adapter first** (success, failure, pending, duplicate webhook, amount-mismatch and bad-signature modes) then the owner-approved real provider; idempotent webhook + `confirm_payment` per `docs/ARCHITECTURE.md` section 5; `reconcile_payments` job; order confirmation emails via outbox; customer orders list and detail with timeline.
- **Frontend:** `/cart` (guest browser cart + merge on login), `/checkout` (quote shown before pay), `/checkout/result`, `/account/addresses`, `/account/orders`, `/account/orders/[id]`; a mock payment page for dev/E2E.
- **Tests:** concurrent last-unit checkout (exactly one wins), retried checkout returns the same order, same key + different payload conflicts, webhook twice records once, failed/unverified payment creates no paid order, redirect params never mark paid, amount mismatch rejected, expiry restocks once, max pending orders, delivery not available message.
- **Done when:** (mock provider) a test customer places an order; failed or unverified payment does not create a paid order; a verified payment is recorded exactly once even if the webhook fires twice; over-ordering and concurrent last-unit checkout are blocked; unpaid orders expire and restock.
- **Out of scope:** coupons/discounts, guest checkout, multiple currencies, saved cards.

## Phase 5: Fulfilment, seller dashboard, refunds, payouts
- **Backend:** seller order inbox (shipments) and forward-only transitions (`PENDING → ACCEPTED → PREPARING → DISPATCHED → DELIVERED`) writing `order_events`; item/shipment cancellation and the order-status derivation; `expire_unaccepted` job (SLA); customer cancel; refunds (request, auto-create on cancellation, approve/reject/process with `PENDING_MANUAL` fallback, delivery-fee refunds, proportional fee recompute); manual payouts with `payout_items` ledger and adjustments; seller dashboard stats (sales, earnings, low stock, awaiting acceptance); admin orders, reports API (sales, orders, anomalies), enquiries inbox and reply, audit-log API.
- **Frontend:** `/seller`, `/seller/orders`, `/seller/orders/[id]`, `/seller/payouts`, `/seller/enquiries`, `/admin/orders`, `/admin/refunds`, `/admin/payouts`, `/admin/reports`, `/admin/audit-log`, customer cancel and refund-request UI.
- **Tests:** transition matrix (illegal moves rejected), status identical for customer/seller/admin, refund math and caps, payout item single-settlement, SLA expiry refunds and notifies, order derivation (all cancelled vs completed vs fully refunded).
- **Done when:** order status and history are identical for customer, seller and admin; a refund updates item/order status and earnings; admin actions appear in the audit log; a payout cannot include the same item twice.
- **Out of scope:** automated payouts, carrier integrations, tracking pages.

## Phase 6: Trust and rankings
- **Backend:** verified-buyer reviews (eligibility on `DELIVERED` items, review window, edit window, one seller reply, admin hide with reason + audit, `reviews.minCountToShowRating`); `rankings` service (eligible net sales, refund deductions, hold days, exclusions, EAT periods, tie-breakers, category scope, region re-rank) writing `SalesSummary` in the same transaction on `DELIVERED` (when `holdDays = 0`), refund, exclusion; `rebuild_rankings` job; `badges` service (config-driven); optional Sales Performance Score behind `ranking.scoreEnabled`; admin rank exclusion.
- **Frontend:** review form and display with the "Not enough reviews yet" rule, `/leaderboard`, homepage Best-selling Artisans and New Artisans, `/how-rankings-work`, `/seller/performance`, `/admin/reviews`.
- **Tests:** property-style tests that the nightly rebuild equals the incremental updates; weekly/monthly/all-time boundaries; tie-breakers including null ratings; refund after delivery reduces the original period; exclusions; band vs exact display never leaks exact totals.
- **Done when:** a test order updates sales totals correctly; cancelled, unpaid, excluded and fully refunded orders do not inflate rankings; weekly/monthly/all-time boundaries in EAT are right; sales rank and ratings are displayed separately.

## Phase 7: QA, hardening, launch
- Security review against `docs/ARCHITECTURE.md` section 8; accessibility pass (axe + TalkBack); real-device tests (low-end Android, Slow 4G throttling) against the performance budgets; load test of checkout and catalogue; realistic content load; PostgreSQL backup + restore drill; structured logging, monitoring and alerts live; account deletion/anonymisation; policy pages finalised with the owner (no `DRAFT` pages left); production seed without demo data; launch checklist; admin and seller guides.
- **Done when:** all acceptance tests below pass and the owner signs off.

---

## Acceptance tests (convert to automated tests as you go)
| ID | Area | Expected result |
|---|---|---|
| AT-01 | Seller approval | Unapproved seller cannot publish products or have a public shop. Admin can approve/reject. |
| AT-02 | Product and stock | Customer cannot order more than available. Stock adjusts safely on order confirmation. |
| AT-03 | Concurrency | Concurrent checkouts for the last unit: one succeeds, the other gets `STOCK_INSUFFICIENT`. |
| AT-04 | Checkout | Total, delivery fee and any platform charges are visible before confirmation (quote). |
| AT-05 | Idempotency | Retrying checkout does not create a second order; same key with a different payload conflicts. |
| AT-06 | Payment failure | Failed/unverified payment creates no paid order and restocks. |
| AT-07 | Webhook | Verified success recorded once even if the webhook fires twice; bad signature rejected. |
| AT-08 | Redirect safety | Redirect params alone never mark an order paid. |
| AT-09 | Amount | Amount or currency mismatch is rejected and flagged. |
| AT-10 | Order status | Customer, seller and admin see consistent status and history. |
| AT-11 | Sales ranking | Only eligible completed sales count. Cancellation/refund/exclusion reduces totals. |
| AT-12 | Tie-breakers | Net sales → completed orders → rating (nulls last) → `seller_id`. |
| AT-13 | Leaderboard periods | Weekly, monthly, all-time use correct boundaries in `Africa/Addis_Ababa` (Sunday 23:59:59 vs Monday 00:00:00, month end, year end). |
| AT-14 | Reviews | Only a verified buyer with a delivered order can review the item, within the window. No duplicates. Seller cannot delete a review. Hidden reviews keep an audit record. |
| AT-15 | Permissions | A seller cannot read or edit another seller's products, orders or payout info; a customer cannot read another customer's orders (both return 404). |
| AT-16 | Responsive | Key pages work on phone, tablet and desktop with no horizontal overflow (360 px). |
| AT-17 | Admin audit | Sensitive seller, order, refund, review, payout and settings actions are attributable to an admin account. |
| AT-18 | Security | Rate limits active; CSRF enforced; uploads reject wrong type/size and strip EXIF; no secrets in the client bundle; `payout_info`/hashes never returned. |
| AT-19 | Self-purchase | A seller cannot buy from their own shop. |
| AT-20 | Seller SLA | A shipment not accepted within `fulfilment.acceptWithinHours` is cancelled, refunded and both parties notified. |
| AT-21 | Reservation | Unpaid orders expire after `checkout.reservationMinutes` and restock exactly once. |
| AT-22 | Payouts | An order item can be settled in a payout only once; a post-payout refund creates an adjustment. |
| AT-23 | Settings | Unconfirmed `[CONFIRM]` settings show warnings and never block the build from using safe defaults. |
| AT-24 | Outbox | A mail outage does not fail or roll back an order; failed emails retry and then alert. |
| AT-25 | Backup | A backup restores into a clean database and the app passes the smoke suite. |
| AT-26 | Accessibility | No critical axe violations on key pages; keyboard-only purchase flow works. |

## Open decisions to ask the owner (do not guess)
"Build default" is what the code does until the owner answers, so work is never blocked.

| # | Question | Needed by | Build default meanwhile |
|---|---|---|---|
| 1 | Launch geography: Ethiopia only, or international from day one? | Phase 3 | Ethiopia only, ETB only |
| 2 | Interface languages for MVP; ETB only for checkout? | Phase 0D | English only; `t()` everywhere |
| 3 | Seller verification: which documents, who reviews, renewal frequency? | Phase 2 | ID + optional business licence, admin review, no renewal |
| 4 | Commission % or fixed fee; payout schedule and method; who bears refund cost? | Phase 5 | Commission unset (0%), manual payouts |
| 5 | Payment provider(s) approved for merchant/API use, settlement timing? | Phase 4 | Mock provider |
| 6 | Delivery: who delivers, which cities, who sets fees, lost/damaged handling; who receives delivery fees? | Phase 4 | `delivery.mode = ADMIN`, 2 seeded zones |
| 7 | Returns and disputes: window, reasons, evidence, decision authority. | Phase 5 | Admin decides case by case; no window |
| 8 | Ranking policy: week start day, eligible sales, exact or banded sales, badge thresholds, score timing, hold days, delivery confirmation. | Phase 6 | Monday, delivered sales, `BAND`, hold 0, no score |
| 9 | Customer support channel, response time, dispute ownership. | Phase 5 | Email enquiry form only |
| 10 | Is every new product listing reviewed by an admin before publishing? | Phase 2 | Yes (`moderation.productsRequireReview = true`) |
| 11 (v2) | Phone-first signup and SMS/OTP at launch? Which SMS provider? | Phase 1 | Email + password; phone optional |
| 12 (v2) | Marketplace payment structure: does the platform collect for sellers and settle later (merchant account, regulatory approval)? | Phase 4 | Manual settlement; confirm with the provider and counsel before launch |
| 13 (v2) | Seller acceptance SLA and customer cancellation rule. | Phase 5 | 48 h SLA; customer may cancel while `PENDING` |
| 14 (v2) | Email verification required before checkout? | Phase 1 | Optional by default (`false`) |
| 15 (v2) | Hosting region, domain (`enkumade.et`?), CDN, scheduler. | Phase 7 (earlier for staging) | Provider defaults |
| 16 (v2) | Legal and privacy: data-protection obligations, retention periods, terms drafted by counsel. | Phase 7 | `DRAFT` placeholders |
| 17 (v2) | Made-to-order and one-of-a-kind items policy (lead times, deposits). | Phase 2 | `lead_time_days` shown, no deposits |

## Risks and mitigations (v2)
| Risk | Mitigation |
|---|---|
| Payment provider integration slips or needs a merchant licence | Mock provider first; isolate behind `PaymentProvider`; start provider onboarding in Phase 1 |
| Ranking gaming or disputes | Self-purchase block, exclusions, hold days, anomaly report, transparent rules |
| Overselling unique items | Atomic conditional stock update, concurrency tests, reservation expiry |
| Slow pages on weak mobile networks | Performance budgets, SSR, image CDN, Slow 4G tests in CI/QA |
| Scope creep from "later" ideas | PRD section 3 is the parking lot; phases have explicit out-of-scope lists |
| AI-generated code drifts from the rules | `AGENTS.md`, small sub-phases, mandatory tests, owner review per phase |
| Unconfirmed business rules become hard-coded | Settings registry + `[CONFIRM]` warnings + acceptance test AT-23 |
| Data loss | Daily backups, tested restore (AT-25) |

## Later releases (not in MVP)
See [docs/PRD.md](./PRD.md) section 3 ("Later releases").
