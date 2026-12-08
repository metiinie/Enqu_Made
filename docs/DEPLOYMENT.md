# Deployment Guide: Render (Backend + PostgreSQL) & Vercel (Frontend)

Enku Made runs cleanly as:
- **Backend + PostgreSQL** on **Render** (`backend/`, Python 3.12, FastAPI + Alembic + PostgreSQL 16)
- **Frontend** on **Vercel** (`frontend/`, Next.js 15 App Router, proxying `/api/v1/*` to Render via `API_INTERNAL_URL`)

---

## 1. Prerequisites & Secrets Checklist

Generate the required 32-byte encryption key locally before deploying:

```bash
python -c "import secrets, base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

Have your production / sandbox provider keys ready:
- **Chapa:** `PAYMENT_PROVIDER_SECRET` and `PAYMENT_WEBHOOK_SECRET`
- **Resend:** `RESEND_API_KEY` and verified sender `MAIL_FROM`
- **Cloudinary:** `STORAGE_CLOUD_NAME`, `STORAGE_API_KEY`, `STORAGE_API_SECRET`

---

## 2. Deploy Backend + PostgreSQL on Render

You can deploy via the repository's [`render.yaml`](../render.yaml) Blueprint or manually as a Render Web Service + PostgreSQL database.

### Option A — Render Blueprint (Recommended)
1. In Render Dashboard, select **New + -> Blueprint** and connect this Git repository.
2. Render reads `render.yaml` and creates:
   - `enku-made-db` (PostgreSQL 16)
   - `enku-made-api` (`rootDir: backend`, Python `3.12.8`, `preDeployCommand: alembic upgrade head`)
3. Fill in the prompted `sync: false` environment variables:
   - `ENCRYPTION_KEY`: 32-byte base64 key from Step 1
   - `ADMIN_SEED_PASSWORD`: strong password for the initial admin account
   - `FRONTEND_URL` & `CORS_ORIGINS`: temporary placeholder first (e.g. `https://enku-made.vercel.app`), then update to your exact Vercel URL right after Step 3
   - `BACKEND_URL`: your Render service URL (e.g. `https://enku-made-api.onrender.com`)
   - `PAYMENT_PROVIDER_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `RESEND_API_KEY`, `STORAGE_CLOUD_NAME`, `STORAGE_API_KEY`, `STORAGE_API_SECRET`
4. Deploy and wait until `https://<your-render-api>.onrender.com/api/v1/health/ready` returns `{"status":"ready","database":"ok",...}`.

### Option B — Manual Render Web Service Settings
If creating the Render Web Service manually:
- **Root Directory:** `backend`
- **Runtime:** Python (`backend/.python-version` pins `3.12.8`)
- **Build Command:** `pip install --upgrade pip && pip install .`
- **Pre-Deploy Command:** `alembic upgrade head`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips=*`
- **Health Check Path:** `/api/v1/health/ready`

> Render supplies `DATABASE_URL` starting with `postgres://...`. Both `app/core/config.py` and `alembic/env.py` automatically normalize it to `postgresql+psycopg://...`.

### One-Time Production Seed (Admin, Categories, Settings, Delivery Zones)
In Render Dashboard -> `enku-made-api` -> **Shell**, run **once** after the first migration:

```bash
python -m app.db.seed --admin
```

> `APP_ENV=production` automatically refuses `--demo` / `--full` sample data.

---

## 3. Deploy Frontend on Vercel

1. In Vercel Dashboard, select **Add New... -> Project** and import the repository.
2. Configure Build & Root Directory:
   - **Root Directory:** `frontend` (uses [`frontend/vercel.json`](../frontend/vercel.json))
   - **Framework Preset:** Next.js
   - **Install Command:** `pnpm install --frozen-lockfile`
   - **Build Command:** `pnpm build`
3. Set **Environment Variables** in Vercel **before** triggering the build (important: `next.config.ts` compiles `/api/v1/*` rewrites using `API_INTERNAL_URL` during `next build`):
   - `API_INTERNAL_URL=https://<your-render-api>.onrender.com` *(no trailing slash)*
   - `NEXT_PUBLIC_APP_URL=https://<your-vercel-domain>.vercel.app`
   - `TZ=Africa/Addis_Ababa`
4. Click **Deploy**.
5. Once Vercel assigns your live URL (`https://<your-vercel-domain>.vercel.app`):
   - Go back to Render -> `enku-made-api` -> **Environment**
   - Set `FRONTEND_URL` and `CORS_ORIGINS` to `https://<your-vercel-domain>.vercel.app` (comma-separated in `CORS_ORIGINS` if you also bind a custom domain)
   - Save changes (Render restarts with the updated CSRF/CORS allowlist).

---

## 4. External Webhook & Background Cron Setup

1. **Chapa Webhook URL:** Configure Chapa dashboard webhook URL as:
   `https://<your-render-api>.onrender.com/api/v1/payments/webhook/chapa`
2. **Background Jobs (`X-Cron-Secret`):** Schedule HTTP `POST` requests (via Render Cron Jobs, GitHub Actions `schedule`, or cron-job.org) passing header `X-Cron-Secret: <CRON_SECRET>`:
   - Every 1 min: `/api/v1/cron/send-emails`
   - Every 5 min: `/api/v1/cron/expire-reservations`
   - Every 10 min: `/api/v1/cron/reconcile-payments`
   - Every 30 min: `/api/v1/cron/expire-unaccepted`
   - Daily (02:00 EAT / 23:00 UTC): `/api/v1/cron/rebuild-rankings` and `/api/v1/cron/purge-sessions`

---

## 5. Local Production Build Verification (Before Pushing)

```bash
# Backend checks & PostgreSQL suite
cd backend
REQUIRE_POSTGRES_TESTS=1 uv run ruff check .
REQUIRE_POSTGRES_TESTS=1 uv run mypy app tests
REQUIRE_POSTGRES_TESTS=1 uv run pytest

# Frontend checks & production Next.js build
cd frontend
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
