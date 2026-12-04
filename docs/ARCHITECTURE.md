# Architecture

Enku Made uses a decoupled **frontend + Python backend** architecture:
- `frontend/` serves the responsive, mobile-first web UI (SSR for public SEO pages) and talks to the backend strictly over HTTP (`/api/v1/*`).
- `backend/` is a Python FastAPI service that owns PostgreSQL access, authentication, authorization, business logic, payments, media signing, background jobs and audit logging.

> Status: **v2 (enhanced)**. Section numbers 1-10 are unchanged from v1 so existing references still resolve. Sections 11-14 are new. See [ANALYSIS.md](./ANALYSIS.md) for what changed and why.

```mermaid
flowchart LR
  B["Browser (mobile-first)"] -->|HTTPS| N["Next.js frontend<br/>SSR + static assets"]
  N -->|"/api/v1 rewrite and SSR fetch"| A["FastAPI backend"]
  A --> DB[("PostgreSQL")]
  A --> S["Object storage + CDN<br/>public images, private documents"]
  A --> M["Mail provider"]
  A <--> P["Payment provider"]
  C["Scheduler"] -->|"X-Cron-Secret"| A
```

## 1. Stack
| Concern | Choice | Note |
|---|---|---|
| Frontend framework | Next.js (App Router), TypeScript strict | SSR/ISR for SEO and speed on public pages; calls the Python API |
| Frontend UI | Tailwind CSS + shadcn/ui | Tokens in `docs/DESIGN.md` |
| Frontend forms/validation | React Hook Form + Zod | UX validation mirroring backend Pydantic schemas; backend stays authoritative |
| Backend framework | Python 3.12+, FastAPI | REST API (`/api/v1/*`), OpenAPI docs, dependency injection |
| Backend validation | Pydantic v2 | Request/response validation and typed settings |
| Database & ORM | PostgreSQL 16 + SQLAlchemy 2.0 + Alembic (`psycopg` v3) | Money as integer santim (`..._minor`); raw SQL migrations for `CHECK`, GIN and trigram indexes |
| Auth & sessions | Argon2id + DB-backed sessions in `HttpOnly`, `Secure`, `SameSite=Lax` cookies | Instant revocation on suspension/logout/role change; phone OTP later |
| Media | Cloudinary-compatible (or S3) behind a `StorageAdapter` Protocol | Signed uploads via `POST /api/v1/uploads/sign` |
| Email | Resend behind a `Mailer` Protocol, fed by a DB **outbox** (section 11) | SMS can be added behind a `Notifier` Protocol |
| Payments | `PaymentProvider` Protocol; first real adapter = owner-approved Ethiopian provider (e.g. Chapa or Telebirr) | Follow the provider's official docs; isolated in `backend/app/providers/payments/` |
| Scheduled jobs | Protected cron routes (`/api/v1/cron/*`, `X-Cron-Secret`) + CLI modules (`python -m app.jobs.*`) | See section 11 |
| Rate limiting | PostgreSQL-backed fixed-window counters (`rate_limit_counters`) | Correct across multiple workers without adding Redis; swap to Redis later if needed |
| Field encryption | AES-GCM via `cryptography` (`core/crypto.py`), key in `ENCRYPTION_KEY` | Used for `seller_profiles.payout_info` |
| Package management | Backend: `uv` · Frontend: `pnpm` | Lockfiles committed |
| Local dev | `docker-compose.yml` (PostgreSQL, optional Mailpit) + `Makefile` | One command to boot dependencies |
| Tests & quality | Backend: `pytest`, `ruff`, `mypy` · Frontend: `Vitest`, `Playwright`, `ESLint`, `Prettier`, `tsc` | Unit, API integration and E2E |
| i18n | `t()` helper in `frontend/src/lib/i18n.ts`, English only at MVP | Plan for Amharic (Ethiopic script) later |
| Observability | Structured JSON logs + request IDs; optional Sentry (`SENTRY_DSN`) | Section 13 |
| Hosting | Node host for `frontend/` + ASGI host (uvicorn/gunicorn) for `backend/` + managed PostgreSQL | Region/CDN is an owner decision; measure latency from Addis Ababa on a real mobile network |

