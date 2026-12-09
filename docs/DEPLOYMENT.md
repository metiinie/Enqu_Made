# Deployment Guide: Render Free Tier (Backend + PostgreSQL) & Vercel Hobby (Frontend)

This guide deploys **Enku Made** on **100% Free / Hobby plans** without using Render Blueprints, paid `preDeployCommand`, or Render Shell (which are restricted on Render Free plans).

---

## Architecture Summary

- **PostgreSQL 16:** Render Free PostgreSQL (or Neon Free Serverless PostgreSQL)
- **Backend API (`backend/`):** Render Free Web Service (Python `3.12.8`, pinned in `backend/.python-version`)
- **Frontend (`frontend/`):** Vercel Hobby Next.js project (`Root Directory: frontend`)

> Note on Render Free Web Services: Render Free services do not include interactive Shell or `preDeployCommand`, and sleep after 15 minutes of inactivity (~30–60s cold start). Putting `alembic upgrade head && python -m app.db.seed --admin` into the **Start Command** handles migrations and idempotent admin seeding automatically on boot.

---

## Step 1: Generate Required Secrets & Keys

Run locally to generate a 32-byte base64 key for `ENCRYPTION_KEY`, plus strong random strings for `SECRET_KEY` and `CRON_SECRET`:

```bash
python -c "import secrets, base64; print('ENCRYPTION_KEY=' + base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
python -c "import secrets; print('SECRET_KEY=' + secrets.token_urlsafe(32))"
python -c "import secrets; print('CRON_SECRET=' + secrets.token_urlsafe(24))"
```

Have your external provider keys ready (for full production mode):
- **Chapa:** `PAYMENT_PROVIDER_SECRET`, `PAYMENT_WEBHOOK_SECRET`
- **Resend:** `RESEND_API_KEY`, verified `MAIL_FROM`
- **Cloudinary:** `STORAGE_CLOUD_NAME`, `STORAGE_API_KEY`, `STORAGE_API_SECRET`

---

## Step 2: Use Your Neon Free PostgreSQL Database

1. Copy your **Neon pooled connection string** (`ep-...-pooler...neon.tech/...?sslmode=require&channel_binding=require`).
2. Both `app/core/config.py` and `alembic/env.py` automatically normalize `postgresql://...` to `postgresql+psycopg://...`, disable server-side prepared statements (`prepare_threshold=None`) for Neon `-pooler` compatibility, and recycle connections every 240 seconds.
3. Keep your Neon connection string **only** inside `backend/.env` locally (gitignored) and Render's **Environment Variables** (`DATABASE_URL`) — never commit it to Git.

---

## Step 3: Create Free Backend Web Service on Render (No Blueprint Needed)

1. Open Render Dashboard → **New +** → **Web Service**.
2. Connect your GitHub repository.
3. Fill in these exact fields:
   - **Name:** `enku-made-api`
   - **Language / Runtime:** `Python 3` *(uses `backend/.python-version` = `3.12.8`)*
   - **Branch:** `main`
   - **Root Directory:** `backend`
   - **Build Command:**
     ```bash
     pip install --upgrade pip && pip install .
     ```
   - **Start Command** *(runs Alembic migrations + idempotent admin seed automatically without paid `preDeployCommand` or Shell)*:
     ```bash
     alembic upgrade head && python -m app.db.seed --admin && uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips=*
     ```
   - **Instance Type:** **Free**
4. Under **Advanced** → **Health Check Path**, set:
   ```text
   /api/v1/health/ready
   ```
