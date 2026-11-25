# Architecture

Enku Made uses a decoupled **frontend + Python backend** architecture:
- `frontend/` serves the responsive mobile-first web UI (with SSR for public SEO pages) and talks to the backend strictly over HTTP (`/api/v1/*`).
- `backend/` is a Python FastAPI service owning PostgreSQL access, authentication, authorization, business logic, payments, media signing, background jobs, and audit logging.

## 1. Stack (owner-confirmed)
| Concern | Choice | Note |
|---|---|---|
| Frontend framework | Next.js (App Router), TypeScript strict | SSR/ISR for SEO and speed on public pages; calls Python API |
| Frontend UI | Tailwind CSS + shadcn/ui | Tokens in `docs/DESIGN.md` |
| Frontend forms/validation | React Hook Form + Zod | Client-side UX validation mirroring backend Pydantic schemas |
| Backend framework | Python 3.12+, FastAPI | Typed async/sync REST API (`/api/v1/*`), OpenAPI docs, dependency injection |
| Backend validation | Pydantic v2 | Authoritative server-side request/response validation & typed settings |
| Database & ORM | PostgreSQL + SQLAlchemy 2.0 + Alembic (`psycopg` v3) | Relational; money as integer santim (`..._minor`); raw SQL migrations for `CHECK`/GIN constraints |
| Auth & sessions | Argon2id password hashing + DB-backed sessions in `HttpOnly`, `Secure`, `SameSite=Lax` cookies | Instant revocation on suspension/logout/role change; add phone OTP later |
| Media | Cloudinary-compatible (or S3) behind Python `StorageAdapter` Protocol | Signed uploads via `POST /api/v1/uploads/sign`; type/size validation |
| Email | Resend behind Python `Mailer` Protocol | SMS provider can be added behind `Notifier` |
| Payments | Python `PaymentProvider` Protocol; first adapter = owner-approved Ethiopian provider (e.g. Chapa or Telebirr) | Follow provider official docs; isolated in `backend/app/providers/payments/` |
| Scheduled jobs | Protected FastAPI cron routes (`/api/v1/cron/*`, header `X-Cron-Secret`) + runnable Python CLI modules (`python -m app.jobs.*`) | Stock reservation expiry, ranking rebuild, email retries |
| Tests & quality | Backend: `pytest`, `ruff`, `mypy` · Frontend: `Vitest`, `Playwright`, `ESLint`, `Prettier`, `tsc` | Full unit, API integration, and E2E coverage |
| i18n | Lightweight `t()` helper in `frontend/src/lib/i18n.ts`, English only at MVP | Plan for Amharic (Ethiopic script) later |
| Hosting | Node host for `frontend/` + Python ASGI host (uvicorn/gunicorn) for `backend/` + managed Postgres | Pick region/CDN that serves Ethiopia well (owner decision) |