## 2. Folder structure
```text
enku-made/
├── README.md
├── AGENTS.md                               # Rules and kickoff prompt for AI coding agents
├── docker-compose.yml                      # Local PostgreSQL (+ Mailpit)
├── Makefile                                # make dev | check | seed | migrate
├── .github/
│   └── workflows/
│       └── ci.yml                          # backend (ruff, mypy, pytest, pip-audit) + frontend (lint, typecheck, test, audit)
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── BUSINESS_RULES.md
│   ├── DATA_MODEL.md
│   ├── API.md
│   ├── DESIGN.md
│   ├── BUILD_PLAN.md
│   ├── ANALYSIS.md
│   └── er-diagram.md                       # Generated after the first migration (Phase 0C)
├── backend/
│   ├── pyproject.toml                      # Dependencies, ruff, mypy, pytest config
│   ├── alembic.ini
│   ├── .env.example
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/                       # Schema + raw SQL migrations (CHECK, GIN, trigram)
│   ├── app/
│   │   ├── main.py                         # App factory, CORS, security headers, request-id + error middleware
│   │   ├── core/
│   │   │   ├── config.py                   # Pydantic Settings (env vars)
│   │   │   ├── money.py                    # Integer santim arithmetic, rounding, ETB formatting
│   │   │   ├── dates.py                    # Africa/Addis_Ababa week/month boundary helpers
│   │   │   ├── slug.py                     # Unique slug generation
│   │   │   ├── security.py                 # Argon2id, token generation, CSRF helpers, constant-time compare
│   │   │   ├── crypto.py                   # AES-GCM field encryption
│   │   │   ├── ratelimit.py                # PostgreSQL-backed limiter + FastAPI dependency
│   │   │   ├── phone.py                    # Ethiopian phone normalisation to E.164
│   │   │   ├── geo.py                      # Canonical city list (slug, English name, Amharic name)
│   │   │   ├── context.py                  # Request-ID contextvar for logs
│   │   │   └── errors.py                   # Domain exception hierarchy -> error codes (docs/API.md)
│   │   ├── db/
│   │   │   ├── base.py                     # DeclarativeBase and naming conventions
│   │   │   ├── session.py                  # Engine, SessionLocal, get_db (unit of work)
│   │   │   └── seed.py                     # python -m app.db.seed
│   │   ├── models/                         # SQLAlchemy 2.0 ORM models (source of truth)
│   │   │   ├── enums.py
│   │   │   ├── user.py                     # User, UserSession, PasswordResetToken, EmailVerificationToken, Address
│   │   │   ├── seller.py                   # SellerProfile, SellerDocument, Payout, PayoutItem, Enquiry
│   │   │   ├── catalogue.py                # Category, Product, ProductImage
│   │   │   ├── commerce.py                 # Cart, CartItem, WishlistItem, DeliveryZone, Order, OrderItem, Payment, Refund, Shipment, OrderEvent
│   │   │   ├── trust.py                    # Review, SalesSummary, SellerBadge
│   │   │   └── platform.py                 # HomepageFeature, Setting, AuditLog, ContentPage, EmailOutbox, RateLimitCounter
│   │   ├── schemas/                        # Pydantic v2 DTOs (camelCase JSON aliases)
│   │   │   ├── base.py                     # CamelModel, Page[T], error envelope
│   │   │   └── ...                         # auth, catalogue, cart, orders, reviews, seller, admin, leaderboard
│   │   ├── auth/
│   │   │   ├── sessions.py                 # Create / verify / rotate / revoke
│   │   │   ├── csrf.py                     # Double-submit token + Origin check
│   │   │   └── guards.py                   # require_user, require_role, require_approved_seller, assert_owns
│   │   ├── services/                       # Business logic. FastAPI-free, unit-tested
│   │   │   ├── auth.py  sellers.py  catalogue.py  cart.py  orders.py  checkout.py
│   │   │   ├── payments.py  inventory.py  shipments.py  refunds.py  payouts.py
│   │   │   ├── reviews.py  rankings.py  badges.py  settings.py  audit.py
│   │   │   ├── content.py  notifications.py  emails.py  reports.py
│   │   ├── providers/
│   │   │   ├── payments/                   # types.py (Protocol), mock.py, chapa.py
│   │   │   ├── storage/                    # types.py (Protocol), local.py, cloudinary.py
│   │   │   └── mail/                       # types.py (Protocol), console.py, resend.py
│   │   ├── api/
│   │   │   ├── router.py                   # Mounts all /api/v1 routers
│   │   │   └── v1/                         # health, auth, catalogue, artisans, leaderboard, homepage, content,
│   │   │                                   # cart, wishlist, checkout, account, reviews, enquiries, seller,
│   │   │                                   # admin, uploads, webhooks, cron
│   │   └── jobs/
│   │       ├── expire_reservations.py
│   │       ├── expire_unaccepted.py
│   │       ├── rebuild_rankings.py
│   │       ├── send_emails.py
│   │       ├── reconcile_payments.py
│   │       └── purge_sessions.py
│   └── tests/
│       ├── conftest.py                     # Postgres fixture, factories, mock provider
│       ├── unit/                           # money, dates, phone, services, rankings, eligibility
│       └── integration/                    # FastAPI TestClient + PostgreSQL API tests
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── next.config.ts                      # rewrites: /api/v1/* -> API_INTERNAL_URL
    ├── .env.example
    ├── src/
    │   ├── app/                            # App Router pages
    │   │   ├── (public)/                   # /, /shop, /products/[slug], /artisans, /artisans/[slug], /leaderboard,
    │   │   │                               # /how-rankings-work, /about, /help, /policies/[slug]
    │   │   ├── (auth)/                     # /login, /register, /forgot-password, /reset-password, /verify-email
    │   │   ├── account/
    │   │   ├── seller/
    │   │   └── admin/
    │   ├── features/                       # catalogue, cart, checkout, orders, reviews, artisans, leaderboard, seller, admin
    │   ├── components/
    │   │   ├── ui/                         # shadcn/ui primitives
    │   │   └── layout/                     # Header, Footer, MobileMenu
    │   └── lib/                            # api.ts, money.ts, dates.ts, i18n.ts, validation/
    └── tests/
        ├── unit/                           # Vitest
        └── e2e/                            # Playwright (frontend + backend + mock payment provider)
```

