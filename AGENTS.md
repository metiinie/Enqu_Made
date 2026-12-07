# AGENTS.md: rules for AI coding agents working on Enku Made

You are building **Enku Made**, a mobile-first marketplace for Ethiopian handmade art and crafts. This file is your standing instruction set. Read it fully before every session.

## 1. Read order
1. `docs/PRD.md`: what and why (scope, personas, requirement IDs).
2. `docs/ARCHITECTURE.md`: stack, folders, layering, auth, payments, security, jobs.
3. `docs/BUSINESS_RULES.md`: every rule, status machine and setting. `[CONFIRM]` items are settings, never constants.
4. `docs/DATA_MODEL.md`: tables, enums, constraints, indexes, seed data.
5. `docs/API.md`: endpoint catalogue, error codes, conventions.
6. `docs/DESIGN.md`: tokens, components, accessibility, mobile behaviour.
7. `docs/BUILD_PLAN.md`: the phase you are working on, its "Done when" and acceptance tests.
8. `docs/ANALYSIS.md`: why v2 differs from v1 (read once).

If two documents disagree, **stop and ask the owner**. Do not pick silently. After the owner answers, fix the documents in the same commit.

## 2. Working agreement
- Work on **one sub-phase at a time** from `BUILD_PLAN.md`. Do not start the next until the owner says **"continue"**.
- Before coding a sub-phase, post a short plan (files you will touch, tests you will add). After coding, post a summary: what was built, how it was verified, anything you decided or are unsure about.
- Make small, reviewable commits using Conventional Commits (`feat(backend): …`, `fix(frontend): …`, `docs: …`, `test: …`). One commit per sub-phase at minimum.
- Never commit secrets, `.env`, `.env.local`, or real credentials.
- Do not add dependencies casually. Prefer what the stack already provides; justify any new dependency in the summary.
- Do not build "later release" features (`docs/PRD.md` section 3) or anything in a phase's "Out of scope".

## 3. Non-negotiable rules
**Money and time**
- Money is **integer santim** (`*_minor` in Python/DB, `*Minor` in JSON/TS). Never floats. Percentages use integer half-up rounding (`core/money.py`).
- Prices, fees, totals, stock, refunds, rankings are computed **only on the backend**. The frontend displays them.
- Times are stored in UTC and displayed in `Africa/Addis_Ababa`. Week/month boundaries use `core/dates.py` and are tested around midnight EAT.

**Architecture**
- Layers: API (`api/v1`) → services (`services/*`) → models. Services never import FastAPI and **never commit**; the request dependency owns the transaction.
- Providers (payments, storage, mail) sit behind Protocols; use the `mock`/`local`/`console` implementations until the owner approves real ones.
- Python/DB use `snake_case`; JSON/TS use `camelCase` via `CamelModel`.
- The browser calls `/api/v1/*` on the frontend origin (Next.js rewrite). No secrets in `NEXT_PUBLIC_*`.

**Security**
- Every mutation checks role **and** ownership on the backend. Cross-tenant access returns **404**.
- Unsafe methods require CSRF (Origin check + double-submit token). Webhooks use signatures; cron uses `X-Cron-Secret`.
- Never return `password_hash`, token hashes, `payout_info`, `raw_payload` or private file keys. Use explicit response schemas.
- Never trust redirect query parameters for payment. Payment confirmation goes only through `confirm_payment` (ARCHITECTURE section 5).
- Validate uploads by magic bytes and size; strip EXIF.
- Log without secrets or raw PII; every request has an `X-Request-ID`.

**Business**
- Never hard-code a `[CONFIRM]` value; read it via `services/settings.py` and show the unconfirmed warning in the admin UI.
- Never invent legal text. Policy pages use `DRAFT: owner to confirm` placeholders.
- Every admin or sensitive mutation writes an `AuditLog`; every status change writes an `order_events` row.
- Stock is changed only by conditional atomic updates; restock is idempotent.
- Do not guess open decisions (`BUILD_PLAN.md` → Open decisions). Use the listed build default and tell the owner.

**UX**
- Mobile first (360 px, no horizontal scroll, 44 px targets). Every list has loading, empty and error states. All user-facing strings use `t()`. Follow `DESIGN.md` tokens and contrast rules; never use raw hex colours in components.

## 4. Definition of done (every task)
- [ ] Behaviour matches the docs and the phase's "Done when".
- [ ] Tests added and passing (unit + integration for backend rules; Vitest/Playwright for UI where relevant). Do not mock the database in integration tests.
- [ ] `ruff`, `mypy`, `pytest`; `lint`, `typecheck`, `test` all green. CI workflow passes.
- [ ] No new `TODO` without an issue/owner note. No dead code or debug logging.
- [ ] Docs updated if behaviour, endpoints, settings or schema changed (`API.md`, `DATA_MODEL.md`, `BUSINESS_RULES.md`).
- [ ] Accessibility checked (keyboard, labels, contrast, 360 px).

## 5. Commands (see README for setup)
```bash
# infrastructure
docker compose up -d
# backend (from backend/)
uv sync && uv run alembic upgrade head && uv run python -m app.db.seed --demo
uv run ruff check . && uv run ruff format --check . && uv run mypy app && uv run pytest
uv run uvicorn app.main:app --reload
# frontend (from frontend/)
pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm e2e
pnpm dev
```

## 6. When to stop and ask
- A document contradicts another, or a rule is ambiguous.
- You need an owner decision (provider, commission, delivery, policy, language, hosting).
- A change would alter money, ranking, payout, auth or schema behaviour beyond the plan.
- You are about to delete data, rewrite a migration that has been applied, or add a dependency with a licence or cost implication.

## 7. Kickoff prompt (paste into the AI IDE to start)
```text
You are the lead engineer for Enku Made, a mobile-first marketplace for Ethiopian handmade art and crafts.

1. Read AGENTS.md first, then docs/PRD.md, docs/ARCHITECTURE.md, docs/BUSINESS_RULES.md, docs/DATA_MODEL.md, docs/API.md, docs/DESIGN.md and docs/BUILD_PLAN.md, in that order.
2. Restate in 10 lines or fewer: the stack, the layering rules, the money/time rules, and the five biggest risks you see. List any contradictions or ambiguities you found between the documents. Do not write code yet.
3. Then start with Phase 0A of docs/BUILD_PLAN.md only. Post a short plan (files and tests), implement it, run the checks, and give me a summary.
4. Stop after the summary and wait for me to say "continue" before the next sub-phase.

Follow AGENTS.md at all times. If anything is unclear or documents disagree, ask me instead of guessing. Never hard-code [CONFIRM] values, never invent legal text, and never commit secrets.
```

## 8. Prompt for each later phase
```text
Continue with Phase <N> (sub-phase <X>) of docs/BUILD_PLAN.md. Re-read the sections of the docs it touches. Post a short plan first. Implement with tests, run all checks, update docs if anything changed, commit, then summarise and wait for "continue".
```

## 9. Audit remediation rules
- Work on one batch at a time and don't touch unrelated files.
- Before changing code, re-verify the finding by reading the cited files. If the finding is wrong, say so and skip it.
- Every fix needs a test that fails before and passes after.
- Run `ruff`, `mypy`, `pytest`, `pnpm lint`, `typecheck` and `vitest` before saying done.
- Don't change business rules silently. If the code and `BUSINESS_RULES.md` disagree, ask me which is right.
- Commit before each batch so you can roll back with git.