## 2. Folder structure
```text
EnquMade/
├── README.md
├── AGENTS.md
├── .github/
│   └── workflows/
│       └── ci.yml                          # Runs backend (ruff, mypy, pytest) & frontend (lint, typecheck, test)
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── BUSINESS_RULES.md
│   ├── DATA_MODEL.md
│   ├── DESIGN.md
│   └── BUILD_PLAN.md
├── backend/
│   ├── pyproject.toml                      # Dependencies, ruff, mypy, pytest config
│   ├── alembic.ini
│   ├── .env.example
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/                       # Schema + raw SQL migrations (CHECK, GIN indexes)
│   ├── app/
│   │   ├── main.py                         # FastAPI app factory, CORS, security headers, middleware
│   │   ├── core/
│   │   │   ├── config.py                   # Pydantic Settings (env vars)
│   │   │   ├── money.py                    # Integer santim arithmetic & ETB formatting helpers
│   │   │   ├── dates.py                    # Africa/Addis_Ababa week/month boundary helpers
│   │   │   ├── slug.py                     # Unique slug generation
│   │   │   ├── security.py                 # Argon2id hashing, token generation, CSRF helpers
│   │   │   └── errors.py                   # Domain exception hierarchy & HTTP error handlers
│   │   ├── db/
│   │   │   ├── base.py                     # SQLAlchemy DeclarativeBase & naming conventions
│   │   │   ├── session.py                  # Engine, SessionLocal, get_db dependency
│   │   │   └── seed.py                     # Dev seed script (python -m app.db.seed)
│   │   ├── models/                         # SQLAlchemy 2.0 ORM models (source of truth)
│   │   │   ├── enums.py
│   │   │   ├── user.py                     # User, UserSession, PasswordResetToken, Address
│   │   │   ├── seller.py                   # SellerProfile, SellerDocument, Payout, Enquiry
│   │   │   ├── catalogue.py                # Category, Product, ProductImage
│   │   │   ├── commerce.py                 # Cart, CartItem, WishlistItem, DeliveryZone, Order, OrderItem, Payment, Refund, Shipment, ShipmentEvent
│   │   │   ├── trust.py                    # Review, SalesSummary, SellerBadge
│   │   │   └── platform.py                 # HomepageFeature, Setting, AuditLog
│   │   ├── schemas/                        # Pydantic v2 request/response DTOs (camelCase JSON aliases)
│   │   │   ├── base.py                     # CamelModel, paginated response, error envelope
│   │   │   └── ...                         # auth.py, catalogue.py, cart.py, orders.py, reviews.py, seller.py, admin.py, leaderboard.py
│   │   ├── auth/
│   │   │   ├── sessions.py                 # Cookie session create/verify/revoke
│   │   │   └── guards.py                   # require_user, require_role, require_approved_seller, assert_owns
│   │   ├── services/                       # Business logic, FastAPI-free, unit-tested
│   │   │   ├── auth.py
│   │   │   ├── sellers.py
│   │   │   ├── catalogue.py
│   │   │   ├── cart.py
│   │   │   ├── orders.py
│   │   │   ├── payments.py
│   │   │   ├── inventory.py
│   │   │   ├── refunds.py
│   │   │   ├── reviews.py
│   │   │   ├── rankings.py
│   │   │   ├── badges.py
│   │   │   ├── settings.py
│   │   │   ├── audit.py
│   │   │   └── notifications.py
│   │   ├── providers/
│   │   │   ├── payments/                   # types.py (Protocol), mock.py, chapa.py
│   │   │   ├── storage/                    # types.py (Protocol), local.py, cloudinary.py
│   │   │   └── mail/                       # types.py (Protocol), console.py, resend.py
│   │   ├── api/
│   │   │   ├── router.py                   # Mounts all /api/v1 routers
│   │   │   └── v1/
│   │   │       ├── health.py
│   │   │       ├── auth.py
│   │   │       ├── catalogue.py
│   │   │       ├── artisans.py
│   │   │       ├── leaderboard.py
│   │   │       ├── cart.py
│   │   │       ├── checkout.py
│   │   │       ├── account.py
│   │   │       ├── reviews.py
│   │   │       ├── seller.py
│   │   │       ├── admin.py
│   │   │       ├── uploads.py
│   │   │       ├── webhooks.py             # /api/v1/payments/webhook/{provider}
│   │   │       └── cron.py                 # /api/v1/cron/expire-reservations, rebuild-rankings
│   │   └── jobs/
│   │       ├── expire_reservations.py
│   │       └── rebuild_rankings.py
│   └── tests/
│       ├── conftest.py
│       ├── unit/                           # money, dates, services, rankings, eligibility
│       └── integration/                    # FastAPI TestClient + Postgres API tests
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── next.config.ts
    ├── .env.example
    ├── src/
    │   ├── app/                            # Next.js App Router pages
    │   │   ├── (public)/                   # /, /shop, /products/[slug], /artisans, /leaderboard, /how-rankings-work, /about, /help, /policies/[slug]
    │   │   ├── (auth)/                     # /login, /register, /forgot-password
    │   │   ├── account/
    │   │   ├── seller/
    │   │   └── admin/
    │   ├── features/                       # Feature UI modules & typed API hooks/loaders
    │   │   ├── catalogue/
    │   │   ├── cart/
    │   │   ├── checkout/
    │   │   ├── orders/
    │   │   ├── reviews/
    │   │   ├── artisans/
    │   │   ├── leaderboard/
    │   │   ├── seller/
    │   │   └── admin/
    │   ├── components/
    │   │   ├── ui/                         # shadcn/ui primitives
    │   │   └── layout/                     # Header, Footer, MobileMenu
    │   └── lib/                            # api.ts, money.ts, dates.ts (Africa/Addis_Ababa), i18n.ts, validation/
    └── tests/
        ├── unit/                           # Vitest
        └── e2e/                            # Playwright (runs against frontend + backend)
```

