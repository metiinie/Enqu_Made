# AGENTS.md: rules for AI coding agents working on Enku Made

Enku Made is a mobile-first marketplace where Ethiopian artisans sell handmade products and customers discover, buy and review them. Read `docs/` before coding. This file is the short version of the rules.

## Stack (owner-confirmed; change only if the owner says so)
- **Repository layout:** decoupled `frontend/`, `backend/`, `docs/`, and root `README.md`.
- **Frontend (`frontend/`):** Next.js (App Router) + TypeScript strict · Tailwind CSS + shadcn/ui · Zod + React Hook Form · Vitest + Playwright.
- **Backend (`backend/`):** Python 3.12+ · FastAPI · PostgreSQL + SQLAlchemy 2.0 + Alembic · Pydantic v2 · Cookie-based server sessions (Argon2id passwords, HttpOnly/Secure/SameSite cookies) · Cloudinary-compatible image storage behind a `StorageAdapter` · Resend behind a `Mailer` interface · pytest + Ruff + mypy.

## Commands (keep these working)
### Backend (`backend/`)
- `uvicorn app.main:app --reload` run API locally · `ruff check .` & `ruff format --check .` lint/format · `mypy app tests` typecheck · `pytest` unit/integration tests
- `alembic upgrade head` apply migrations · `python -m app.db.seed` seed DB

### Frontend (`frontend/`)
- `pnpm dev` run locally · `pnpm lint` · `pnpm typecheck` · `pnpm test` (unit) · `pnpm test:e2e` (Playwright)

## Non-negotiable rules
1. **Money:** integer santim (`..._minor` in Python/PostgreSQL, `...Minor` in JSON/TypeScript; 1 ETB = 100 santim). Format as "ETB 1,250" only in the UI. Never use floats for money.
2. **Backend is the authority:** recompute prices, totals, fees and stock in Python backend services. Ignore any client-sent price, role, seller id or payment status. The frontend never accesses the database directly.
3. **Authorisation on every mutation and every dashboard read:** check role AND ownership (a seller may only touch rows where `seller_id` is theirs). Use the FastAPI dependencies and guards in `backend/app/auth/guards.py`.
4. **Payments:** an order is PAID only after server-to-server verification with the provider (webhook and/or verify API) inside the Python backend. Never from a browser redirect. Processing must be idempotent.
5. **Config, not constants:** commission, delivery fees, ranking periods, badge thresholds and review rules live in the `settings` table. Never hard-code unapproved fees or prices. Read `docs/BUSINESS_RULES.md` section "Settings".
6. **Rankings:** rank by completed, paid, delivered NET sales (refunds subtracted). Sales rank and star ratings are separate indicators. Never present sales volume as quality.
7. **Reviews:** only verified buyers of a DELIVERED order item. Sellers can reply once; they cannot delete reviews. Admins can hide with a reason; keep an audit record.
8. **Audit log** every sensitive admin action (seller approval, listing moderation, refunds, review hiding, settings changes).
9. **Validate all input:** Pydantic v2 schemas on the backend (authoritative) and Zod on the frontend (UX). Validate upload type and size on the server. Never store raw card data.
10. **Don't invent:** if a business rule is missing or ambiguous, add a `TODO(owner-decision)` and ask the user. List open decisions in `docs/BUILD_PLAN.md`.

## Code conventions
- **Frontend (`frontend/src/`):** feature-based folders under `frontend/src/features/*`; shared helpers in `frontend/src/lib/` (API client, money formatting, EAT dates, i18n `t()`). No business logic in React components.
- **Backend (`backend/app/`):** layered architecture: `api/` (FastAPI routers) → `services/` (framework-free business logic, unit-tested) → `models/` (SQLAlchemy ORM). External providers (`payments`, `storage`, `mail`) live behind Python Protocols in `backend/app/providers/`.
- **API contract:** versioned REST JSON under `/api/v1/...`. Python and Postgres use `snake_case`; JSON payloads use `camelCase` via a shared Pydantic base schema. Errors use a consistent `{ "error": { "code", "message", "details" } }` shape.
- **UI states:** every list page needs loading, empty and error states. Every form needs validation messages and a disabled/pending state.
- **Accessibility:** semantic HTML, labels, focus states, keyboard navigation, alt text, contrast ≥ 4.5:1.
- **i18n:** UI text goes through a `t()` helper from day one (English only for MVP; Amharic is a planned later language).
- **Commits:** small commits, one concern each. Do not refactor unrelated code.

## Definition of done (per phase)
Backend lint (`ruff`), typecheck (`mypy`), tests (`pytest`) AND frontend lint, typecheck, tests pass · relevant acceptance tests from `docs/BUILD_PLAN.md` pass · no TODO left without owner-decision tag · short summary written for the user.