## 3. Layering rules
- **Frontend:** Server and Client Components call the backend through `frontend/src/lib/api.ts` (SSR forwards the session cookie). The frontend never touches the database and never computes authoritative prices, totals, fees, stock or rankings.
- **API layer (`backend/app/api/v1/`):** parses input with Pydantic v2, enforces auth via `backend/app/auth/guards.py`, delegates to `services/*`, and maps domain errors to HTTP status and error codes (see `docs/API.md`).
- **Service layer (`backend/app/services/`):** holds all business rules and talks to PostgreSQL via SQLAlchemy. Services must never import FastAPI (`Request`, `Response`, `HTTPException`); they raise typed domain exceptions from `app.core.errors`, so they stay unit-testable.
- **Unit of work (v2):** one database transaction per request. The `get_db` dependency commits on success and rolls back on any exception. Services call `flush()` when they need generated IDs but **never `commit()`**. Jobs run their own explicit transactions per batch item.
- **Providers (`backend/app/providers/`):** payments, storage and mail sit behind `Protocol` interfaces, with `mock` / `local` / `console` implementations for dev and tests.
- **Settings:** all configurable business rules are read through `services/settings.py` (cached, typed, returning `None` for unset `[CONFIRM]` values). Never hard-code a `[CONFIRM]` value.
- **Cross-tenant access (v2):** requests for another user's or seller's resource return **404** (not 403) so existence is not leaked. Role failures (a seller hitting `/admin`) return 403.
- **JSON naming:** Python and PostgreSQL use `snake_case`; Pydantic models inherit `CamelModel` (`alias_generator=to_camel`, `populate_by_name=True`) so the API and TypeScript use `camelCase`.
- **Same-origin API (v2):** the browser calls `/api/v1/*` on the frontend's own origin; `next.config.ts` rewrites it to the backend (`API_INTERNAL_URL`). Cookies stay host-only and first-party, `SameSite=Lax` works without surprises, and CORS is only needed for local tooling. Payment webhooks can hit the same public path.