## 3. Layering rules
- **Frontend:** Server Components and Client Components call the Python backend via `frontend/src/lib/api.ts` (forwarding session cookies on SSR). Frontend never touches the database and never computes authoritative prices, totals, fees, stock, or rankings.
- **Backend API layer (`backend/app/api/v1/`):** parses/validates input with Pydantic v2, enforces auth/role via `backend/app/auth/guards.py`, delegates to `backend/app/services/*`, and maps domain errors to HTTP status codes.
- **Backend Service layer (`backend/app/services/`):** holds all business rules and talks to PostgreSQL via SQLAlchemy 2.0. Services must never import FastAPI (`Request`, `Response`, `HTTPException`); they raise typed domain exceptions from `app.core.errors` so they remain cleanly unit-testable.
- **Providers (`backend/app/providers/`):** payments, storage, and mail live behind Python `Protocol` interfaces, with `mock`/`local`/`console` implementations used in dev and tests.
- **Settings:** all configurable business rules are read through `backend/app/services/settings.py` (cached, typed, returning `None` for unapproved `[CONFIRM]` defaults where applicable).
- **JSON Naming:** Python code and PostgreSQL columns use `snake_case` (`price_minor`, `seller_id`); Pydantic response/request models inherit from `CamelModel` (`alias_generator=to_camel`, `populate_by_name=True`) so JSON API contracts and TypeScript types use clean `camelCase` (`priceMinor`, `sellerId`).

## 4. Auth and roles
- Roles: `CUSTOMER`, `SELLER`, `ADMIN`.
- Session storage: opaque random token stored hashed in `user_sessions`, delivered to the browser as an `HttpOnly`, `Secure` (in HTTPS/prod), `SameSite=Lax` cookie (`enku_session`).
- Backend guards (`backend/app/auth/guards.py`):
  - `require_user`: validates session cookie, checks `user.status == ACTIVE`.
  - `require_role(*roles)`: enforces allowed roles.
  - `require_approved_seller`: returns the user's `SellerProfile` only if `status == APPROVED`.
  - `assert_owns(resource_seller_id, seller_profile.id)` (and customer ownership checks for customer resources).
- Frontend Next.js middleware checks `/api/v1/auth/me` (or session presence) to redirect unauthenticated users away from `/account`, `/seller`, `/admin`; backend guards re-check on EVERY request (defence in depth).
- Unapproved sellers: no public shop, products not visible, cannot publish.
- Rate-limit login, register, password reset, review submit, and enquiry submit in the Python backend.
- Admin accounts are created by seed/CLI, never by public sign-up.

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

class PaymentProvider(Protocol):
    name: str
    def create_checkout(self, data: CheckoutInput) -> CheckoutResult: ...
    def verify(self, tx_ref: str) -> VerifyResult: ...
    def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult: ...
    def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]: ...
