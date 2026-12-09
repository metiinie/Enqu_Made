.PHONY: up down migrate seed seed-demo check e2e dev-backend dev-frontend

up:
	docker compose up -d

down:
	docker compose down

migrate:
	cd backend && uv run alembic upgrade head

seed:
	cd backend && uv run python -m app.db.seed --admin

seed-demo:
	cd backend && uv run python -m app.db.seed --demo

check:
	cd backend && REQUIRE_POSTGRES_TESTS=1 uv run ruff check . && uv run ruff format --check . && uv run mypy app tests && uv run pytest
	cd frontend && pnpm lint && pnpm typecheck && pnpm test && pnpm build

e2e:
	cd frontend && pnpm test:e2e

dev-backend:
	cd backend && uv run uvicorn app.main:app --reload --port 8000

dev-frontend:
	cd frontend && pnpm dev
