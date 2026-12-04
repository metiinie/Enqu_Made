.PHONY: up down migrate seed check dev-backend dev-frontend

up:
	docker compose up -d

down:
	docker compose down

migrate:
	cd backend && uv run alembic upgrade head

seed:
	cd backend && uv run python -m app.db.seed --demo

check:
	cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy app tests && uv run pytest
	cd frontend && pnpm lint && pnpm typecheck && pnpm test

dev-backend:
	cd backend && uv run uvicorn app.main:app --reload --port 8000

dev-frontend:
	cd frontend && pnpm dev
