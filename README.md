# Enku Made

A mobile-first online marketplace for Ethiopian handmade art, crafts, and creative products.

## Repository Structure

```text
EnquMade/
├── frontend/          # Next.js (App Router, TypeScript strict), Tailwind CSS, shadcn/ui
├── backend/           # Python 3.12+, FastAPI, SQLAlchemy 2.0, Alembic, PostgreSQL
├── docs/              # Product, architecture, business rules, data model, design, build plan
├── AGENTS.md          # Engineering & AI-agent rules
└── README.md          # Project overview and local setup
```

## Architecture Overview

- **Frontend (`frontend/`)** handles SSR public pages (for SEO and fast loading on slow connections), responsive mobile-first UI, forms, and API calls to the backend. It contains no business logic and never connects directly to the database.
- **Backend (`backend/`)** is the single source of truth for authentication, authorization, pricing, stock reservation, checkout, payment verification, fulfilment workflows, verified reviews, rankings, settings, and audit logging.
- **Database** is PostgreSQL, managed via SQLAlchemy 2.0 models and Alembic migrations in `backend/`.
- **Money** is stored strictly as integer santim (`1 ETB = 100 santim`, currency `ETB`).
- **Time zone** for display and ranking period boundaries is `Africa/Addis_Ababa` (UTC+3, no DST); timestamps are stored in UTC.

## Prerequisites

- **Python** 3.12+
- **Node.js** 20+ and **pnpm** 9+
- **PostgreSQL** 15+

## Local Setup

### 1. Backend (`backend/`)

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux:        source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env
# Edit .env with your DATABASE_URL and secrets

alembic upgrade head
python -m app.db.seed
uvicorn app.main:app --reload --port 8000
```

API docs (development): `http://localhost:8000/docs`

### 2. Frontend (`frontend/`)

```bash
cd frontend
pnpm install
cp .env.example .env.local
# Ensure NEXT_PUBLIC_API_URL and API_INTERNAL_URL point to http://localhost:8000

pnpm dev
```

Web app: `http://localhost:3000`

## Common Commands

### Backend (`backend/`)
| Command | Purpose |
|---|---|
| `uvicorn app.main:app --reload --port 8000` | Run FastAPI dev server |
| `ruff check .` | Lint Python code |
| `ruff format --check .` | Check Python formatting |
| `mypy app tests` | Run strict static typechecking |
| `pytest` | Run unit & API integration tests |
| `alembic upgrade head` | Apply database migrations |
| `alembic revision --autogenerate -m "msg"` | Create a new migration |
| `python -m app.db.seed` | Seed development data |

### Frontend (`frontend/`)
| Command | Purpose |
|---|---|
| `pnpm dev` | Run Next.js dev server |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm test` | Run Vitest unit tests |
| `pnpm test:e2e` | Run Playwright end-to-end tests |

## Documentation

Read in this order before contributing:
1. [AGENTS.md](./AGENTS.md)
2. [docs/PRD.md](./docs/PRD.md)
3. [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
4. [docs/BUSINESS_RULES.md](./docs/BUSINESS_RULES.md)
5. [docs/DATA_MODEL.md](./docs/DATA_MODEL.md)
6. [docs/DESIGN.md](./docs/DESIGN.md)
7. [docs/BUILD_PLAN.md](./docs/BUILD_PLAN.md)