## 4. Auth and roles
- Roles: `CUSTOMER`, `SELLER`, `ADMIN`. A user becomes `SELLER` only when an admin approves their application.
- **Sessions:** opaque random 256-bit token, stored **hashed** in `user_sessions`, delivered as an `HttpOnly`, `Secure` (in production), `SameSite=Lax` cookie `enku_session`. Rotate the session on login and on privilege change. Revoke all sessions on password change/reset, suspension and role change. Absolute lifetime `SESSION_TTL_DAYS` (default 14), refreshed when more than half has elapsed.
- **CSRF (v2):** for every unsafe method (`POST/PUT/PATCH/DELETE`) the backend requires (1) an `Origin` (or `Referer`) header matching `FRONTEND_URL`, and (2) a double-submit token: cookie `enku_csrf` (readable by JS) must equal header `X-CSRF-Token`. Webhooks and cron routes are exempt (they use signatures / `X-Cron-Secret` instead).
- **Guards (`backend/app/auth/guards.py`):**
  - `require_user`: validates the session cookie and `user.status == ACTIVE`.
  - `require_role(*roles)`: enforces allowed roles.
  - `require_approved_seller`: returns the user's `SellerProfile` only if `status == APPROVED`.
  - `assert_owns(resource_owner_id, actor_id)`: ownership check for seller and customer resources (raises `NotFound`).
- Next.js middleware redirects unauthenticated users away from `/account`, `/seller`, `/admin`; the backend re-checks on **every** request (defence in depth).
- **Enumeration safety (v2):** login returns one generic error for unknown email and wrong password; forgot-password always returns the same success response; use constant-time comparisons for tokens.
- **Email verification (v2):** registration sends a verification link (`email_verification_tokens`). Whether it is required before checkout is the setting `auth.requireVerifiedEmailForCheckout`.
- **Rate limits:** login, register, forgot-password, resend-verification, review submit, enquiry submit, checkout, upload-sign. Limits are keyed by IP and, where known, user/email; return `429` with `Retry-After`.
- Unapproved sellers: no public shop, products not visible, cannot publish.
- Admin accounts are created only by the seed script or CLI (`python -m app.db.seed --admin`), never by public sign-up. Credentials come from env (`ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`); the seed refuses to run with default credentials when `APP_ENV=production`.

## 5. Payments (provider-agnostic)
```python
from typing import Any, Literal, Protocol
from pydantic import BaseModel

class CheckoutInput(BaseModel):
    order_id: str
    tx_ref: str
    amount_minor: int
    currency: Literal["ETB"] = "ETB"
    customer_name: str
    customer_email: str | None = None
    customer_phone: str | None = None
    return_url: str
    webhook_url: str

class CheckoutResult(BaseModel):
    checkout_url: str
    provider_ref: str | None = None

class VerifyResult(BaseModel):
    status: Literal["SUCCESS", "FAILED", "PENDING"]
    amount_minor: int
    currency: str
    provider_ref: str
    raw: dict[str, Any]

class WebhookParseResult(BaseModel):
    tx_ref: str
    signature_valid: bool

class RefundResult(BaseModel):
    ok: bool
    provider_refund_ref: str | None = None
    raw: dict[str, Any] = {}

class PaymentProvider(Protocol):
    name: str
    def create_checkout(self, data: CheckoutInput) -> CheckoutResult: ...
    def verify(self, tx_ref: str) -> VerifyResult: ...
    def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult: ...
    def refund(self, provider_ref: str, amount_minor: int) -> RefundResult: ...
```

```mermaid
sequenceDiagram
  participant C as Customer browser
  participant A as FastAPI
  participant DB as PostgreSQL
  participant P as Payment provider
  C->>A: POST /checkout (idempotencyKey)
  A->>DB: re-price, reserve stock, create Order + Payment (one transaction)
  A->>P: create_checkout
  A-->>C: checkoutUrl
  C->>P: pays on provider page
  P->>A: POST /payments/webhook/{provider}
  C->>A: POST /checkout/verify (return page)
  Note over A,DB: both call confirm_payment(tx_ref)
  A->>P: verify(tx_ref)
  A->>DB: lock Payment, check amount, mark PAID once
```