5. Under **Environment Variables**, add:

   | Key | Value |
   |---|---|
   | `PYTHON_VERSION` | `3.12.8` |
   | `APP_ENV` | `production` |
   | `LOG_LEVEL` | `INFO` |
   | `TZ` | `Africa/Addis_Ababa` |
   | `DATABASE_URL` | *(Paste Render Internal Database URL from Step 2)* |
   | `SECRET_KEY` | *(Generated in Step 1)* |
   | `ENCRYPTION_KEY` | *(32-byte base64 key from Step 1)* |
   | `CRON_SECRET` | *(Generated in Step 1)* |
   | `SESSION_COOKIE_NAME` | `enku_session` |
   | `CSRF_COOKIE_NAME` | `enku_csrf` |
   | `SESSION_TTL_DAYS` | `14` |
   | `FRONTEND_URL` | `https://your-project.vercel.app` *(update right after Step 4)* |
   | `CORS_ORIGINS` | `https://your-project.vercel.app` *(update right after Step 4)* |
   | `BACKEND_URL` | `https://enqu-made.onrender.com` *(match your Render service URL)* |
   | `ADMIN_SEED_EMAIL` | `admin@enkumade.et` *(or your own admin email)* |
   | `ADMIN_SEED_PASSWORD` | *(Strong non-default admin password — required in production)* |
   | `PAYMENT_PROVIDER` | `mock` *(switch to `chapa` once Chapa keys are ready)* |
   | `ALLOW_MOCK_PAYMENT_IN_PRODUCTION` | `true` *(set `false` when switching `PAYMENT_PROVIDER=chapa`)* |
   | `PAYMENT_PROVIDER_SECRET` | *(Leave blank while `PAYMENT_PROVIDER=mock`; required for `chapa`)* |
   | `PAYMENT_WEBHOOK_SECRET` | *(Leave blank while `PAYMENT_PROVIDER=mock`; required for `chapa`)* |
   | `MAIL_PROVIDER` | `resend` |
   | `RESEND_API_KEY` | *(Your Resend API key)* |
   | `MAIL_FROM` | `noreply@yourdomain.com` |
   | `STORAGE_PROVIDER` | `cloudinary` |
   | `STORAGE_CLOUD_NAME` | *(Your Cloudinary cloud name)* |
   | `STORAGE_API_KEY` | *(Your Cloudinary API key)* |
   | `STORAGE_API_SECRET` | *(Your Cloudinary API secret)* |

6. Click **Create Web Service**.
7. Verify `https://<your-render-api>.onrender.com/api/v1/health/ready` returns:
   ```json
   {"status":"ready","database":"ok","timezone":"Africa/Addis_Ababa"}
   ```

> **If you just want a staging/preview demo without real Chapa/Resend/Cloudinary keys yet:** set `APP_ENV=staging` instead of `production`, with `PAYMENT_PROVIDER=mock`, `MAIL_PROVIDER=console`, `STORAGE_PROVIDER=local` (note: local disk uploads on Render Free reset on redeploy/sleep, and `mock` payments are strictly blocked in `APP_ENV=production`).

---

## Step 4: Deploy Frontend on Vercel (Hobby / Free Plan)

1. Open Vercel Dashboard → **Add New…** → **Project** and import the same GitHub repository.
2. In **Configure Project**:
   - **Root Directory:** click **Edit** and select `frontend`
   - **Framework Preset:** `Next.js`
   - **Install Command:** `pnpm install --frozen-lockfile`
   - **Build Command:** `pnpm build`
3. Open **Environment Variables** and add **before clicking Deploy** *(Vercel builds also default to `https://enqu-made.onrender.com` when `API_INTERNAL_URL` is unset, and `/api/v1/[...path]` reads `API_INTERNAL_URL` at runtime)*:
   - `API_INTERNAL_URL` = `https://enqu-made.onrender.com` *(exact Render URL, NO trailing slash)*
   - `NEXT_PUBLIC_APP_URL` = `https://<your-vercel-project>.vercel.app`
   - `TZ` = `Africa/Addis_Ababa`
4. Click **Deploy**.
5. Once Vercel gives you the live URL (`https://<your-vercel-project>.vercel.app`):
   - Go back to **Render → `enku-made-api` → Environment**
   - Update **`FRONTEND_URL`** and **`CORS_ORIGINS`** to `https://<your-vercel-project>.vercel.app` (and **`BACKEND_URL`** if Render gave a suffix like `https://enku-made-api-xxxx.onrender.com`)
   - Click **Save, rebuild, and deploy** / **Restart**.

---

## Step 5: Configure Chapa Webhook & Free Cron Scheduler

1. **Chapa Webhook URL:** In Chapa Dashboard → Webhooks, set:
   ```text
   https://<your-render-api>.onrender.com/api/v1/payments/webhook/chapa
   ```
2. **Free Scheduled Cron Calls:** Since Render Cron Jobs are paid, use a free scheduler (such as **cron-job.org** or a GitHub Actions `schedule` workflow) sending HTTP `POST` with header `X-Cron-Secret: <CRON_SECRET>` to:
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/send-emails` *(every 1–5 min)*
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/expire-reservations` *(every 5–10 min)*
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/reconcile-payments` *(every 10–15 min)*
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/expire-unaccepted` *(every 30 min)*
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/rebuild-rankings` *(daily 23:00 UTC / 02:00 EAT)*
   - `POST https://<your-render-api>.onrender.com/api/v1/cron/purge-sessions` *(daily)*

---

## Step 6: Local Pre-Push Check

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
