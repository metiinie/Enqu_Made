# Enku Made

A mobile-first marketplace for Ethiopian handmade art and crafts. Verified artisans list products; customers browse, pay and track orders; admins verify, moderate, refund and pay out. A transparent **Best-selling Artisans** leaderboard (Africa/Addis_Ababa time) highlights top makers.

**Stack:** Next.js (App Router, TypeScript) · Tailwind + shadcn/ui · FastAPI (Python 3.12) · PostgreSQL + SQLAlchemy 2.0 + Alembic · Argon2id cookie sessions · provider-agnostic payments · Cloudinary/S3 media.

> Status: Documentation set v2 applied and implemented across Phases 0–7 of [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md).

## Documentation
| Doc | Purpose |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules and kickoff prompt for AI coding agents |
| [`docs/PRD.md`](docs/PRD.md) | Vision, personas, MVP requirements, later releases |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, folders, layering, auth, payments, security, jobs, deployment |
| [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) | Statuses, stock, checkout, commission, delivery, reviews, rankings, settings |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | Tables, enums, constraints, indexes, seed data |
| [`docs/API.md`](docs/API.md) | Endpoint catalogue, error codes, conventions |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Tokens (contrast-checked), components, accessibility, mobile behaviour |
| [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md) | Phases, acceptance tests, open decisions, risks |
| [`docs/ANALYSIS.md`](docs/ANALYSIS.md) | Review of the v1 docs: findings, changes, decisions to confirm |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Production build & deployment guide for Render + Vercel |

## Prerequisites
Python 3.12+, [`uv`](https://docs.astral.sh/uv/), Node.js 20+ (LTS), `pnpm`, Docker.

## Quick start (after Phase 0 is built)
```bash
# 1. Database (and Mailpit)
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env            # set SECRET_KEY, ENCRYPTION_KEY, ADMIN_SEED_PASSWORD
uv sync
uv run alembic upgrade head
uv run python -m app.db.seed --demo
uv run uvicorn app.main:app --reload      # http://localhost:8000/api/v1/health

# 3. Frontend (new terminal)
cd frontend
cp .env.example .env.local
pnpm install
pnpm dev                                   # http://localhost:3000
```

## Quality checks
```bash
# backend/
uv run ruff check . && uv run ruff format --check . && uv run mypy app && uv run pytest
# frontend/
pnpm lint && pnpm typecheck && pnpm test && pnpm e2e
```
`make check` runs both. CI runs the same on every pull request.

## Working with an AI IDE
1. Open the repository root in your AI IDE.
2. Paste the **kickoff prompt** from [`AGENTS.md`](AGENTS.md#7-kickoff-prompt-paste-into-the-ai-ide-to-start).
3. Review each phase summary, then reply **"continue"**.

## Seller Studio (`/seller/*`) Design & Palette
The Seller Studio uses its own dedicated high-clarity workspace palette (defined in [`frontend/src/app/globals.css`](frontend/src/app/globals.css)) while keeping public storefront and Admin pages on the warm Ethiopian clay/sand/forest palette in [`docs/DESIGN.md`](docs/DESIGN.md).

| Token | Value | Purpose |
|---|---|---|
| `--seller-bg` | `#F4F4F6` | Studio workspace canvas |
| `--seller-surface` | `#FFFFFF` | Cards, sidebar rail, mobile bottom bar |
| `--seller-ink` | `#111111` | Primary text, active sidebar pills, primary studio CTAs |
| `--seller-muted-text` | `#5C5C60` | WCAG AA secondary text & labels on `#FFFFFF` / `#F4F4F6` |
| `--seller-muted` | `#8E8E93` | Muted icons & non-text accents only |
| `--seller-border` | `#E5E5EA` | 1 px hairline card and rail borders |
| `--seller-accent` | `#FACC15` | Verified shop badge, active filter pills, primary CTA icon highlight (pair with `--seller-ink`) |
| `--seller-info` / `--seller-info-text` | `#60A5FA` / `#1D4ED8` | Order/balance badges and action links |

- **Navigation:** 2-group sidebar on desktop (`Daily Operations`: Overview, Orders, Products, Enquiries; `Finance & Studio`: Payouts, Performance & Reviews, Shop Profile) plus a top `+ New Product` CTA and a 5-tab mobile bottom bar (`Overview`, `Orders`, `Products`, `Payouts`, `More`).
- **Operational clarity:** Authenticated `/seller/*` and `/admin/*` screens keep data static and immediate (no StageShow marketing animations or count-up tickers).

## Business settings awaiting owner confirmation
Commission, payout schedule, delivery model, return window, ranking policy and similar rules are **settings marked `[CONFIRM]`**. The app runs with safe defaults and shows a warning in `/admin/settings` until each is confirmed. See [`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md#open-decisions-to-ask-the-owner-do-not-guess).

## Security
Report vulnerabilities privately to the owner. Never commit `.env` files or secrets. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#8-security-privacy-reliability-checklist).