**`payments_service.confirm_payment(tx_ref)` algorithm (v2: provider call happens before the row lock):**
1. Load the `Payment` by `tx_ref`. If it is already terminal (`SUCCESS` / `FAILED`), return the current state (idempotent no-op).
2. Call `provider.verify(tx_ref)`. Never trust query-string params from the redirect. For webhooks, verify the signature first (`parse_webhook`) and reject with `401` if invalid.
3. Open the transaction: `SELECT ... FOR UPDATE` on the `Payment` row, and re-check it is still non-terminal (another worker may have finished it).
4. On `SUCCESS`: require `verify.amount_minor == order.total_minor` and `currency == "ETB"`; otherwise record `FAILED`/flag for admin and raise `PAYMENT_AMOUNT_MISMATCH`. Then in one transaction set `Payment` `SUCCESS` (`UNIQUE(provider, provider_ref)` is the final guard), `Order` `PAID`, `Shipment`s and `OrderItem`s `PENDING`, snapshot `platform_fee_minor`, write `order_events`, enqueue emails to customer and sellers.
5. On `FAILED`: `Payment` `FAILED`, `Order` `FAILED`, restock reserved quantities, write events. On `PENDING`: leave as is (the `reconcile_payments` job retries).
6. A paid order is never created from an unverified or failed payment.

- Refunds: if the provider has no refund API, record the refund as `PENDING_MANUAL` for an admin to handle outside the system and mark `PROCESSED` with a reference afterwards.
- Do not store raw card data; use the provider's hosted or tokenised flow.