```
- Webhook (`POST /api/v1/payments/webhook/{provider}`) and return-page verification (`POST /api/v1/checkout/verify`) both call `payments_service.confirm_payment(tx_ref)`, which: loads the `Payment` with a row lock (`SELECT ... FOR UPDATE`), calls `provider.verify(tx_ref)`, verifies `amount_minor` and `currency == "ETB"` match the order total, and in one DB transaction marks `Payment` `SUCCESS` and `Order` `PAID`. Processing is strictly idempotent (`UNIQUE(provider, provider_ref)`, status guards, row lock).
- Never trust query-string params from the redirect. Verify webhook signatures per provider docs.
- Failed or unverified payments never create a paid order and release reserved stock.
- If the provider has no refund API, refunds are recorded in the DB as `PENDING_MANUAL` and handled by an admin outside the system.

## 6. Media
- Client uploads directly to storage using a short-lived signed upload payload from `POST /api/v1/uploads/sign` (checks session and role).
- Allow `image/jpeg`, `image/png`, `image/webp`; max 5 MB per image (configurable via `uploads.maxImageMb`), max 8 images per product (`uploads.maxImagesPerProduct`). Generate responsive sizes via the storage CDN. Require alt text or auto-fill it from the product title.
- Seller verification documents go to a private bucket/folder, accessible to admins only through signed, expiring URLs generated by the backend.

## 7. Environment variables
Commit `.env.example` in both `backend/` and `frontend/`. Never commit `.env` or `.env.local`.

### `backend/.env.example`
```dotenv
APP_ENV=development
DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/enku_made
SECRET_KEY=change-me-in-production
SESSION_COOKIE_NAME=enku_session
SESSION_TTL_DAYS=14
FRONTEND_URL=http://localhost:3000
BACKEND_URL=http://localhost:8000
CORS_ORIGINS=http://localhost:3000
CRON_SECRET=change-me-cron-secret
STORAGE_PROVIDER=local        # local | cloudinary | s3
STORAGE_CLOUD_NAME=
STORAGE_API_KEY=
STORAGE_API_SECRET=
STORAGE_BUCKET=
MAIL_PROVIDER=console         # console | resend
RESEND_API_KEY=
MAIL_FROM=noreply@enkumade.et
PAYMENT_PROVIDER=mock         # mock | chapa | telebirr
PAYMENT_PROVIDER_SECRET=
PAYMENT_WEBHOOK_SECRET=
TZ=Africa/Addis_Ababa
```

### `frontend/.env.example`
```dotenv
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:8000
API_INTERNAL_URL=http://localhost:8000
TZ=Africa/Addis_Ababa
```

Secrets live strictly in `backend/.env`. Never expose secrets via `NEXT_PUBLIC_*`.

## 8. Security, privacy, reliability checklist
- HTTPS only in production; `HttpOnly`, `Secure`, `SameSite=Lax` cookies; CSRF protection (`Origin`/`Referer` verification + CSRF token for unsafe methods); explicit CORS allowlist (`allow_credentials=True` only for `FRONTEND_URL`); strict security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`).
- Server-side Pydantic v2 validation and output encoding. Parameterised queries only (SQLAlchemy). Sanitise any user-supplied text (store plain text or restricted markdown).
- RBAC + ownership checks on every query and mutation touching seller or customer data.
- Do not store raw card data. Use the payment provider's hosted or tokenised flow.
- Encrypt `seller_profiles.payout_info` at rest and never expose it on public endpoints.
- Collect only necessary personal data. Privacy notice explains use. Admin access is limited and logged. Define retention and deletion procedure (account deletion anonymises the user while keeping order and financial records).
- Idempotency key on checkout submit; unique constraints prevent duplicate payment records.
- Structured JSON error logging (no secrets or PII in logs), uptime monitoring (`/api/v1/health`), daily DB backups with a tested restore.
- Dependency audits in CI (`pip-audit` for backend, `pnpm audit` for frontend).

## 9. Performance
- Next.js Server Components with cache tags/revalidation for public pages (`/`, `/shop`, `/products/[slug]`, `/artisans`, `/leaderboard`).
- DB indexes per `docs/DATA_MODEL.md`; paginate every collection endpoint with explicit limits.
- Image lazy-loading and `sizes`; avoid large client bundles on public pages.

## 10. Testing strategy
- **Backend unit tests (`backend/tests/unit/`):** money arithmetic, EAT week/month boundaries, stock reservation, payment confirmation idempotency, ranking calculation (periods, refunds, tie-breakers), review eligibility, role/ownership guards.
- **Backend integration tests (`backend/tests/integration/`):** FastAPI API tests against PostgreSQL verifying transactions, `CHECK (stock >= 0)`, concurrent checkout locking, webhooks, and RBAC.
- **Frontend unit tests (`frontend/tests/unit/`):** money formatter, EAT date formatting, i18n helper, UI state components.
- **E2E tests (`frontend/tests/e2e/`, Playwright + mock payment provider):** guest browse → register → checkout → seller fulfils → delivered → review; seller application → admin approval → publish product.
- **Seed script (`python -m app.db.seed`):** creates 1 admin, 3 approved sellers (+1 pending), 6 categories, ~20 products, 2 delivery zones, default settings, sample orders in several states, sample reviews, and draft policy pages.