## 6. Media
- The client uploads directly to storage using a short-lived signed payload from `POST /api/v1/uploads/sign` (session + role checked, rate limited).
- Allow `image/jpeg`, `image/png`, `image/webp`; max 5 MB per image (`uploads.maxImageMb`), max 8 per product (`uploads.maxImagesPerProduct`). **Validate the real file type by magic bytes after upload** (do not trust the declared type), and **strip EXIF/GPS metadata** (artisans' workshop locations are private). Generate responsive sizes through the storage CDN. Require alt text or auto-fill it from the product title.
- Verification documents (`image/jpeg`, `image/png`, `application/pdf`, max 10 MB) go to a private bucket/folder, readable only by admins through signed, expiring URLs (default 5 minutes) generated by the backend, and every access writes an `AuditLog` entry.

## 7. Environment variables
Commit `.env.example` in both `backend/` and `frontend/`. Never commit `.env` or `.env.local`.

### `backend/.env.example`
```dotenv
APP_ENV=development              # development | test | staging | production
LOG_LEVEL=INFO
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/enku_made
TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/enku_made_test
SECRET_KEY=change-me-in-production
ENCRYPTION_KEY=                  # base64 32-byte key for AES-GCM (generate once, never rotate without a migration plan)
SESSION_COOKIE_NAME=enku_session
CSRF_COOKIE_NAME=enku_csrf
SESSION_TTL_DAYS=14
FRONTEND_URL=http://localhost:3000
BACKEND_URL=http://localhost:8000
CORS_ORIGINS=http://localhost:3000
CRON_SECRET=change-me-cron-secret
ADMIN_SEED_EMAIL=admin@example.com
ADMIN_SEED_PASSWORD=             # required, no default in production
STORAGE_PROVIDER=local           # local | cloudinary | s3
STORAGE_CLOUD_NAME=
STORAGE_API_KEY=
STORAGE_API_SECRET=
STORAGE_BUCKET=
MAIL_PROVIDER=console            # console | resend
RESEND_API_KEY=
MAIL_FROM=noreply@enkumade.et
PAYMENT_PROVIDER=mock            # mock | chapa | telebirr
PAYMENT_PROVIDER_SECRET=
PAYMENT_WEBHOOK_SECRET=
SENTRY_DSN=
TZ=Africa/Addis_Ababa
```

### `frontend/.env.example`
```dotenv
NEXT_PUBLIC_APP_URL=http://localhost:3000
API_INTERNAL_URL=http://localhost:8000     # used by rewrites and SSR fetches; the browser only calls /api/v1/*
NEXT_PUBLIC_SENTRY_DSN=
TZ=Africa/Addis_Ababa
```
Secrets live strictly in `backend/.env`. Never expose secrets through `NEXT_PUBLIC_*`. CI fails if a known secret name appears in the built client bundle.

## 8. Security, privacy, reliability checklist
**Transport and browser**
- HTTPS only in production; `HttpOnly`, `Secure`, `SameSite=Lax` cookies; CSRF per section 4; explicit CORS allowlist (`allow_credentials=True` only for `FRONTEND_URL`).
- Security headers: `Content-Security-Policy` (no inline scripts except nonce), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, HSTS in production.

**Input, output and data access**
- Server-side Pydantic v2 validation and output encoding. Parameterised queries only (SQLAlchemy). User text is stored as plain text or restricted markdown, never raw HTML.
- RBAC and ownership checks on every query and mutation touching seller or customer data; list endpoints always filter by owner in SQL, not after loading.
- Never return `password_hash`, token hashes, `payout_info`, `raw_payload` or private document keys from any endpoint. Response schemas are explicit allow-lists.

**Secrets and sensitive data**
- Do not store raw card data. Encrypt `seller_profiles.payout_info` at rest (AES-GCM, section 1) and never expose it on public endpoints.
- Collect only necessary personal data. A privacy notice explains use. Admin access is limited and logged. Account deletion anonymises the user while keeping order and financial records (BUSINESS_RULES section 15). Have the retention policy and the applicable Ethiopian data-protection obligations reviewed by qualified counsel before launch.
- Logs never contain secrets, tokens, full card/payout data or raw PII (mask emails/phones).

**Payments and integrity**
- Idempotency key on checkout; unique constraints prevent duplicate payment records; verify webhook signatures; verify amount and currency server-side.

**Operations**
- Structured JSON error logging, uptime monitoring on `/api/v1/health`, daily database backups with a **tested** restore.
- Dependency audits in CI (`pip-audit`, `pnpm audit`) and Dependabot/Renovate for updates.
- Production admin and seller sessions: consider requiring email re-verification for payout detail changes (audit-logged).

## 9. Performance
- Next.js Server Components with cache tags/revalidation for public pages (`/`, `/shop`, `/products/[slug]`, `/artisans`, `/leaderboard`); revalidate on the relevant mutations (product publish, ranking rebuild).
- DB indexes per `docs/DATA_MODEL.md`; paginate every collection endpoint with explicit limits (max `pageSize` 50); avoid N+1 by using `selectinload`/joins and test hot endpoints with a query-count assertion.
- Public leaderboard and homepage read precomputed `sales_summaries`, never raw order tables.
- Budgets for public pages on a throttled "Slow 4G" profile with a mid-range Android device: LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms, ≤ 170 KB gzipped JavaScript on the first load of `/` and `/products/[slug]`. Images lazy-loaded with `sizes`, first image `priority`.

## 10. Testing strategy
- **Backend unit (`backend/tests/unit/`):** money arithmetic and rounding, EAT week/month boundaries (including 23:59:59 Sunday and 00:00 Monday EAT), phone normalisation, stock reservation, payment confirmation idempotency, ranking calculation (periods, refunds, tie-breakers, exclusions), review eligibility, order-status derivation, guards.
- **Backend integration (`backend/tests/integration/`):** FastAPI API tests against a real PostgreSQL verifying transactions, `CHECK (stock >= 0)`, **concurrent checkout** (two threads/sessions racing for the last unit: exactly one succeeds), duplicate webhooks, cross-tenant 404s, CSRF and rate limits. Do not mock the database.
- **Frontend unit (`frontend/tests/unit/`):** money formatter, EAT date formatting, i18n helper, UI state components.
- **E2E (`frontend/tests/e2e/`, Playwright + mock payment provider):** guest browse → register → checkout → seller fulfils → delivered → review; seller application → admin approval → publish product; mobile viewport (360 px) for the key flows.
- **Coverage gate:** backend `services/` and `core/` ≥ 85% line coverage; the build fails below it.
- **CI:** runs on every PR with a PostgreSQL service container; backend and frontend jobs in parallel; E2E on `main` and on PRs touching `frontend/` or `backend/`.
- **Seed script:** see `docs/DATA_MODEL.md` (Seed data).

## 11. Background jobs and reliability (v2)
Each job is idempotent, processes in small batches, takes a PostgreSQL advisory lock (`pg_try_advisory_lock`) so overlapping runs exit early, and uses `FOR UPDATE SKIP LOCKED` when claiming rows.

| Job | Route and CLI | Schedule (suggested) | Purpose |
|---|---|---|---|
| `expire_reservations` | `POST /api/v1/cron/expire-reservations` · `python -m app.jobs.expire_reservations` | every 5 min | `PENDING_PAYMENT` orders past `reserved_until` → `EXPIRED`, restock |
| `expire_unaccepted` | `.../cron/expire-unaccepted` | every 30 min | Cancel shipments not accepted within `fulfilment.acceptWithinHours`, create refund, notify |
| `reconcile_payments` | `.../cron/reconcile-payments` | every 10 min | Re-verify `PENDING`/stale `INITIATED` payments with the provider |
| `send_emails` | `.../cron/send-emails` | every minute | Send `email_outbox` rows with exponential backoff (max 5 attempts, then `FAILED` + admin alert) |
| `rebuild_rankings` | `.../cron/rebuild-rankings` | nightly 02:00 EAT (and hourly when `ranking.holdDays` > 0) | Recompute `sales_summaries`, ranks, badges |
| `purge_sessions` | `.../cron/purge-sessions` | daily | Delete expired sessions/tokens and old rate-limit counters |

- The scheduler is an owner/hosting decision (host cron, GitHub Actions `schedule`, or a cron service). It only needs to call the protected routes.
- Emails are written to `email_outbox` **inside the business transaction**; a mail outage can never roll back or block an order.
- Every cross-aggregate change (stock, order status, payment, rankings inputs) happens inside one transaction so partial states cannot be observed.

## 12. Environments and deployment (v2)
| Environment | Purpose | Notes |
|---|---|---|
| `development` | Local | `docker compose up -d`, mock payments, console mail, local storage |
| `staging` | Pre-release, owner review | Production-like; mock or provider sandbox payments; seeded demo data |
| `production` | Live | Real provider, real storage and mail; no demo seed |

- Branching: trunk-based with short-lived feature branches; Conventional Commits; PRs must pass CI.
- Release: run `alembic upgrade head` **before** starting the new backend version. Migrations are forward-only and use expand/contract (add nullable → backfill → enforce) so the previous app version keeps working during a deploy.
- Backups: daily automated PostgreSQL backups, retention ≥ 14 days, monthly restore drill. Object storage versioning on for private documents.
- Rollback: redeploy the previous build; do not downgrade the database unless a tested down-migration exists.
- Domain, TLS, CDN and region: owner decisions (BUILD_PLAN open decision 15). Put static assets and images behind a CDN with an African or nearby edge.

## 13. Observability and operations (v2)
- Every request gets an `X-Request-ID` (generated if absent), returned in responses and in the error envelope, and attached to every log line.
- JSON logs with fields: `ts`, `level`, `requestId`, `userId` (if any), `route`, `status`, `durationMs`, `event`.
- Health: `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (database reachable and migrations at head).
- Alert on: 5xx rate, failed payment verifications, `PENDING` payments older than 30 min, `email_outbox` rows in `FAILED`, job not run within 2× its schedule, DB disk/connection saturation.
- Admin dashboard surfaces operational queues: stale unaccepted shipments, pending refunds, `PENDING_MANUAL` refunds, sellers awaiting review.

## 14. Key architectural decisions (v2)
| # | Decision | Why |
|---|---|---|
| A1 | Money is integer santim end to end; computed only on the backend | No float rounding errors; single source of truth |
| A2 | Services never import FastAPI and never commit | Unit-testable; one transaction per request |
| A3 | Same-origin API through a Next.js rewrite | First-party cookies, no CORS, simpler CSRF |
| A4 | PostgreSQL-backed rate limiting and job locks | Correct with multiple workers, no extra infrastructure |
| A5 | Email through a transactional outbox | Mail failures cannot affect orders |
| A6 | Public ranking pages read `sales_summaries` | Fast, cacheable, auditable |
| A7 | Shipment is the fulfilment unit; items mirror it | One status machine per seller per order (BUSINESS_RULES section 2) |
| A8 | Single immutable `order_events` timeline | Customer, seller and admin see identical history |
| A9 | Native PostgreSQL `UUID` primary keys | Compact, indexed, no ambiguity between UUID and CUID |
